// Führt die echten Edge Functions (create-checkout, stripe-webhook) mit nachgebautem
// Stripe, Supabase und Mailserver aus: Freischaltung, Login-Mail, Tarifwechsel, Doppel-Abos.
import { build } from 'esbuild';
import { mkdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

let ok = 0, fehler = 0;
const gleich = (a, b, t) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { fehler++; console.log('✗', t, JSON.stringify(a), '≠', JSON.stringify(b)); } };
for (const k of ['log', 'warn', 'error']) if (k !== 'log') console[k] = () => {};
const stumm = console.log; const leise = async (fn) => { console.log = () => {}; try { return await fn(); } finally { console.log = stumm; } };

// ── Nachbauten ──
const w = {}; // Zustand („Welt“) je Testfall
globalThis.__w = w;
const STARTER = 'price_1TrO4kAgxhdShtqv66hFPJL9', STANDARD = 'price_1TrO51AgxhdShtqvT6Ap9FLZ', PRO = 'price_1TrO5DAgxhdShtqvULJ8EUHi';
const neu = () => Object.assign(w, { abos: {}, kunden: {}, zeilen: [], erklaerungen: [], speichernKaputt: false, abosProKunde: null, nutzer: [], mails: [], otp: 0, checkouts: 0, portale: [], konfigs: [], smtpKaputt: false, otpKaputt: false, dbKaputt: false, flowKaputt: false, ich: null });
const abo = (id, o = {}) => (w.abos[id] = { id, status: 'active', created: 100, customer: 'cus_1', metadata: {}, cancel_at_period_end: false, current_period_start: 1.7e9, current_period_end: 1.9e9, items: { data: [{ id: 'si_' + id, price: { id: o.preis || STANDARD, metadata: {} } }] }, ...o });

class Stripe {
  static createFetchHttpClient() {}
  webhooks = { constructEventAsync: async (body, sig) => { if (sig !== 'gueltig') throw new Error('Signatur'); return JSON.parse(body); } };
  subscriptions = {
    retrieve: async (id) => { if (!w.abos[id]) throw Object.assign(new Error('weg'), { code: 'resource_missing' }); return structuredClone(w.abos[id]); },
    update: async (id, p) => { const a = w.abos[id]; Object.assign(a, { ...p, metadata: { ...a.metadata, ...(p.metadata || {}) } }); return a; },
    list: async ({ customer }) => ({ data: Object.values(w.abos).filter(a => a.customer === customer && a.status !== 'canceled') }),
  };
  customers = {
    list: async ({ email }) => ({ data: Object.values(w.kunden).filter(k => k.email === email) }),
    create: async (p) => (w.kunden.cus_neu = { id: 'cus_neu', ...p }),
  };
  prices = { retrieve: async (id) => ({ id, active: true, product: 'prod_' + id.slice(-3) }) };
  checkout = { sessions: { create: async (p) => { w.checkouts++; w.checkout = p; return { url: 'https://checkout' }; } } };
  billingPortal = {
    configurations: { list: async () => ({ data: w.konfigs }), create: async (p) => { const k = { id: 'bpc_' + w.konfigs.length, ...p }; w.konfigs.push(k); return k; } },
    sessions: { create: async (p) => { if (p.flow_data && w.flowKaputt) throw new Error('flow'); w.portale.push(p); return { url: p.flow_data ? 'https://portal/wechsel' : 'https://portal' }; } },
  };
}
const erklaerungsTabelle = () => {
  let satz = null, aend = null, email = null, id = null;
  const q = {
    select: () => q, gte: () => q, eq: (s, v) => { if (s === 'email') email = v; else id = v; return q; },
    insert: (x) => { satz = x; return q; }, update: (x) => { aend = x; return q; },
    single: async () => { if (w.speichernKaputt) return { data: null, error: { message: 'DB' } }; w.erklaerungen.push({ id: w.erklaerungen.length + 1, ...satz }); return { data: { id: w.erklaerungen.length }, error: null }; },
    then: (res) => { if (aend) Object.assign(w.erklaerungen.find(e => e.id === id), aend); res({ count: w.erklaerungen.filter(e => e.email === email).length, error: null }); },
  };
  return q;
};
const createClient = () => ({
  from: (tabelle) => {
    if (tabelle === 'vertragserklaerungen') return erklaerungsTabelle();
    let filter = [], op = null, werte;
    const q = {
      select: () => q, eq: (s, v) => { filter.push([s, v]); return q; },
      maybeSingle: async () => ({ data: w.zeilen.find(z => filter.every(([s, v]) => z[s] === v)) || null, error: null }),
      update: (x) => { op = 'u'; werte = x; return q; },
      upsert: async (x) => { if (w.dbKaputt) return { error: { message: 'DB' } }; const z = w.zeilen.find(y => y.user_id === x.user_id); if (z) Object.assign(z, x); else w.zeilen.push({ ...x }); return { error: null }; },
      then: (res) => { if (op === 'u') w.zeilen.filter(z => filter.every(([s, v]) => z[s] === v)).forEach(z => Object.assign(z, werte)); res({ error: null }); },
    };
    return q;
  },
  auth: {
    getUser: async () => ({ data: { user: w.ich }, error: null }),
    signInWithOtp: async () => { w.otp++; return { error: w.otpKaputt ? { message: 'otp' } : null }; },
    admin: {
      createUser: async ({ email }) => { if (w.nutzer.some(n => n.email === email)) return { data: {}, error: { message: 'gibt es schon' } }; const u = { id: 'u' + (w.nutzer.length + 1), email }; w.nutzer.push(u); return { data: { user: u }, error: null }; },
      listUsers: async ({ page, perPage }) => ({ data: { users: w.nutzer.slice((page - 1) * perPage, page * perPage) }, error: null }),
      generateLink: async () => ({ data: { properties: { action_link: 'https://login?a=1&b=2' } }, error: null }),
    },
  },
});
class SMTPClient { async send(m) { if (w.smtpKaputt) throw new Error('smtp'); w.mails.push(m); } async close() {} }
Object.assign(globalThis, { __mock: { Stripe, createClient, SMTPClient }, Deno: { env: { get: (k) => (k === 'SMTP_PORT' ? '465' : k === 'PARTNER_STRIPE_COUPON' ? '' : 'x') } } });

