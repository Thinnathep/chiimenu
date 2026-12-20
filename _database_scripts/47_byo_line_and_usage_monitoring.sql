-- =============================================================================
-- Migration 47: BYO LINE Channel Access Token Secrets & Usage Monitoring Indexes
-- Date: 2026-12-20
-- Purpose:
--   1. Create private table public.store_line_secrets so merchants can connect
--      their own LINE Official Account (BYO LINE OA) without exposing tokens to
--      anonymous customer menu queries (`anon` has ZERO access).
--   2. Enforce strict non-recursive RLS (store owner or 3-layer public.is_admin()).
--   3. Add composite indexes on public.orders and public.usage_logs so Admin
--      Usage & Quota Monitoring (/api/admin/usage) aggregates fast.
--
-- HOW TO RUN IN SUPABASE DASHBOARD:
--   1. Verify you selected the right Supabase Project (matching SUPABASE_URL in .env)
--   2. Open SQL Editor -> New Query -> Paste this entire file -> Click "Run"
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. PRIVATE BYO LINE SECRETS TABLE (Zero Anonymous Access)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.store_line_secrets (
  store_id uuid NOT NULL PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
  channel_access_token text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.store_line_secrets ENABLE ROW LEVEL SECURITY;

-- Explicitly revoke all access from anon (public menu queries must never read tokens)
REVOKE ALL ON TABLE public.store_line_secrets FROM anon;
REVOKE ALL ON TABLE public.store_line_secrets FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE public.store_line_secrets TO authenticated;
GRANT ALL ON TABLE public.store_line_secrets TO service_role;

DROP POLICY IF EXISTS "Store owners or admins can view line secrets" ON public.store_line_secrets;
CREATE POLICY "Store owners or admins can view line secrets"
ON public.store_line_secrets FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id = store_line_secrets.store_id
      AND s.owner_id = auth.uid()
  )
  OR public.is_admin()
);

DROP POLICY IF EXISTS "Store owners or admins can insert line secrets" ON public.store_line_secrets;
CREATE POLICY "Store owners or admins can insert line secrets"
ON public.store_line_secrets FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id = store_line_secrets.store_id
      AND s.owner_id = auth.uid()
  )
  OR public.is_admin()
);

DROP POLICY IF EXISTS "Store owners or admins can update line secrets" ON public.store_line_secrets;
CREATE POLICY "Store owners or admins can update line secrets"
ON public.store_line_secrets FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id = store_line_secrets.store_id
      AND s.owner_id = auth.uid()
  )
  OR public.is_admin()
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id = store_line_secrets.store_id
      AND s.owner_id = auth.uid()
  )
  OR public.is_admin()
);

-- -----------------------------------------------------------------------------
-- 2. COMPOSITE INDEXES FOR ADMIN USAGE & QUOTA MONITORING
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_orders_created_line
  ON public.orders (created_at DESC, line_notified);

CREATE INDEX IF NOT EXISTS idx_usage_logs_event_created
  ON public.usage_logs (event_type, created_at DESC);

COMMIT;

-- =============================================================================
-- ROLLBACK INSTRUCTIONS (Manual — Run only if reverting Migration 47)
-- =============================================================================
-- BEGIN;
-- DROP INDEX IF EXISTS public.idx_usage_logs_event_created;
-- DROP INDEX IF EXISTS public.idx_orders_created_line;
-- DROP POLICY IF EXISTS "Store owners or admins can update line secrets" ON public.store_line_secrets;
-- DROP POLICY IF EXISTS "Store owners or admins can insert line secrets" ON public.store_line_secrets;
-- DROP POLICY IF EXISTS "Store owners or admins can view line secrets" ON public.store_line_secrets;
-- DROP TABLE IF EXISTS public.store_line_secrets;
-- COMMIT;
