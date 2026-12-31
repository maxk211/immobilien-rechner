// ─── Supabase Edge Function: vertrag-erklaerung ──────────────────────────────
// Nimmt Kündigungen (/kuendigen) und Widerrufe (/widerruf) entgegen. Öffentlich und ohne
// Login erreichbar (deploy mit --no-verify-jwt). Logik: ../_shared/erklaerung.ts
// ─────────────────────────────────────────────────────────────────────────────
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@13.6.0?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { pruefeEingabe, verarbeiteErklaerung } from '../_shared/erklaerung.ts';
import { sendeMail, TEAM_EMAILS } from '../_shared/mail.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2023-10-16',
  httpClient: Stripe.createFetchHttpClient(),
});
const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};
const antwort = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return antwort({ error: 'Nur POST' }, 405);
  const eingabe = pruefeEingabe(await req.json().catch(() => null));
  if ('fehler' in eingabe) return antwort({ error: eingabe.fehler }, 400);
  try {
    return antwort(await verarbeiteErklaerung({ stripe, supabase, sendeMail, team: TEAM_EMAILS }, eingabe.daten));
  } catch (err) {
    console.error('vertrag-erklaerung:', err);
    return antwort({ error: 'Deine Erklärung konnte gerade nicht übermittelt werden. Bitte schick sie per E-Mail an hallo@renditly.de.' }, 500);
  }
});