async function lade(name) {
  mkdirSync('node_modules/.cache', { recursive: true });
  const outfile = `node_modules/.cache/edge_${name}.mjs`;
  await build({
    entryPoints: [`supabase/functions/${name}/index.ts`], bundle: true, format: 'esm', platform: 'node', outfile, logLevel: 'error',
    plugins: [{ name: 'nachbau', setup(b) {
      b.onResolve({ filter: /^https:/ }, a => ({ path: a.path, namespace: 'nachbau' }));
      b.onLoad({ filter: /.*/, namespace: 'nachbau' }, a => ({ contents: a.path.includes('stripe') ? 'export default globalThis.__mock.Stripe' : a.path.includes('supabase') ? 'export const createClient = globalThis.__mock.createClient' : a.path.includes('denomailer') ? 'export const SMTPClient = globalThis.__mock.SMTPClient' : 'export const serve = (h) => { globalThis.__handler = h }' }));
    } }],
  });
  await import(pathToFileURL(resolve(outfile)));
  const h = globalThis.__handler;
  return (body, headers = {}) => leise(() => h(new Request('https://x', { method: 'POST', body: JSON.stringify(body), headers })));
}
const webhookRoh = await lade('stripe-webhook');
const checkout = await lade('create-checkout');
const webhook = async (type, object) => (await webhookRoh({ type, data: { object } }, { 'stripe-signature': 'gueltig' })).status;
const kauf = (o = {}) => ({ id: 'cs_1', mode: 'subscription', subscription: 'sub_1', customer: 'cus_1', metadata: {}, customer_details: { email: 'Neu@Kunde.de' }, ...o });

// ── Webhook ──
neu(); gleich((await webhookRoh({}, { 'stripe-signature': 'falsch' })).status, 400, 'falsche Signatur wird abgelehnt');

