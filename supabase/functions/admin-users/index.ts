import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.23.8';

// ---------------------------------------------------------------------------
// Gestion des comptes Quantro (service_role) : provisioning PME, création,
// réinitialisation de mot de passe et suppression d'utilisateurs.
// Toute entrée est validée par un schéma zod avant usage ; chaque appel est
// limité en débit (compteur stocké en base, donc partagé entre instances).
// ---------------------------------------------------------------------------

// Origines autorisées : secret ALLOWED_ORIGINS (liste séparée par des virgules),
// par ex. "https://app.quantro.ma,http://localhost:8080". Sans secret, la fonction
// reste ouverte à toutes les origines (comportement historique) : à configurer en production.
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const INTERNAL_EMAIL_DOMAIN = 'quantro.local';
const PASSWORD_MIN_LENGTH = 10;
const RATE_LIMIT_PER_MINUTE = 30;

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

// --------------------------------------------------------------- schémas
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

const password = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères`)
  .max(128)
  .refine((v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v), 'Le mot de passe doit contenir une lettre et un chiffre');

const username = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._-]{2,50}$/, 'Identifiant invalide (2 à 50 caractères alphanumériques, . _ -)');

const email = z
  .string()
  .trim()
  .toLowerCase()
  .email('Adresse e-mail invalide')
  .max(254)
  .optional()
  .nullable()
  .or(z.literal('').transform(() => null));

const ice = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (v ?? '').replace(/[\s.-]/g, '') || null)
  .refine((v) => v === null || /^[0-9]{15}$/.test(v), "L'ICE doit comporter 15 chiffres");

const uuid = z.string().uuid();

const provisionSchema = z.object({
  action: z.literal('provision_organization'),
  org: z.object({
    name: z.string().trim().min(1, 'Le nom de l’entreprise est obligatoire').max(200),
    legalName: optionalText(300),
    plan: z.enum(['starter', 'pro', 'enterprise']).default('pro'),
    maxUsers: z.coerce.number().int().min(1).max(10000).optional(),
    brandColor: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/)
      .optional()
      .catch(undefined),
    ice,
    rc: optionalText(50),
    taxId: optionalText(50),
    patente: optionalText(50),
    address: optionalText(500),
    phone: optionalText(50),
    contactEmail: email,
  }),
  firstAdmin: z
    .object({
      username,
      password: password.optional().or(z.literal('').transform(() => undefined)),
      email,
      firstName: optionalText(100),
      lastName: optionalText(100),
    })
    .optional()
    .nullable(),
});

const createSchema = z.object({
  action: z.literal('create'),
  username,
  password: password.optional().or(z.literal('').transform(() => undefined)),
  role: z.enum(['admin', 'employee']),
  email,
  firstName: optionalText(100),
  lastName: optionalText(100),
  specialty: optionalText(100),
  organizationId: uuid.optional().nullable().or(z.literal('').transform(() => null)),
});

const deleteSchema = z.object({
  action: z.literal('delete'),
  userId: uuid,
  transferToUserId: uuid.optional().nullable().or(z.literal('').transform(() => null)),
});

const resetPasswordSchema = z.object({
  action: z.literal('reset_password'),
  userId: uuid,
});

const passwordChangedSchema = z.object({ action: z.literal('password_changed') });

const requestSchema = z.discriminatedUnion('action', [
  provisionSchema,
  createSchema,
  deleteSchema,
  resetPasswordSchema,
  passwordChangedSchema,
]);

// --------------------------------------------------------------- utilitaires
/** Mot de passe temporaire lisible (sans caractères ambigus), généré côté serveur. */
function generateTemporaryPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = letters + digits;
  const bytes = crypto.getRandomValues(new Uint32Array(14));
  const chars = Array.from(bytes, (b) => all[b % all.length]);
  // Garantit au moins une lettre et un chiffre
  chars[0] = letters[bytes[0] % letters.length];
  chars[1] = digits[bytes[1] % digits.length];
  return chars.join('');
}

async function createAuthAndProfile(
  admin: SupabaseClient,
  params: {
    username: string;
    password: string;
    role: 'admin' | 'employee';
    email: string | null;
    firstName: string | null;
    lastName: string | null;
    specialty?: string | null;
    organizationId: string;
    createdBy: string;
  }
): Promise<{ id?: string; error?: string }> {
  const authEmail = params.email || `${params.username.toLowerCase()}@${INTERNAL_EMAIL_DOMAIN}`;
  const { data: createdAuth, error: authError } = await admin.auth.admin.createUser({
    email: authEmail,
    password: params.password,
    email_confirm: true,
    // Le collaborateur choisira son propre mot de passe à la première connexion
    app_metadata: {
      role: params.role,
      organization_id: params.organizationId,
      must_change_password: true,
    },
  });
  if (authError || !createdAuth.user) {
    return { error: authError?.message ?? 'Erreur de création du compte' };
  }

  const { error: profileError } = await admin.from('app_users').insert({
    id: createdAuth.user.id,
    username: params.username,
    role: params.role,
    email: authEmail,
    first_name: params.firstName,
    last_name: params.lastName,
    specialty: params.specialty ?? null,
    organization_id: params.organizationId,
    created_by: params.createdBy,
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(createdAuth.user.id);
    return { error: profileError.message };
  }
  return { id: createdAuth.user.id };
}

// --------------------------------------------------------------- handler
Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);
  const json = (payload: unknown, status = 200) =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Méthode non autorisée' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return json({ error: 'Non authentifié' }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: caller },
      error: authError,
    } = await userClient.auth.getUser();
    if (authError || !caller) {
      return json({ error: 'Session invalide' }, 401);
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // Limitation de débit par compte appelant
    const { data: allowed, error: rateError } = await adminClient.rpc('consume_rate_limit', {
      p_key: `admin-users:${caller.id}`,
      p_max: RATE_LIMIT_PER_MINUTE,
      p_window_seconds: 60,
    });
    if (rateError) {
      console.error('Rate limit check failed:', rateError.message);
    } else if (allowed === false) {
      return json({ error: 'Trop de requêtes. Réessayez dans une minute.' }, 429);
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return json({ error: 'Corps de requête JSON invalide' }, 400);
    }
    const parsed = requestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return json({ error: first?.message ?? 'Requête invalide' }, 400);
    }
    const body = parsed.data;

    // Le collaborateur signale qu'il a choisi son propre mot de passe : action ouverte à tout compte
    if (body.action === 'password_changed') {
      const { error } = await adminClient.auth.admin.updateUserById(caller.id, {
        app_metadata: { ...(caller.app_metadata ?? {}), must_change_password: false },
      });
      if (error) return json({ error: 'Mise à jour impossible' }, 500);
      return json({ success: true });
    }

    const { data: callerProfile, error: profileError } = await adminClient
      .from('app_users')
      .select('role, organization_id')
      .eq('id', caller.id)
      .single();
    if (profileError || !callerProfile || !['root', 'admin'].includes(callerProfile.role)) {
      return json({ error: 'Accès refusé' }, 403);
    }
    const isRoot = callerProfile.role === 'root';

    // ===================================================================
    // Provisionner une nouvelle PME cliente + 1er compte admin (root uniquement)
    // ===================================================================
    if (body.action === 'provision_organization') {
      if (!isRoot) return json({ error: 'Réservé au Super-Admin' }, 403);

      const org = body.org;
      const defaultMax = org.plan === 'starter' ? 8 : org.plan === 'pro' ? 25 : 60;
      const slugBase = org.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
      const slugSuffix = Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('');

      const { data: createdOrg, error: orgError } = await adminClient
        .from('organizations')
        .insert({
          name: org.name,
          legal_name: org.legalName,
          slug: `${slugBase || 'pme'}-${slugSuffix}`,
          plan: org.plan,
          max_users: org.maxUsers ?? defaultMax,
          is_active: true,
          brand_color: org.brandColor ?? '#C84B31',
          ice: org.ice,
          rc: org.rc,
          tax_id: org.taxId,
          patente: org.patente,
          address: org.address,
          phone: org.phone,
          contact_email: org.contactEmail,
        })
        .select()
        .single();
      if (orgError || !createdOrg) {
        return json({ error: orgError?.message ?? 'Erreur création entreprise' }, 400);
      }

      let createdAdminId: string | null = null;
      let temporaryPassword: string | null = null;
      if (body.firstAdmin) {
        const pwd = body.firstAdmin.password ?? generateTemporaryPassword();
        const res = await createAuthAndProfile(adminClient, {
          username: body.firstAdmin.username,
          password: pwd,
          role: 'admin',
          email: body.firstAdmin.email ?? null,
          firstName: body.firstAdmin.firstName,
          lastName: body.firstAdmin.lastName,
          organizationId: createdOrg.id,
          createdBy: caller.id,
        });
        if (res.error || !res.id) {
          await adminClient.from('organizations').delete().eq('id', createdOrg.id);
          return json({ error: res.error ?? 'Impossible de créer le compte dirigeant initial' }, 400);
        }
        createdAdminId = res.id;
        temporaryPassword = body.firstAdmin.password ? null : pwd;
      }

      return json({ success: true, organization: createdOrg, adminUserId: createdAdminId, temporaryPassword });
    }

    // ===================================================================
    // Créer un utilisateur dans une entreprise (contrôle du quota)
    // ===================================================================
    if (body.action === 'create') {
      const targetOrgId = isRoot
        ? body.organizationId || callerProfile.organization_id || ''
        : callerProfile.organization_id || '';
      if (!targetOrgId) {
        return json({ error: 'Aucune entreprise cible associée' }, 400);
      }

      const { data: orgData, error: orgFetchErr } = await adminClient
        .from('organizations')
        .select('id, name, max_users, is_active')
        .eq('id', targetOrgId)
        .single();
      if (orgFetchErr || !orgData) {
        return json({ error: 'Entreprise introuvable' }, 404);
      }
      if (!orgData.is_active && !isRoot) {
        return json({ error: 'L’abonnement de cette entreprise est suspendu' }, 403);
      }

      const { count: currentCount } = await adminClient
        .from('app_users')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', targetOrgId)
        .neq('role', 'root');
      if ((currentCount ?? 0) >= orgData.max_users) {
        return json(
          {
            error: `Quota atteint (${orgData.max_users} utilisateurs max sur le forfait de ${orgData.name}). Passez au palier supérieur.`,
          },
          400
        );
      }

      const pwd = body.password ?? generateTemporaryPassword();
      const res = await createAuthAndProfile(adminClient, {
        username: body.username,
        password: pwd,
        role: body.role,
        email: body.email ?? null,
        firstName: body.firstName,
        lastName: body.lastName,
        specialty: body.specialty,
        organizationId: targetOrgId,
        createdBy: caller.id,
      });
      if (res.error || !res.id) {
        return json({ error: res.error ?? 'Erreur création utilisateur' }, 400);
      }
      return json({ success: true, id: res.id, temporaryPassword: body.password ? null : pwd });
    }

    // Cible commune aux actions sur un compte existant
    const { data: target } = await adminClient
      .from('app_users')
      .select('role, organization_id')
      .eq('id', body.userId)
      .single();
    if (!target || target.role === 'root' || body.userId === caller.id) {
      return json({ error: 'Action impossible sur ce compte' }, 403);
    }
    const sameOrg = target.organization_id === callerProfile.organization_id;

    // ===================================================================
    // Réinitialiser le mot de passe (root, ou admin pour un collaborateur de sa PME)
    // ===================================================================
    if (body.action === 'reset_password') {
      if (!isRoot && (!sameOrg || target.role !== 'employee')) {
        return json(
          { error: 'Un administrateur ne peut réinitialiser que les collaborateurs de son entreprise' },
          403
        );
      }
      const temporaryPassword = generateTemporaryPassword();
      const { data: targetAuth } = await adminClient.auth.admin.getUserById(body.userId);
      const { error } = await adminClient.auth.admin.updateUserById(body.userId, {
        password: temporaryPassword,
        app_metadata: { ...(targetAuth?.user?.app_metadata ?? {}), must_change_password: true },
      });
      if (error) return json({ error: 'Réinitialisation impossible' }, 500);
      return json({ success: true, temporaryPassword });
    }

    // ===================================================================
    // Supprimer un utilisateur (root, ou admin pour un collaborateur de sa PME)
    // ===================================================================
    if (body.action === 'delete') {
      if (!isRoot && (!sameOrg || target.role !== 'employee')) {
        return json(
          { error: 'Un administrateur ne peut supprimer que les collaborateurs de son entreprise' },
          403
        );
      }

      // Un chef de projet supprimé laisserait ses projets sans responsable : successeur obligatoire
      const { count: ownedProjects } = await adminClient
        .from('projects')
        .select('id', { count: 'exact', head: true })
        .eq('created_by', body.userId);

      if ((ownedProjects ?? 0) > 0) {
        if (!body.transferToUserId) {
          return json(
            {
              error: `Ce compte est responsable de ${ownedProjects} projet(s). Désignez un autre chef de projet de la même entreprise avant de le supprimer.`,
              code: 'OWNS_PROJECTS',
              ownedProjects,
            },
            409
          );
        }
        const { data: successor } = await adminClient
          .from('app_users')
          .select('role, organization_id')
          .eq('id', body.transferToUserId)
          .single();
        if (
          !successor ||
          successor.role !== 'admin' ||
          successor.organization_id !== target.organization_id ||
          body.transferToUserId === body.userId
        ) {
          return json({ error: 'Le successeur doit être un administrateur de la même entreprise' }, 400);
        }
        const { error: transferError } = await adminClient
          .from('projects')
          .update({ created_by: body.transferToUserId })
          .eq('created_by', body.userId);
        if (transferError) {
          return json({ error: 'Transfert des projets impossible' }, 500);
        }
      }

      const { error: deleteError } = await adminClient.auth.admin.deleteUser(body.userId);
      if (deleteError) {
        return json({ error: deleteError.message }, 400);
      }
      return json({ success: true });
    }

    return json({ error: 'Action non reconnue' }, 400);
  } catch (err) {
    console.error('Error in admin-users function:', err);
    return json({ error: 'Erreur interne du serveur' }, 500);
  }
});
