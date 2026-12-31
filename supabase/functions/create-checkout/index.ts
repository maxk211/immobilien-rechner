// ─── Supabase Edge Function: create-checkout ─────────────────────────────────
// Erstellt eine Stripe Checkout Session für den eingeloggten User.
//
// Deployment:
//   supabase functions deploy create-checkout
//
// Benötigte Secrets:
//   supabase secrets set STRIPE_SECRET_KEY=sk_live_...
// ─────────────────────────────────────────────────────────────────────────────

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@13.6.0?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { BESTELLHINWEIS, laufendesAbo, tarifwechselUrl } from '../_shared/abo.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2023-10-16',
  httpClient: Stripe.createFetchHttpClient(),
});

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // User aus Auth-Header ermitteln
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Nicht eingeloggt' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // priceId aus Request Body
    const body = await req.json().catch(() => ({}));
    const priceId = body.priceId;
    // Minilytics-Besucher/Session (nur für Analytics, beeinflusst weder Plan noch Preis)
    const mlMetadata = {
      ml_visitor_id: String(body.ml_visitor_id ?? '').slice(0, 64),
      ml_session_id: String(body.ml_session_id ?? '').slice(0, 64),
    };

    if (!priceId) {
      return new Response(JSON.stringify({ error: 'priceId fehlt' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Prüfen ob bereits ein Stripe Customer existiert
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data: existingSub, error: subError } = await supabaseAdmin
      .from('subscriptions')
      .select('stripe_customer_id, stripe_subscription_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (subError) throw new Error(`Abo-Status nicht lesbar: ${subError.message}`);

    // Origin für Redirect-URLs
    const origin = req.headers.get('origin') ?? 'https://www.renditly.de';

    // Läuft schon ein Abo, wird dieses geändert statt ein zweites abzuschließen
    const abo = await laufendesAbo(stripe, user, existingSub);
    if (abo) {
      const antwort = abo.items.data[0]?.price?.id === priceId && !abo.cancel_at_period_end
        ? { hinweis: 'Du hast diesen Tarif bereits.' }
        : { url: await tarifwechselUrl(stripe, abo, priceId, origin) };
      return new Response(JSON.stringify(antwort), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let customerId = existingSub?.stripe_customer_id;

    // Neuen Stripe Customer anlegen falls noch keiner existiert
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { supabase_user_id: user.id },
      });
      customerId = customer.id;
    }

    // Partner-Programm: Nutzer, die über den Makler-QR-Code kamen, bekommen den
    // Partner-Gutschein automatisch (Secret PARTNER_STRIPE_COUPON). Ohne Secret
    // oder ohne Zuordnung bleibt alles wie bisher (Promo-Codes erlaubt).
    // Gelesen mit dem Nutzer-JWT — RLS erlaubt nur die eigene Zuordnung.
    const partnerCoupon = Deno.env.get('PARTNER_STRIPE_COUPON') ?? '';
    let partnerRabatt = false;
    if (partnerCoupon) {
      const { data: zuordnung } = await supabase
        .from('partner_zuordnungen')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();
      partnerRabatt = !!zuordnung;
    }

    // Stripe Checkout Session erstellen
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      line_items: [{
        price: priceId,
        quantity: 1,
      }],
      mode: 'subscription',
      // Hinweis direkt am Bestellbutton (Pflichtinformationen vor Vertragsschluss)
      custom_text: { submit: { message: BESTELLHINWEIS } },
      billing_address_collection: 'auto',
      tax_id_collection: { enabled: true },
      success_url: `${origin}/app?checkout=success`,
      cancel_url:  `${origin}/app?checkout=cancel`,
      locale:      'de',
      // Nutzer-ID auch an der Session: der Webhook ordnet den Kauf damit direkt zu
      metadata: { ...mlMetadata, supabase_user_id: user.id },
      subscription_data: {
        metadata: { ...mlMetadata, supabase_user_id: user.id, ...(partnerRabatt ? { partner: 'makler-qr' } : {}) },
      },
      // Stripe erlaubt entweder einen festen Gutschein ODER die Eingabe von Promo-Codes
      ...(partnerRabatt
        ? { discounts: [{ coupon: partnerCoupon }] }
        : { allow_promotion_codes: true }),
    });

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('create-checkout Fehler:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