neu(); abo('sub_1');
gleich(await webhook('customer.subscription.created', { id: 'sub_1' }), 200, 'Abo-Ereignis vor dem Checkout stört nicht');
gleich(await webhook('checkout.session.completed', kauf()), 200, 'Kauf über Startseite');
gleich([w.zeilen[0]?.plan, w.zeilen[0]?.status, w.nutzer[0]?.email], ['standard', 'active', 'neu@kunde.de'], 'Konto angelegt und freigeschaltet');
gleich([w.mails.length, w.mails[0]?.to, w.mails[0]?.html.includes('href="https://login?a=1&amp;b=2"')], [1, 'neu@kunde.de', true], 'Login-Link wird wirklich verschickt');
await webhook('checkout.session.completed', kauf());
gleich([w.mails.length, w.zeilen.length], [1, 1], 'doppelte Zustellung: keine zweite Mail');
w.abos.sub_1.current_period_end = 2e9;
await webhook('customer.subscription.updated', { id: 'sub_1' });
gleich(w.zeilen[0].current_period_end, new Date(2e12).toISOString(), 'Verlängerung wird zugeordnet');
await webhook('customer.subscription.deleted', { id: 'sub_1' });
gleich(w.zeilen[0].status, 'canceled', 'Kündigung kommt an');

neu(); abo('sub_1'); w.nutzer = Array.from({ length: 1500 }, (_, i) => ({ id: 'n' + i, email: i === 1400 ? 'neu@kunde.de' : `x${i}@y.de` }));
await webhook('checkout.session.completed', kauf());
gleich(w.zeilen[0]?.user_id, 'n1400', 'bestehendes Konto auch jenseits von 1000 Nutzern');

neu(); abo('sub_1'); w.smtpKaputt = true;
gleich([await webhook('checkout.session.completed', kauf()), w.otp], [200, 1], 'SMTP aus: Supabase verschickt den Link');
neu(); abo('sub_1'); w.smtpKaputt = w.otpKaputt = true;
gleich(await webhook('checkout.session.completed', kauf()), 500, 'beide Mailwege aus: Stripe soll wiederholen');
w.smtpKaputt = false;
gleich([await webhook('checkout.session.completed', kauf()), w.mails.length], [200, 1], 'Wiederholung holt die Mail nach');
neu(); abo('sub_1'); w.dbKaputt = true;
gleich([await webhook('checkout.session.completed', kauf()), w.mails.length], [500, 0], 'Datenbankfehler: Stripe wiederholt statt stillem Verlust');

neu(); abo('sub_1', { metadata: { supabase_user_id: 'u9' } });
await webhook('checkout.session.completed', kauf({ metadata: { supabase_user_id: 'u9' } }));
gleich([w.zeilen[0]?.user_id, w.nutzer.length, w.mails.length, w.mails[0]?.html.includes('Bei renditly einloggen')], ['u9', 0, 1, false], 'Kauf mit Login: direkt zugeordnet, Bestätigung ohne Login-Link');
gleich(['Widerrufsbelehrung', 'Muster-Widerrufsformular', 'Allgemeine Geschäftsbedingungen', 'sub_1'].filter(t => !w.mails[0].html.includes(t)), [], 'Bestellbestätigung enthält Vertrag, Belehrung und AGB');
neu(); abo('sub_1', { metadata: { supabase_user_id: 'u9' } }); w.smtpKaputt = true;
gleich([await webhook('checkout.session.completed', kauf({ metadata: { supabase_user_id: 'u9' } })), w.zeilen[0]?.plan], [200, 'standard'], 'Kauf mit Login: Mailausfall blockiert die Freischaltung nicht');

neu(); abo('sub_1', { status: 'incomplete', metadata: { supabase_user_id: 'u9' } }); w.zeilen = [{ user_id: 'u9', status: 'trial', plan: 'trial' }];
await webhook('customer.subscription.created', { id: 'sub_1' });
gleich(w.zeilen[0].status, 'trial', 'unbezahltes Abo überschreibt die Testphase nicht');

