-- ─── Migration 016: Kündigungen und Widerrufe ───────────────────────────────
-- Nachweis über Inhalt und Eingang (§ 312k, § 356a BGB). Zugriff nur über die Edge Function
-- vertrag-erklaerung (Service Role): RLS ist an und es gibt bewusst keine Policy.
CREATE TABLE IF NOT EXISTS public.vertragserklaerungen (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  art                      text NOT NULL CHECK (art IN ('kuendigung', 'widerruf')),
  name                     text NOT NULL,
  email                    text NOT NULL,
  vertrag                  text,
  kuendigungsart           text CHECK (kuendigungsart IN ('ordentlich', 'ausserordentlich')),
  grund                    text,
  gewuenscht_zum           date,
  eingegangen_am           timestamptz NOT NULL DEFAULT now(),
  erledigt                 boolean NOT NULL DEFAULT false,
  bestaetigung_verschickt  boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS vertragserklaerungen_email_idx ON public.vertragserklaerungen (email, eingegangen_am);
ALTER TABLE public.vertragserklaerungen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vertragserklaerungen FROM anon, authenticated;
