import type { AbstractPowerSyncDatabase, PowerSyncBackendConnector, PowerSyncCredentials } from '@powersync/web';
import { supabase } from '@/integrations/supabase/client';
import { captureError } from '@/lib/monitoring';
import { POWERSYNC_URL } from './config';
import { renewOfflineLicense, revokeOfflineLicense } from './license';
import { isFatalUploadError, planUpload, type CrudOp } from './upload';

/**
 * Pont entre PowerSync et Supabase :
 *  - fetchCredentials : jeton de session Supabase (vérifié par PowerSync via les
 *    clés JWKS du projet) + renouvellement de la licence hors ligne si
 *    l'abonnement est actif ;
 *  - uploadData : renvoie les modifications locales autorisées vers Supabase,
 *    où la RLS et les triggers restent seuls juges.
 */
export class SupabaseConnector implements PowerSyncBackendConnector {
  constructor(private readonly userId: string) {}

  async fetchCredentials(): Promise<PowerSyncCredentials | null> {
    if (!POWERSYNC_URL) return null;
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    const session = data.session;
    if (!session || session.user.id !== this.userId) return null;

    // Abonnement hors ligne : on ne renouvelle la licence que si le serveur
    // accorde encore des droits de synchronisation à cet utilisateur.
    const { count, error: grantError } = await supabase
      .from('sync_grants')
      .select('scope', { count: 'exact', head: true })
      .eq('user_id', this.userId);
    if (grantError) throw grantError;
    if ((count ?? 0) > 0) renewOfflineLicense(this.userId);
    else revokeOfflineLicense(this.userId);

    return {
      endpoint: POWERSYNC_URL,
      token: session.access_token,
      expiresAt: session.expires_at ? new Date(session.expires_at * 1000) : undefined,
    };
  }

  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    const transaction = await database.getNextCrudTransaction();
    if (!transaction) return;

    for (const entry of transaction.crud) {
      const plan = planUpload({
        op: entry.op as CrudOp,
        table: entry.table,
        id: entry.id,
        opData: entry.opData,
      });
      if ('rejected' in plan) {
        captureError(new Error(`Modification hors ligne ignorée : ${plan.rejected}`));
        continue;
      }
      const { error } = await supabase
        .from(plan.table as 'project_tasks')
        .update(plan.patch)
        .eq('id', plan.id);
      if (error) {
        if (isFatalUploadError(error.code)) {
          // Refusée par la base : abandonnée ; la valeur serveur revient à la prochaine synchro.
          captureError(new Error(`Modification hors ligne refusée (${error.code}) : ${error.message}`));
          continue;
        }
        throw error; // réseau / serveur : nouvel essai automatique
      }
    }
    await transaction.complete();
  }
}