neu(); abo('sub_1'); abo('sub_2', { created: 200, preis: PRO, customer: 'cus_2' }); w.nutzer = [{ id: 'u9', email: 'neu@kunde.de' }]; w.zeilen = [{ user_id: 'u9', stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1' }];
await webhook('checkout.session.completed', kauf({ subscription: 'sub_2', customer: 'cus_2' }));
gleich([w.zeilen[0].stripe_subscription_id, w.zeilen[0].plan, w.abos.sub_1.cancel_at_period_end, w.abos.sub_2.cancel_at_period_end], ['sub_2', 'pro', true, false], 'Doppelkauf: neues Abo gilt, altes läuft aus');
await webhook('customer.subscription.updated', { id: 'sub_1' });
gleich(w.zeilen[0].stripe_subscription_id, 'sub_2', 'Nachzügler des alten Abos ändert nichts');
w.abos.sub_1.status = 'canceled'; await webhook('customer.subscription.deleted', { id: 'sub_1' });
gleich(w.zeilen[0].status, 'active', 'Ende des alten Abos sperrt nicht');

// ── Checkout ──
const antwort = async (body) => { const r = await checkout(body, { origin: 'https://www.renditly.de' }); return [r.status, await r.json()]; };
neu(); gleich((await antwort({ priceId: PRO }))[0], 401, 'ohne Login kein Checkout');
neu(); w.ich = { id: 'u9', email: 'a@b.de' };
gleich(await antwort({ priceId: PRO }), [200, { url: 'https://checkout' }], 'erstes Abo: normaler Checkout');
gleich([w.checkout.metadata.supabase_user_id, w.checkout.subscription_data.metadata.supabase_user_id], ['u9', 'u9'], 'Nutzer-ID an Session und Abo');

neu(); w.ich = { id: 'u9', email: 'a@b.de' }; abo('sub_1'); w.zeilen = [{ user_id: 'u9', stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1' }];
gleich(await antwort({ priceId: PRO }), [200, { url: 'https://portal/wechsel' }], 'Tarifwechsel am bestehenden Abo');
gleich([w.checkouts, w.portale[0].flow_data.subscription_update_confirm.subscription], [0, 'sub_1'], 'kein zweites Abo');
await antwort({ priceId: STARTER }); gleich(w.konfigs.length, 1, 'Portal-Konfiguration nur einmal anlegen');
gleich((await antwort({ priceId: STANDARD }))[1], { hinweis: 'Du hast diesen Tarif bereits.' }, 'gleicher Tarif: Hinweis');
w.flowKaputt = true; gleich(await antwort({ priceId: PRO }), [200, { url: 'https://portal' }], 'Rückfall auf Kundenportal'); gleich(w.checkouts, 0, 'auch dann kein zweites Abo');

neu(); w.ich = { id: 'u9', email: 'a@b.de' }; abo('sub_1'); w.kunden.cus_1 = { id: 'cus_1', email: 'a@b.de', metadata: { supabase_user_id: 'u9' } };
gleich((await antwort({ priceId: PRO }))[1].url, 'https://portal/wechsel', 'bezahltes, nie freigeschaltetes Abo wird erkannt');
w.kunden.cus_1.metadata = {};
gleich((await antwort({ priceId: PRO }))[1].url, 'https://checkout', 'fremder Stripe-Kunde mit gleicher E-Mail bleibt unzugänglich');

// ── Kündigen und Widerrufen ──
const erklaerungRoh = await lade('vertrag-erklaerung');
const erklaere = async (b) => { const r = await erklaerungRoh(b); return [r.status, await r.json()]; };
const wer = { name: 'Max Muster', email: 'Kunde@B.de', vertrag: 'Standard' };
const mitAbo = (o) => { neu(); w.kunden.cus_1 = { id: 'cus_1', email: 'kunde@b.de' }; return abo('sub_1', o); };
const TAG = 86400, jetztS = Math.floor(Date.now() / 1000);

mitAbo({ current_period_end: jetztS + 10 * TAG });
let [st, an] = await erklaere({ art: 'kuendigung', kuendigungsart: 'ordentlich', ...wer });
gleich([st, w.abos.sub_1.cancel_at_period_end, w.erklaerungen[0]?.erledigt, w.erklaerungen[0]?.bestaetigung_verschickt, w.mails.length], [200, true, true, true, 2], 'Kündigung: Abo läuft aus, gespeichert, Kunde und Team informiert');
gleich([w.mails[0].to, /Eingegangen am: \d\d\.\d\d\.\d{4}, \d\d:\d\d:\d\d Uhr/.test(w.mails[0].content), /endet am/.test(w.mails[0].content)], ['kunde@b.de', true, true], 'Bestätigung mit Datum, Uhrzeit und Vertragsende');
const bekannt = Object.keys(an).sort();
neu(); [st, an] = await erklaere({ art: 'kuendigung', ...wer });
gleich([st, Object.keys(an).sort(), /endet am|Abo gefunden|sub_/.test(JSON.stringify(an)), /ZU ERLEDIGEN/.test(w.mails[1].subject)], [200, bekannt, false, true], 'unbekannte Adresse: gleiche Antwort, Team kümmert sich');

mitAbo(); await erklaere({ art: 'widerruf', ...wer });
gleich([w.abos.sub_1.cancel_at_period_end, w.mails.length, /ZU ERLEDIGEN: Widerruf/.test(w.mails[1].subject), w.erklaerungen[0].erledigt], [false, 2, true, false], 'Widerruf: Team erledigt Erstattung');
mitAbo(); gleich((await erklaere({ art: 'kuendigung', kuendigungsart: 'ausserordentlich', ...wer }))[0], 400, 'fristlos ohne Grund wird nachgefragt');
await erklaere({ art: 'kuendigung', kuendigungsart: 'ausserordentlich', grund: 'Ausfall', ...wer });
gleich([w.abos.sub_1.cancel_at_period_end, w.mails[0].content.includes('Grund: Ausfall')], [false, true], 'fristlos: nicht automatisch');
gleich((await erklaere({ art: 'widerruf', name: 'x', email: 'a@b.de, c@d.de' }))[0], 400, 'mehrere Empfänger werden abgelehnt');

const jahr = (start) => mitAbo({ start_date: start, current_period_start: jetztS - 60 * TAG, current_period_end: jetztS + 305 * TAG, items: { data: [{ id: 'si', price: { id: STANDARD, metadata: {}, recurring: { interval: 'year' } } }] } });
jahr(jetztS - 60 * TAG); await erklaere({ art: 'kuendigung', ...wer });
gleich([w.abos.sub_1.cancel_at_period_end, w.abos.sub_1.cancel_at], [true, undefined], 'erstes Jahr: Ende der Laufzeit');
jahr(jetztS - 425 * TAG); await erklaere({ art: 'kuendigung', ...wer });
gleich([w.abos.sub_1.cancel_at_period_end, w.abos.sub_1.cancel_at > jetztS + 27 * TAG && w.abos.sub_1.cancel_at < jetztS + 32 * TAG, /anteilige Erstattung/.test(w.mails[1].content)], [false, true, true], 'verlängertes Jahr: ein Monat Frist');

mitAbo(); abo('sub_2'); await erklaere({ art: 'kuendigung', ...wer });
gleich([w.abos.sub_1.cancel_at_period_end, w.abos.sub_2.cancel_at_period_end], [false, false], 'mehrere Abos: nichts automatisch');
mitAbo(); w.smtpKaputt = true; [st, an] = await erklaere({ art: 'widerruf', ...wer });
gleich([st, an.mailOk, w.erklaerungen.length], [200, false, 1], 'Mail aus: gespeichert, Kunde soll selbst sichern');
w.speichernKaputt = true; gleich((await erklaere({ art: 'widerruf', ...wer }))[0], 500, 'nichts angekommen: Fehler statt falscher Bestätigung');
mitAbo(); for (let i = 0; i < 8; i++) await erklaere({ art: 'widerruf', ...wer });
gleich([w.mails.filter(m => m.to === 'kunde@b.de').length, w.erklaerungen.length], [5, 8], 'höchstens fünf Bestätigungen pro Tag');

gleich(/deploy vertrag-erklaerung --no-verify-jwt/.test(readFileSync('.github/workflows/supabase-deploy.yml', 'utf8')), true, 'Kündigen/Widerrufen ohne Login erreichbar');
gleich(/deploy stripe-webhook --no-verify-jwt/.test(readFileSync('.github/workflows/supabase-deploy.yml', 'utf8')), true, 'Webhook wird ohne JWT-Pflicht deployt');

console.log(fehler ? `Edge Functions: ${fehler} Fehler, ${ok} ok` : `Edge Functions: alle ${ok} Prüfungen grün`);
process.exit(fehler ? 1 : 0);
