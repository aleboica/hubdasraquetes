-- Migração 002: Ingestão Híbrida, Deduplicação (dedupe_key) e Monitoramento das 21 Fontes
-- Hub das Raquetes (Neon Postgres)

ALTER TABLE public.torneios
  ADD COLUMN IF NOT EXISTS source_platform text,
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS source_external_id text,
  ADD COLUMN IF NOT EXISTS ingestion_method text NOT NULL DEFAULT 'api_feed',
  ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'verified',
  ADD COLUMN IF NOT EXISTS dedupe_key text;

CREATE INDEX IF NOT EXISTS idx_torneios_dedupe_key ON public.torneios (dedupe_key);
CREATE INDEX IF NOT EXISTS idx_torneios_source_platform ON public.torneios (source_platform);

CREATE TABLE IF NOT EXISTS public.ingestion_sources (
  slug text PRIMARY KEY,
  name text NOT NULL,
  display_label text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}'::text[],
  priority text NOT NULL DEFAULT 'medium',
  integration_type text NOT NULL,
  default_method text NOT NULL,
  auto_readable boolean NOT NULL DEFAULT false,
  official_url text,
  sports text[] NOT NULL DEFAULT '{}'::text[],
  notes text,
  last_synced_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ingestion_sources ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'ingestion_sources' AND policyname = 'ingestion_sources_select_public'
  ) THEN
    CREATE POLICY ingestion_sources_select_public
      ON public.ingestion_sources FOR SELECT
      TO anonymous, authenticated
      USING (true);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.ingestion_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_platform text NOT NULL,
  ingestion_method text NOT NULL,
  status text NOT NULL DEFAULT 'ok',
  received_count integer NOT NULL DEFAULT 0,
  inserted_count integer NOT NULL DEFAULT 0,
  updated_count integer NOT NULL DEFAULT 0,
  skipped_duplicates integer NOT NULL DEFAULT 0,
  details text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ingestion_logs_created_at ON public.ingestion_logs (created_at DESC);

ALTER TABLE public.ingestion_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'ingestion_logs' AND policyname = 'ingestion_logs_select_public'
  ) THEN
    CREATE POLICY ingestion_logs_select_public
      ON public.ingestion_logs FOR SELECT
      TO anonymous, authenticated
      USING (true);
  END IF;
END $$;
