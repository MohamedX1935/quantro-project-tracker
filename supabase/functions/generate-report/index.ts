import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface ReportPayload {
  summary?: string;
  difficulties?: string;
  solutions?: string;
  recommendations?: string;
  time_spent?: number | string | null;
  quality_rating?: string;
  location?: string;
  task_title?: string;
  project_name?: string;
  employee_name?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Vérifier l'authentification de l'appelant
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Non authentifié' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser();

  if (authError || !user) {
    return new Response(JSON.stringify({ error: 'Session invalide' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // Parser le body UNE seule fois avant le try/catch pour que le fallback ait accès aux données
  let payload: ReportPayload = {};
  try {
    payload = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Corps de requête JSON invalide' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const HUGGING_FACE_TOKEN = Deno.env.get('HUGGING_FACE_ACCESS_TOKEN');

    if (!HUGGING_FACE_TOKEN) {
      const fallbackReport = generateFallbackReport(payload);
      return new Response(
        JSON.stringify({
          generatedReport: fallbackReport,
          warning: 'Rapport structuré généré automatiquement (aucune clé IA configurée)',
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const prompt = `Rédige un rapport de fin de tâche professionnel en français en respectant EXACTEMENT cette structure sans emojis ni section supplémentaire :

RAPPORT DE FIN DE TÂCHE

INFORMATIONS GÉNÉRALES
Date d'émission : ${new Date().toLocaleDateString('fr-FR', { year: 'numeric', month: 'long', day: 'numeric' })}
Tâche : ${payload.task_title || 'Non spécifiée'}
Projet : ${payload.project_name || 'Non spécifié'}
Employé : ${payload.employee_name || 'Non spécifié'}
Localisation : ${payload.location || 'Non spécifiée'}
Temps consacré : ${payload.time_spent !== null && payload.time_spent !== undefined && payload.time_spent !== '' ? `${payload.time_spent} heures` : 'Non renseigné'}
Auto-évaluation : ${payload.quality_rating?.trim() ? payload.quality_rating : 'Non renseignée'}

RÉSUMÉ DES TRAVAUX
${payload.summary || ''}

${payload.difficulties ? `DIFFICULTÉS RENCONTRÉES\n${payload.difficulties}\n` : ''}
${payload.solutions ? `SOLUTIONS APPORTÉES\n${payload.solutions}\n` : ''}
${payload.recommendations ? `RECOMMANDATIONS\n${payload.recommendations}` : ''}`;

    const response = await fetch('https://router.huggingface.co/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${HUGGING_FACE_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'mistralai/Mistral-7B-Instruct-v0.3',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 800,
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      console.error('Hugging Face Router error:', response.status, await response.text());
      return new Response(
        JSON.stringify({
          generatedReport: generateFallbackReport(payload),
          warning: 'Rapport généré en mode de secours suite à une erreur du service IA',
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const result = await response.json();
    const content = result?.choices?.[0]?.message?.content?.trim();

    const generatedReport = content
      ? cleanGeneratedReport(content)
      : generateFallbackReport(payload);

    return new Response(JSON.stringify({ generatedReport }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error in generate-report function:', error);
    return new Response(
      JSON.stringify({
        generatedReport: generateFallbackReport(payload),
        warning: 'Rapport généré en mode de secours suite à une erreur technique',
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

function cleanGeneratedReport(report: string): string {
  return report
    .replace(/\[INST\]|\[\/INST\]|<s>|<\/s>/g, '')
    .replace(/^\s*Assistant:\s*/i, '')
    .replace(/^\s*Voici le rapport.*?:\s*/i, '')
    .trim();
}

function generateFallbackReport(payload: ReportPayload): string {
  const currentDate = new Date().toLocaleDateString('fr-FR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const sections = [
    `RAPPORT DE FIN DE TÂCHE`,
    `INFORMATIONS GÉNÉRALES
Date d'émission : ${currentDate}
Tâche : ${payload.task_title || 'Non spécifiée'}
Projet : ${payload.project_name || 'Non spécifié'}
Employé : ${payload.employee_name || 'Non spécifié'}
Localisation : ${payload.location || 'Non spécifiée'}
Temps consacré : ${payload.time_spent !== null && payload.time_spent !== undefined && payload.time_spent !== '' ? `${payload.time_spent} heures` : 'Non renseigné'}
Auto-évaluation : ${payload.quality_rating?.trim() ? payload.quality_rating : 'Non renseignée'}`,
    `RÉSUMÉ DES TRAVAUX\n${payload.summary || ''}`,
  ];

  if (payload.difficulties) {
    sections.push(`DIFFICULTÉS RENCONTRÉES\n${payload.difficulties}`);
  }
  if (payload.solutions) {
    sections.push(`SOLUTIONS APPORTÉES\n${payload.solutions}`);
  }
  if (payload.recommendations) {
    sections.push(`RECOMMANDATIONS\n${payload.recommendations}`);
  }

  return sections.join('\n\n').trim();
}
