// ─── Gemeinsame Abo-Logik für create-checkout und stripe-webhook ─────────────
// Ohne URL-Importe: Stripe- und Supabase-Client werden übergeben, damit sich die
// Regeln in tests/abo.jsx ohne echte Dienste prüfen lassen.

// deno-lint-ignore-file no-explicit-any

// Price ID → Plan (Fallback, falls die Preis-Metadaten in Stripe fehlen)
export const PRICE_PLAN_MAP: Record<string, string> = {
  'price_1TrO4kAgxhdShtqv66hFPJL9': 'starter',
  'price_1TrO4tAgxhdShtqv3GY2EPsO': 'starter',
  'price_1TrO51AgxhdShtqvT6Ap9FLZ': 'standard',
  'price_1TrO57AgxhdShtqvSGMPwSPQ': 'standard',
  'price_1TrO5DAgxhdShtqvULJ8EUHi': 'pro',
  'price_1TrO5MAgxhdShtqvWWC3AQAa': 'pro',
};

// Steht auf der Stripe-Seite direkt am Bestellbutton
export const BESTELLHINWEIS = 'Du schließt ein kostenpflichtiges Abo ab. Es verlängert sich automatisch, bis du kündigst. '
  + 'Es gelten unsere [AGB](https://www.renditly.de/agb) und die [Widerrufsbelehrung](https://www.renditly.de/widerruf): '
  + 'Du kannst den Vertrag 14 Tage lang widerrufen und jederzeit [online kündigen](https://www.renditly.de/kuendigen).';

// Abos, für die der Kunde zahlt oder gerade zahlen soll. NICHT dabei: 'incomplete'
// (erste Zahlung fehlt noch), 'incomplete_expired', 'canceled'.
const LAUFEND = new Set(['active', 'trialing', 'past_due', 'unpaid', 'paused']);
export const istLaufend = (abo: any): boolean => !!abo && LAUFEND.has(abo.status);

// WICHTIG: subscription.metadata.plan wird bewusst NICHT verwendet (wäre beim anonymen
// Checkout vom Client manipulierbar). Nur Preis-Metadaten oder PRICE_PLAN_MAP zählen.
export function extractPlan(abo: any): string {
  const price = abo?.items?.data?.[0]?.price;
  return price?.metadata?.plan || PRICE_PLAN_MAP[price?.id] || 'starter';
}

const holeAbo = async (stripe: any, id: string) => {
  try {
    return await stripe.subscriptions.retrieve(id);
  } catch (err: any) {
    if (err?.code === 'resource_missing') return null;
    throw err;
  }
};

// Welcher Nutzer gehört zu einem Abo? Metadaten zuerst, sonst unsere eigene Tabelle.
export async function userFuerAbo(supabase: any, abo: any): Promise<string | null> {
  if (abo.metadata?.supabase_user_id) return abo.metadata.supabase_user_id;
  for (const [spalte, wert] of [['stripe_subscription_id', abo.id], ['stripe_customer_id', abo.customer]]) {
    if (!wert) continue;
    const { data, error } = await supabase.from('subscriptions').select('user_id').eq(spalte, wert).maybeSingle();
    if (error) throw new Error(`Nutzer zum Abo nicht lesbar: ${error.message}`);
    if (data?.user_id) return data.user_id;
  }
  return null;
}

