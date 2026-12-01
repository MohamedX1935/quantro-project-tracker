import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const INTERNAL_EMAIL_DOMAIN = 'quantro.local';

Deno.serve(async (req: Request) => {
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

    // Vérifier l'identité de l'appelant via son JWT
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

    // Vérifier que l'appelant a bien le rôle 'root'
    const { data: callerProfile, error: profileError } = await adminClient
      .from('app_users')
      .select('role')
      .eq('id', caller.id)
      .single();

    if (profileError || callerProfile?.role !== 'root') {
      return new Response(JSON.stringify({ error: 'Accès refusé (rôle root requis)' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();

    if (body.action === 'create') {
      const username = String(body.username ?? '').trim();
      const password = String(body.password ?? '');
      const role = body.role === 'admin' ? 'admin' : body.role === 'employee' ? 'employee' : null;
      const rawEmail = body.email ? String(body.email).trim().toLowerCase() : '';
      const firstName = body.firstName ? String(body.firstName).trim() : null;
      const lastName = body.lastName ? String(body.lastName).trim() : null;
      const specialty = body.specialty ? String(body.specialty).trim() : null;

      if (!username || !/^[A-Za-z0-9._-]{2,50}$/.test(username)) {
        return new Response(
          JSON.stringify({ error: 'Identifiant invalide (2 à 50 caractères alphanumériques, . _ -)' }),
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

      const authEmail = rawEmail || `${username.toLowerCase()}@${INTERNAL_EMAIL_DOMAIN}`;

      const { data: createdAuth, error: createAuthError } = await adminClient.auth.admin.createUser({
        email: authEmail,
        password,
        email_confirm: true,
        app_metadata: { role },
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
        created_by: caller.id,
      });

      if (insertError) {
        // Rollback de l'utilisateur auth si l'insertion du profil échoue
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
        .select('role')
        .eq('id', userId)
        .single();

      if (!target || target.role === 'root') {
        return new Response(JSON.stringify({ error: 'Impossible de supprimer le compte root' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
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
