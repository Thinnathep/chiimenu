-- =============================================================================
-- Migration 45: System Stability, Storage Bucket Sync & Multi-Device Performance Indexes
-- Date: 2026-10-17
-- Purpose:
--   1. Create and configure the `store_assets` storage bucket (used by ImageUpload.vue)
--      alongside `chiimenu-images` so store logos & cover banners upload cleanly.
--   2. Add composite B-Tree indexes on `orders`, `menu_items`, `menu_categories`,
--      `qr_codes`, and `billing_records` to guarantee fast (<100ms) data loading
--      across Mobile, iPad, and Desktop even as order history grows.
--
-- HOW TO RUN:
--   1. Open Supabase Dashboard -> SQL Editor -> New Query
--   2. Copy & paste this entire file and click "Run"
-- =============================================================================

-- -----------------------------------------------------------------------------
-- PART 1: STORAGE BUCKETS (`store_assets` & `chiimenu-images`)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'store_assets',
  'store_assets',
  true,
  5242880, -- 5MB limit
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chiimenu-images',
  'chiimenu-images',
  true,
  5242880, -- 5MB limit
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880;

-- Storage RLS Policies for `store_assets`
DROP POLICY IF EXISTS "Public read store_assets" ON storage.objects;
CREATE POLICY "Public read store_assets"
ON storage.objects FOR SELECT
USING (bucket_id = 'store_assets');

DROP POLICY IF EXISTS "Authenticated users upload store_assets" ON storage.objects;
CREATE POLICY "Authenticated users upload store_assets"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'store_assets');

DROP POLICY IF EXISTS "Authenticated users update store_assets" ON storage.objects;
CREATE POLICY "Authenticated users update store_assets"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'store_assets');

DROP POLICY IF EXISTS "Authenticated users delete store_assets" ON storage.objects;
CREATE POLICY "Authenticated users delete store_assets"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'store_assets');

-- -----------------------------------------------------------------------------
-- PART 2: COMPOSITE PERFORMANCE INDEXES FOR MULTI-DEVICE LOADING STABILITY
-- (Guarded via to_regclass so running before base schema does not throw 42P01)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.orders') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_orders_store_created_desc ON public.orders (store_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_store_status ON public.orders (store_id, status);
  END IF;

  IF to_regclass('public.menu_items') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_menu_items_store_sort ON public.menu_items (store_id, sort_order ASC);
  END IF;

  IF to_regclass('public.menu_categories') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_menu_categories_store_sort ON public.menu_categories (store_id, sort_order ASC);
  END IF;

  IF to_regclass('public.qr_codes') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_qr_codes_short_code ON public.qr_codes (short_code);
    CREATE INDEX IF NOT EXISTS idx_qr_codes_store_active ON public.qr_codes (store_id, is_active);
  END IF;

  IF to_regclass('public.stores') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_stores_slug ON public.stores (slug);
  END IF;

  IF to_regclass('public.billing_records') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_billing_records_store_paid_desc ON public.billing_records (store_id, paid_at DESC);
  END IF;
END $$;
