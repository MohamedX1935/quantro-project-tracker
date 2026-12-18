import { createClient } from 'npm:@supabase/supabase-js@2';

// Origines autorisées : variable ALLOWED_ORIGINS (liste séparée par des virgules),
// par ex. "https://app.quantro.ma,http://localhost:8080". Sans variable, la fonction
// reste ouverte à toutes les origines (comportement historique) : à configurer en production.
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowOrigin =
    ALLOWED_ORIGINS.length === 0 ? '*' : ALLOWED_ORIGINS.includes(origin) ? origin : 'null';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

const INTERNAL_EMAIL_DOMAIN = 'quantro.local';

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Non authentifié' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: caller },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !caller) {
      return new Response(JSON.stringify({ error: 'Session invalide' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: callerProfile, error: profileError } = await adminClient
      .from('app_users')
      .select('role, organization_id')
      .eq('id', caller.id)
      .single();

    if (profileError || !callerProfile || !['root', 'admin'].includes(callerProfile.role)) {
      return new Response(JSON.stringify({ error: 'Accès refusé' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const isRoot = callerProfile.role === 'root';
    const body = await req.json();

    // =====================================================================
    // ACTION 1: Provisionner une nouvelle PME cliente + 1er compte Admin (root uniquement)
    // =====================================================================
    if (body.action === 'provision_organization') {
      if (!isRoot) {
        return new Response(JSON.stringify({ error: 'Réservé au Super-Admin' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const orgInput = body.org ?? {};
      const name = String(orgInput.name ?? '').trim();
      if (!name) {
        return new Response(JSON.stringify({ error: 'Le nom de l’entreprise est obligatoire' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const plan = ['starter', 'pro', 'enterprise'].includes(orgInput.plan)
        ? orgInput.plan
        : 'pro';
      const defaultMax = plan === 'starter' ? 8 : plan === 'pro' ? 25 : 60;
      const maxUsers = Number(orgInput.maxUsers) >= 1 ? Number(orgInput.maxUsers) : defaultMax;
      const slugBase = name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
      const slug = `${slugBase || 'pme'}-${Math.random().toString(36).slice(2, 6)}`;

      const { data: createdOrg, error: orgError } = await adminClient
        .from('organizations')
        .insert({
          name,
          legal_name: orgInput.legalName ? String(orgInput.legalName).trim() : null,
          slug,
          plan,
          max_users: maxUsers,
          is_active: true,
          brand_color:
            typeof orgInput.brandColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(orgInput.brandColor)
              ? orgInput.brandColor
              : '#C84B31',
          ice: orgInput.ice ? String(orgInput.ice).trim() : null,
          rc: orgInput.rc ? String(orgInput.rc).trim() : null,
          tax_id: orgInput.taxId ? String(orgInput.taxId).trim() : null,
          patente: orgInput.patente ? String(orgInput.patente).trim() : null,
          address: orgInput.address ? String(orgInput.address).trim() : null,
          phone: orgInput.phone ? String(orgInput.phone).trim() : null,
          contact_email: orgInput.contactEmail ? String(orgInput.contactEmail).trim() : null,
        })
        .select()
        .single();

      if (orgError || !createdOrg) {
        return new Response(
          JSON.stringify({ error: orgError?.message ?? 'Erreur création entreprise' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Optionnel : créer immédiatement le premier dirigeant / chef de projet de cette PME
      const firstAdmin = body.firstAdmin;
      let createdAdminId: string | null = null;

      if (firstAdmin && firstAdmin.username && firstAdmin.password) {
        const username = String(firstAdmin.username).trim();
        const password = String(firstAdmin.password);
        const rawEmail = firstAdmin.email ? String(firstAdmin.email).trim().toLowerCase() : '';
        const authEmail = rawEmail || `${username.toLowerCase()}@${INTERNAL_EMAIL_DOMAIN}`;

        const { data: createdAuth, error: authCreateErr } =
          await adminClient.auth.admin.createUser({
            email: authEmail,
            password,
            email_confirm: true,
            app_metadata: { role: 'admin', organization_id: createdOrg.id },
          });

        if (authCreateErr || !createdAuth.user) {
          await adminClient.from('organizations').delete().eq('id', createdOrg.id);
          return new Response(
            JSON.stringify({
              error: authCreateErr?.message ?? 'Impossible de créer le compte dirigeant initial',
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { error: profileInsertErr } = await adminClient.from('app_users').insert({
          id: createdAuth.user.id,
          username,
          role: 'admin',
          email: authEmail,
          first_name: firstAdmin.firstName ? String(firstAdmin.firstName).trim() : null,
          last_name: firstAdmin.lastName ? String(firstAdmin.lastName).trim() : null,
          organization_id: createdOrg.id,
          created_by: caller.id,
        });

        if (profileInsertErr) {
          await adminClient.auth.admin.deleteUser(createdAuth.user.id);
          await adminClient.from('organizations').delete().eq('id', createdOrg.id);
          return new Response(JSON.stringify({ error: profileInsertErr.message }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        createdAdminId = createdAuth.user.id;
      }

      return new Response(
        JSON.stringify({ success: true, organization: createdOrg, adminUserId: createdAdminId }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // =====================================================================
    // ACTION 2: Créer un utilisateur dans une entreprise (avec contrôle quota max_users)
    // =====================================================================
    if (body.action === 'create') {
      const username = String(body.username ?? '').trim();
      const password = String(body.password ?? '');
      const role =
        body.role === 'admin' ? 'admin' : body.role === 'employee' ? 'employee' : null;
      const rawEmail = body.email ? String(body.email).trim().toLowerCase() : '';
      const firstName = body.firstName ? String(body.firstName).trim() : null;
      const lastName = body.lastName ? String(body.lastName).trim() : null;
      const specialty = body.specialty ? String(body.specialty).trim() : null;

      // Un admin ne peut créer que dans sa propre PME ; root peut cibler n'importe quelle PME
      const targetOrgId = isRoot
        ? String(body.organizationId || callerProfile.organization_id || '').trim()
        : String(callerProfile.organization_id || '').trim();

      if (!targetOrgId) {
        return new Response(
          JSON.stringify({ error: 'Aucune entreprise cible associée' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      if (!username || !/^[A-Za-z0-9._-]{2,50}$/.test(username)) {
        return new Response(
          JSON.stringify({
            error: 'Identifiant invalide (2 à 50 caractères alphanumériques, . _ -)',
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      if (password.length < 6) {
        return new Response(
          JSON.stringify({ error: 'Le mot de passe doit contenir au moins 6 caractères' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      if (!role) {
        return new Response(JSON.stringify({ error: 'Rôle invalide' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Vérifier que l'organisation est active et respecter son plafond d'utilisateurs (sauf dépassement forcé par root)
      const { data: orgData, error: orgFetchErr } = await adminClient
        .from('organizations')
        .select('id, name, max_users, is_active')
        .eq('id', targetOrgId)
        .single();

      if (orgFetchErr || !orgData) {
        return new Response(JSON.stringify({ error: 'Entreprise introuvable' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (!orgData.is_active && !isRoot) {
        return new Response(
          JSON.stringify({ error: 'L’abonnement de cette entreprise est suspendu' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const { count: currentCount } = await adminClient
        .from('app_users')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', targetOrgId)
        .neq('role', 'root');

      if ((currentCount ?? 0) >= orgData.max_users) {
        return new Response(
          JSON.stringify({
            error: `Quota atteint (${orgData.max_users} utilisateurs max sur le forfait de ${orgData.name}). Passez au palier supérieur.`,
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const authEmail = rawEmail || `${username.toLowerCase()}@${INTERNAL_EMAIL_DOMAIN}`;

      const { data: createdAuth, error: createAuthError } =
        await adminClient.auth.admin.createUser({
          email: authEmail,
          password,
          email_confirm: true,
          app_metadata: { role, organization_id: targetOrgId },
        });

      if (createAuthError || !createdAuth.user) {
        return new Response(
          JSON.stringify({ error: createAuthError?.message ?? 'Erreur création auth' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const { error: insertError } = await adminClient.from('app_users').insert({
        id: createdAuth.user.id,
        username,
        role,
        email: authEmail,
        first_name: firstName,
        last_name: lastName,
        specialty,
        organization_id: targetOrgId,
        created_by: caller.id,
      });

      if (insertError) {
        await adminClient.auth.admin.deleteUser(createdAuth.user.id);
        return new Response(JSON.stringify({ error: insertError.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ success: true, id: createdAuth.user.id }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // =====================================================================
    // ACTION 3: Supprimer un utilisateur (root ou admin de la même PME sur un employé)
    // =====================================================================
    if (body.action === 'delete') {
      const userId = String(body.userId ?? '').trim();
      if (!userId || userId === caller.id) {
        return new Response(JSON.stringify({ error: 'Suppression impossible' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: target } = await adminClient
        .from('app_users')
        .select('role, organization_id')
        .eq('id', userId)
        .single();

      if (!target || target.role === 'root') {
        return new Response(JSON.stringify({ error: 'Impossible de supprimer le compte root' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (!isRoot) {
        if (
          target.organization_id !== callerProfile.organization_id ||
          target.role !== 'employee'
        ) {
          return new Response(
            JSON.stringify({
              error: 'Un administrateur ne peut supprimer que les collaborateurs de son entreprise',
            }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
      }

      // Un chef de projet supprimé laisserait ses projets sans responsable (plus personne
      // ne pourrait les modifier ni valider leurs PV) : on exige un successeur.
      const { count: ownedProjects } = await adminClient
        .from('projects')
        .select('id', { count: 'exact', head: true })
        .eq('created_by', userId);

      if ((ownedProjects ?? 0) > 0) {
        const transferTo = String(body.transferToUserId ?? '').trim();
        if (!transferTo) {
          return new Response(
            JSON.stringify({
              error: `Ce compte est responsable de ${ownedProjects} projet(s). Désignez un autre chef de projet de la même entreprise avant de le supprimer.`,
              code: 'OWNS_PROJECTS',
              ownedProjects,
            }),
            { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        const { data: successor } = await adminClient
          .from('app_users')
          .select('role, organization_id')
          .eq('id', transferTo)
          .single();
        if (
          !successor ||
          successor.role !== 'admin' ||
          successor.organization_id !== target.organization_id ||
          transferTo === userId
        ) {
          return new Response(
            JSON.stringify({ error: 'Le successeur doit être un administrateur de la même entreprise' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        const { error: transferError } = await adminClient
          .from('projects')
          .update({ created_by: transferTo })
          .eq('created_by', userId);
        if (transferError) {
          return new Response(JSON.stringify({ error: 'Transfert des projets impossible' }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);
      if (deleteError) {
        return new Response(JSON.stringify({ error: deleteError.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Action non reconnue' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('Error in admin-users function:', err);
    return new Response(JSON.stringify({ error: 'Erreur interne du serveur' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
