// ─── Supabase Edge Function: stripe-webhook ──────────────────────────────────
// Empfängt Events von Stripe und aktualisiert die subscriptions-Tabelle.
// Bei anonymem Checkout: erstellt Supabase-User aus Stripe-E-Mail + verschickt den Login-Link per E-Mail.
//
// Muss mit --no-verify-jwt deployt werden (siehe .github/workflows/supabase-deploy.yml):
// Stripe schickt keinen Supabase-Login, geprüft wird die Stripe-Signatur.
// ─────────────────────────────────────────────────────────────────────────────

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import Stripe from 'https://esm.sh/stripe@13.6.0?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { aboEintragen, userFuerAbo } from '../_shared/abo.ts';
import { bestellbestaetigung } from '../_shared/bestellung.ts';
import { sendeMail } from '../_shared/mail.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  apiVersion: '2023-10-16',
  httpClient: Stripe.createFetchHttpClient(),
});

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
);

serve(async (req) => {
  const signature = req.headers.get('stripe-signature');
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body,
      signature ?? '',
      Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? ''
    );
  } catch (err) {
    console.error('Webhook Signatur ungültig:', err.message);
    return new Response(`Webhook Fehler: ${err.message}`, { status: 400 });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode !== 'subscription') break;

        const subscription = await stripe.subscriptions.retrieve(session.subscription as string);

        const email = session.customer_details?.email?.trim().toLowerCase();
        // Kauf über die Startseite: 'offen' = Konto steht, Mail mit Login-Link fehlt noch
        const metaUserId = session.metadata?.supabase_user_id ?? subscription.metadata?.supabase_user_id;
        const mitLogin = !metaUserId || subscription.metadata?.login_mail === 'offen';

        if (metaUserId) {
          await aboEintragen({ stripe, supabase }, metaUserId, subscription);
        } else {
          if (!email) throw new Error(`Keine E-Mail in checkout.session.completed (${session.id})`);
          const userId = await getOrCreateUser(email);
          await aboEintragen({ stripe, supabase }, userId, subscription);
          // Nutzer-ID am Abo merken — sonst lassen sich Verlängerungen nicht zuordnen
          await stripe.subscriptions.update(subscription.id, { metadata: { supabase_user_id: userId, login_mail: 'offen' } });
        }

        // Stripe kann Ereignisse mehrfach zustellen: Bestätigung nur einmal verschicken
        if (!email || subscription.metadata?.login_mail === 'gesendet') break;
        if (mitLogin) await sendLoginLink(email, subscription);
        else {
          // Tarif ist schon frei: ein Mailproblem soll das Ereignis nicht scheitern lassen
          try { await sendeMail({ to: email, ...bestellbestaetigung(subscription, null) }); }
          catch (err) { console.error(`Bestellbestätigung nicht verschickt (${subscription.id}):`, err); break; }
        }
        await stripe.subscriptions.update(subscription.id, { metadata: { login_mail: 'gesendet' } });
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        // Aktuellen Stand holen: Ereignisse können verspätet oder in falscher Reihenfolge kommen
        const subscription = await stripe.subscriptions.retrieve((event.data.object as Stripe.Subscription).id);
        const userId = await userFuerAbo(supabase, subscription);
        if (userId) await aboEintragen({ stripe, supabase }, userId, subscription);
        // sonst: Kauf über die Startseite, checkout.session.completed legt das Konto an
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const { error } = await supabase
          .from('subscriptions')
          .update({ status: 'canceled', plan: 'free', updated_at: new Date().toISOString() })
          .eq('stripe_subscription_id', subscription.id);
        if (error) throw new Error(`Kündigung nicht gespeichert: ${error.message}`);
        break;
      }

      default:
        console.log(`Unbehandeltes Event: ${event.type}`);
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { 'Content-Type': 'application/json' },
    });

  } catch (err) {
    console.error('Webhook Verarbeitungsfehler:', err);
    return new Response(`Server Fehler: ${err.message}`, { status: 500 });
  }
});

// ─── Supabase User erstellen oder finden ─────────────────────────────────────
async function getOrCreateUser(email: string): Promise<string> {
  const { data: createData, error: createError } = await supabase.auth.admin.createUser({
    email,
    email_confirm: true, // Zugang gibt es nur über den Link an genau diese Adresse
  });
  if (!createError && createData?.user?.id) return createData.user.id;

  // User existiert bereits — alle Seiten durchsuchen
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`listUsers: ${error.message}`);
    const gefunden = data.users.find((u: { email?: string }) => u.email?.toLowerCase() === email);
    if (gefunden) return gefunden.id;
    if (data.users.length < perPage) break;
  }
  throw new Error(`Konto weder gefunden noch angelegt: ${createError?.message ?? 'unbekannt'}`);
}

// ─── Login-Link per E-Mail ────────────────────────────────────────────────────
// generateLink() erzeugt nur den Link und verschickt nichts — die Mail geht deshalb über
// denselben SMTP-Zugang wie die Trial-Erinnerungen. Fällt SMTP aus, verschickt Supabase
// den Link über die eigene Vorlage. Scheitert beides, wiederholt Stripe das Ereignis.
const APP_URL = 'https://www.renditly.de/app';

async function sendLoginLink(email: string, subscription: Stripe.Subscription) {
  try {
    const { data, error } = await supabase.auth.admin.generateLink({ type: 'magiclink', email, options: { redirectTo: APP_URL } });
    const link = data?.properties?.action_link;
    if (error || !link) throw new Error(error?.message ?? 'kein Link erhalten');
    await sendeMail({ to: email, ...bestellbestaetigung(subscription, link) });
  } catch (err) {
    console.error('Login-Mail über SMTP fehlgeschlagen, versuche Supabase:', err);
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: APP_URL } });
    if (error) throw new Error(`Login-Link nicht verschickt: ${error.message}`);
  }
}