// Abo beim Nutzer eintragen. Fehler werden geworfen: der Webhook antwortet dann mit 500
// und Stripe versucht es erneut (vorher ging die Freischaltung still verloren).
export async function aboEintragen(
  { stripe, supabase }: { stripe: any; supabase: any }, userId: string, abo: any,
): Promise<'eingetragen' | 'ignoriert'> {
  const { data: zeile, error: leseFehler } = await supabase
    .from('subscriptions').select('stripe_subscription_id').eq('user_id', userId).maybeSingle();
  if (leseFehler) throw new Error(`Abo-Zeile nicht lesbar: ${leseFehler.message}`);

  const bisher = zeile?.stripe_subscription_id ?? null;
  let abzuloesen: any = null;
  if (bisher !== abo.id) {
    // Ein nicht (mehr) laufendes fremdes Abo darf weder Testphase noch aktuelles Abo überschreiben
    if (!istLaufend(abo)) return 'ignoriert';
    if (bisher) {
      const alt = await holeAbo(stripe, bisher);
      if (istLaufend(alt)) {
        if (alt.created > abo.created) return 'ignoriert'; // verspätetes Ereignis des älteren Abos
        abzuloesen = alt;
      }
    }
  }

  const { error } = await supabase.from('subscriptions').upsert({
    user_id: userId,
    stripe_customer_id: abo.customer,
    stripe_subscription_id: abo.id,
    status: abo.status,
    plan: extractPlan(abo),
    current_period_start: new Date(abo.current_period_start * 1000).toISOString(),
    current_period_end: new Date(abo.current_period_end * 1000).toISOString(),
    cancel_at_period_end: abo.cancel_at_period_end,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) {
    // Konto wurde inzwischen gelöscht: Wiederholen hilft nicht
    if (error.code === '23503') { console.error(`Konto ${userId} existiert nicht mehr, Abo ${abo.id}`); return 'ignoriert'; }
    throw new Error(`Abo nicht gespeichert: ${error.message}`);
  }

  // Zweites Abo (z. B. Kauf über die Startseite trotz bestehendem Abo): das ältere
  // verlängert sich nicht mehr, damit niemand dauerhaft doppelt zahlt.
  if (abzuloesen && !abzuloesen.cancel_at_period_end) {
    await stripe.subscriptions.update(abzuloesen.id, { cancel_at_period_end: true });
    console.warn(`Doppeltes Abo: ${abzuloesen.id} endet zum Laufzeitende, aktuell ist ${abo.id} (user=${userId})`);
  }
  return 'eingetragen';
}

// Laufendes Abo eines eingeloggten Nutzers — auch wenn unsere Tabelle es nicht kennt.
// Kunden werden nur über die von uns gesetzte Nutzer-ID zugeordnet, nie allein über die
// E-Mail-Adresse (sonst käme man mit einer fremden Adresse an ein fremdes Abo).
export async function laufendesAbo(stripe: any, user: { id: string; email?: string }, zeile: any): Promise<any | null> {
  if (zeile?.stripe_subscription_id) {
    const abo = await holeAbo(stripe, zeile.stripe_subscription_id);
    if (istLaufend(abo)) return abo;
  }
  const kunden = new Set<string>(zeile?.stripe_customer_id ? [zeile.stripe_customer_id] : []);
  if (user.email) {
    const treffer = await stripe.customers.list({ email: user.email, limit: 100 });
    treffer.data.filter((k: any) => k.metadata?.supabase_user_id === user.id).forEach((k: any) => kunden.add(k.id));
  }
  for (const customer of kunden) {
    const abos = await stripe.subscriptions.list({ customer, limit: 100 });
    const abo = abos.data.find(istLaufend);
    if (abo) return abo;
  }
  return null;
}

const PORTAL_VERSION = 'tarifwechsel-1';

async function portalKonfiguration(stripe: any, priceId: string): Promise<string> {
  const vorhandene = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  const da = vorhandene.data.find((k: any) => k.metadata?.renditly === PORTAL_VERSION);
  if (da) return da.id;
  const produkte = new Map<string, string[]>();
  for (const id of new Set([...Object.keys(PRICE_PLAN_MAP), priceId])) {
    const preis = await stripe.prices.retrieve(id);
    const produkt = typeof preis.product === 'string' ? preis.product : preis.product.id;
    if (preis.active) produkte.set(produkt, [...(produkte.get(produkt) ?? []), id]);
  }
  const neu = await stripe.billingPortal.configurations.create({
    business_profile: { privacy_policy_url: 'https://www.renditly.de/privacy' },
    features: {
      customer_update: { enabled: true, allowed_updates: ['address', 'tax_id'] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ['price'],
        proration_behavior: 'always_invoice', // Differenz sofort, Stripe zeigt sie vor dem Bestätigen
        products: [...produkte].map(([product, prices]) => ({ product, prices })),
      },
    },
    metadata: { renditly: PORTAL_VERSION },
  });
  return neu.id;
}

// Tarifwechsel am bestehenden Abo: der Kunde bestätigt auf der Stripe-Seite. Es entsteht
// nie ein zweites Abo — klappt der direkte Weg nicht, öffnet sich das normale Kundenportal.
export async function tarifwechselUrl(stripe: any, abo: any, priceId: string, origin: string): Promise<string> {
  const basis = { customer: abo.customer, locale: 'de', return_url: `${origin}/app?checkout=updated` };
  try {
    const configuration = await portalKonfiguration(stripe, priceId);
    try {
      const s = await stripe.billingPortal.sessions.create({
        ...basis, configuration,
        flow_data: {
          type: 'subscription_update_confirm',
          subscription_update_confirm: { subscription: abo.id, items: [{ id: abo.items.data[0].id, price: priceId, quantity: 1 }] },
          after_completion: { type: 'redirect', redirect: { return_url: basis.return_url } },
        },
      });
      return s.url;
    } catch (err) {
      console.error('Direkter Tarifwechsel nicht möglich, öffne Kundenportal:', err);
      return (await stripe.billingPortal.sessions.create({ ...basis, configuration })).url;
    }
  } catch (err) {
    console.error('Eigene Portal-Konfiguration nicht nutzbar, nehme Standard:', err);
    return (await stripe.billingPortal.sessions.create(basis)).url;
  }
}
