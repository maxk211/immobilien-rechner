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
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';
import { aboEintragen, userFuerAbo } from '../_shared/abo.ts';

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

        // Eingeloggter Kauf: die Nutzer-ID steht an der Session bzw. am Abo
        const metaUserId = session.metadata?.supabase_user_id ?? subscription.metadata?.supabase_user_id;
        if (metaUserId) {
          await aboEintragen({ stripe, supabase }, metaUserId, subscription);
          if (subscription.metadata?.login_mail !== 'offen') break;
        }

        // Kauf über die Startseite: Konto zur Stripe-E-Mail finden oder anlegen
        const email = session.customer_details?.email?.trim().toLowerCase();
        if (!email) throw new Error(`Keine E-Mail in checkout.session.completed (${session.id})`);
        if (!metaUserId) {
          const userId = await getOrCreateUser(email);
          await aboEintragen({ stripe, supabase }, userId, subscription);
          // Nutzer-ID am Abo merken — sonst lassen sich Verlängerungen nicht zuordnen
          await stripe.subscriptions.update(subscription.id, { metadata: { supabase_user_id: userId, login_mail: 'offen' } });
        }
        await sendLoginLink(email);
        // Stripe kann Ereignisse mehrfach zustellen: Mail nur einmal verschicken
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

async function sendLoginLink(email: string) {
  try {
    const { data, error } = await supabase.auth.admin.generateLink({ type: 'magiclink', email, options: { redirectTo: APP_URL } });
    const link = data?.properties?.action_link;
    if (error || !link) throw new Error(error?.message ?? 'kein Link erhalten');
    await sendMail(email, link);
  } catch (err) {
    console.error('Login-Mail über SMTP fehlgeschlagen, versuche Supabase:', err);
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: APP_URL } });
    if (error) throw new Error(`Login-Link nicht verschickt: ${error.message}`);
  }
}

async function sendMail(email: string, link: string) {
  const host = Deno.env.get('SMTP_HOST');
  const port = Number(Deno.env.get('SMTP_PORT') || '587');
  const user = Deno.env.get('SMTP_USER');
  const pass = Deno.env.get('SMTP_PASS');
  if (!host || !user || !pass) throw new Error('SMTP nicht konfiguriert');

  const hinweis = `Der Link gilt nur einmal und nur kurze Zeit. Ist er abgelaufen, klicke auf ${APP_URL} auf „Passwort vergessen?“ und vergib ein eigenes Passwort. Damit meldest du dich auch künftig an.`;
  const client = new SMTPClient({
    connection: { hostname: host, port, tls: port === 465, auth: { username: user, password: pass } },
  });
  try {
    await client.send({
      from: Deno.env.get('SMTP_FROM') || user,
      to: email,
      subject: 'Dein Zugang zu renditly',
      content: `Hallo,\n\ndanke für deinen Kauf. Dein Konto ist eingerichtet.\n\nBei renditly einloggen:\n${link}\n\n${hinweis}\n\nViele Grüße\nDein renditly-Team`,
      html: `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; color: #1e293b;">
      <p style="font-size: 15px; line-height: 1.6;">Hallo,</p>
      <p style="font-size: 15px; line-height: 1.6;">danke für deinen Kauf. Dein Konto ist eingerichtet.</p>
      <a href="${link.replace(/&/g, '&amp;')}" style="display: inline-block; margin: 16px 0; padding: 12px 24px; background: #6366f1; color: #ffffff; text-decoration: none; font-weight: 700; border-radius: 12px; font-size: 14px;">Bei renditly einloggen</a>
      <p style="font-size: 13px; line-height: 1.6; color: #64748b;">${hinweis}</p>
      <p style="font-size: 13px; line-height: 1.6; color: #64748b; margin-top: 24px;">Viele Grüße<br/>Dein renditly-Team</p>
    </div>`,
    });
  } finally {
    try { await client.close(); } catch { /* Verbindung war schon zu */ }
  }
}
