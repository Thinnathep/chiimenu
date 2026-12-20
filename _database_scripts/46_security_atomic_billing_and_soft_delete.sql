-- =============================================================================
-- Migration 46: Self-Contained Base Schema Ensure, Security Hardening,
--               Atomic SlipOK Billing RPC & Soft-Delete Support
-- Date: 2026-12-13
-- Purpose:
--   0. Safely ensure all canonical base tables exist (`CREATE TABLE IF NOT EXISTS`
--      in strict FK dependency order) so this script succeeds without `42P01`
--      both on existing production databases AND on brand-new/partially-migrated
--      Supabase projects (since `Db.sql` was a non-runnable export dump).
--   1. Enforce strict AND logic in public.is_admin() (public.admins AND profiles.role = 'admin')
--      and block self-escalation on BOTH INSERT and UPDATE of public.profiles.
--   2. Upgrade admin_update_store_plan RPC (16 parameters with backward-compatible defaults)
--      to write slip_trans_ref, slip_url, slip_data, and payment_method atomically inside
--      the same transaction, eliminating SlipOK TOCTOU replay race conditions.
--   3. Lock down direct anonymous PostgREST writes to public.orders and submit_customer_order
--      so all customer orders pass through /api/order/submit price & add-on verification.
--   4. Ensure storage buckets (`store_assets`, `chiimenu-images`) exist and enforce
--      owner-scoped UPDATE/DELETE policies on storage.objects.
--   5. Add non-destructive soft-delete (deleted_at), multi-select (is_multiple), and
--      composite performance indexes across core tables.
--
-- HOW TO RUN IN SUPABASE DASHBOARD:
--   1. Verify you selected the right Supabase Project (matching SUPABASE_URL in .env)
--   2. Open SQL Editor -> New Query -> Paste this entire file -> Click "Run"
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. IDEMPOTENT BASE SCHEMA BOOTSTRAP (Strict FK Dependency Order, Non-Destructive)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid NOT NULL PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text,
  role text NOT NULL DEFAULT 'merchant',
  pin_hash text,
  pin_attempts integer DEFAULT 0,
  pin_locked_until timestamptz,
  phone varchar,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admins (
  id uuid NOT NULL PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.stores (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name varchar NOT NULL,
  slug varchar NOT NULL UNIQUE,
  description text,
  store_type varchar,
  address text,
  default_language varchar DEFAULT 'th',
  promptpay_qr_url text,
  logo_url text,
  cover_url text,
  is_active boolean DEFAULT true,
  plan_status varchar DEFAULT 'trial',
  trial_ends_at timestamptz,
  name_en text,
  name_zh text,
  line_user_id text,
  phone varchar,
  has_used_first_time_promo boolean DEFAULT false,
  description_en text,
  description_zh text,
  address_en text,
  address_zh text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.menu_categories (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name_th varchar NOT NULL,
  name_en varchar,
  name_zh varchar,
  name_nod varchar,
  sort_order integer DEFAULT 0,
  is_active boolean DEFAULT true,
  deleted_at timestamptz DEFAULT NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.menu_items (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.menu_categories(id) ON DELETE SET NULL,
  name_th varchar NOT NULL,
  name_en varchar,
  name_zh varchar,
  name_nod varchar,
  description_th text,
  description_en text,
  description_zh text,
  description_nod text,
  explanation_en text,
  price numeric(10,2) NOT NULL,
  photo_url text,
  is_available boolean DEFAULT true,
  is_spicy boolean DEFAULT false,
  spicy_level smallint DEFAULT 0,
  sort_order integer DEFAULT 0,
  deleted_at timestamptz DEFAULT NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.allergens (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name_th varchar NOT NULL,
  name_en varchar NOT NULL,
  icon varchar,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.menu_item_allergens (
  menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  allergen_id uuid NOT NULL REFERENCES public.allergens(id) ON DELETE CASCADE,
  PRIMARY KEY (menu_item_id, allergen_id)
);

CREATE TABLE IF NOT EXISTS public.customization_groups (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name_th varchar NOT NULL,
  name_en varchar,
  name_zh varchar,
  name_nod varchar,
  is_required boolean DEFAULT false,
  is_multiple boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  deleted_at timestamptz DEFAULT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customization_options (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES public.customization_groups(id) ON DELETE CASCADE,
  name_th varchar NOT NULL,
  name_en varchar,
  name_zh varchar,
  name_nod varchar,
  extra_price numeric(10,2) DEFAULT 0,
  sort_order integer DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  deleted_at timestamptz DEFAULT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.menu_item_customizations (
  menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.customization_groups(id) ON DELETE CASCADE,
  PRIMARY KEY (menu_item_id, group_id)
);

CREATE TABLE IF NOT EXISTS public.qr_codes (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  label varchar,
  short_code varchar NOT NULL UNIQUE,
  qr_image_url text,
  scan_count integer DEFAULT 0,
  is_active boolean DEFAULT true,
  table_identifier text,
  deleted_at timestamptz DEFAULT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.usage_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  qr_code_id uuid REFERENCES public.qr_codes(id) ON DELETE SET NULL,
  event_type varchar NOT NULL,
  metadata jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_access_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action varchar NOT NULL,
  ip_address text,
  user_agent text,
  metadata jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_action_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  admin_id uuid NOT NULL REFERENCES auth.users(id),
  action varchar NOT NULL,
  target_store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  details jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  table_no text NOT NULL,
  items jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  line_notified boolean NOT NULL DEFAULT false,
  cancel_reason text,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.billing_records (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  receipt_number text NOT NULL UNIQUE,
  package_name text NOT NULL,
  package_days integer NOT NULL,
  amount numeric(10,2) NOT NULL,
  payment_method text NOT NULL DEFAULT 'bank_transfer',
  paid_at timestamptz NOT NULL DEFAULT now(),
  plan_start_at timestamptz NOT NULL,
  plan_end_at timestamptz NOT NULL,
  note text,
  created_by uuid REFERENCES auth.users(id),
  company_name text,
  company_address text,
  tax_id text,
  net_amount numeric(10,2),
  vat_amount numeric(10,2),
  original_amount numeric(10,2),
  discount_amount numeric(10,2),
  promotion_code text,
  slip_trans_ref text,
  slip_url text,
  slip_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rate_limits (
  ip text NOT NULL PRIMARY KEY,
  request_count integer NOT NULL DEFAULT 1,
  reset_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id uuid REFERENCES public.stores(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.error_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  store_id uuid REFERENCES public.stores(id) ON DELETE SET NULL,
  error_message text NOT NULL,
  context jsonb
);


-- -----------------------------------------------------------------------------
-- 1. NON-DESTRUCTIVE COLUMN RECONCILIATION & INDEXES FOR EXISTING DATABASES
--    (Prevents 42703: column "store_id" / other column does not exist when any
--     table already existed prior to CREATE TABLE IF NOT EXISTS)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_relkind "char";
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'profiles','admins','stores','menu_categories','menu_items',
    'allergens','menu_item_allergens','customization_groups',
    'customization_options','menu_item_customizations','qr_codes',
    'usage_logs','admin_access_logs','admin_action_logs','orders',
    'billing_records','rate_limits','push_subscriptions','error_logs'
  ] LOOP
    SELECT c.relkind INTO v_relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = v_tbl;

    IF v_relkind IS NOT NULL AND v_relkind NOT IN ('r', 'p') THEN
      RAISE EXCEPTION 'Schema conflict: public.% exists as a VIEW/non-table (relkind=%). Verify you opened the ChiiMenu Supabase project (qfvcevwskxfluscqclpq).', v_tbl, v_relkind;
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'merchant',
  ADD COLUMN IF NOT EXISTS pin_hash TEXT,
  ADD COLUMN IF NOT EXISTS pin_attempts INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pin_locked_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS phone VARCHAR,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.admins
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS name VARCHAR DEFAULT '',
  ADD COLUMN IF NOT EXISTS slug VARCHAR,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS store_type VARCHAR,
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS default_language VARCHAR DEFAULT 'th',
  ADD COLUMN IF NOT EXISTS promptpay_qr_url TEXT,
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS cover_url TEXT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS plan_status VARCHAR DEFAULT 'trial',
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS line_user_id TEXT,
  ADD COLUMN IF NOT EXISTS phone VARCHAR,
  ADD COLUMN IF NOT EXISTS has_used_first_time_promo BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS name_en TEXT,
  ADD COLUMN IF NOT EXISTS name_zh TEXT,
  ADD COLUMN IF NOT EXISTS description_en TEXT,
  ADD COLUMN IF NOT EXISTS description_zh TEXT,
  ADD COLUMN IF NOT EXISTS address_en TEXT,
  ADD COLUMN IF NOT EXISTS address_zh TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.menu_categories
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS name_th VARCHAR DEFAULT '',
  ADD COLUMN IF NOT EXISTS name_en VARCHAR,
  ADD COLUMN IF NOT EXISTS name_zh VARCHAR,
  ADD COLUMN IF NOT EXISTS name_nod VARCHAR,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.menu_items
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.menu_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS name_th VARCHAR DEFAULT '',
  ADD COLUMN IF NOT EXISTS name_en VARCHAR,
  ADD COLUMN IF NOT EXISTS name_zh VARCHAR,
  ADD COLUMN IF NOT EXISTS name_nod VARCHAR,
  ADD COLUMN IF NOT EXISTS description_th TEXT,
  ADD COLUMN IF NOT EXISTS description_en TEXT,
  ADD COLUMN IF NOT EXISTS description_zh TEXT,
  ADD COLUMN IF NOT EXISTS description_nod TEXT,
  ADD COLUMN IF NOT EXISTS explanation_en TEXT,
  ADD COLUMN IF NOT EXISTS price NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS photo_url TEXT,
  ADD COLUMN IF NOT EXISTS is_available BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_spicy BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS spicy_level SMALLINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.allergens
  ADD COLUMN IF NOT EXISTS name_th VARCHAR DEFAULT '',
  ADD COLUMN IF NOT EXISTS name_en VARCHAR DEFAULT '',
  ADD COLUMN IF NOT EXISTS icon VARCHAR,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.menu_item_allergens
  ADD COLUMN IF NOT EXISTS menu_item_id UUID REFERENCES public.menu_items(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS allergen_id UUID REFERENCES public.allergens(id) ON DELETE CASCADE;

ALTER TABLE public.customization_groups
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS name_th VARCHAR DEFAULT '',
  ADD COLUMN IF NOT EXISTS name_en VARCHAR,
  ADD COLUMN IF NOT EXISTS name_zh VARCHAR,
  ADD COLUMN IF NOT EXISTS name_nod VARCHAR,
  ADD COLUMN IF NOT EXISTS is_required BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_multiple BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.customization_options
  ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES public.customization_groups(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS name_th VARCHAR DEFAULT '',
  ADD COLUMN IF NOT EXISTS name_en VARCHAR,
  ADD COLUMN IF NOT EXISTS name_zh VARCHAR,
  ADD COLUMN IF NOT EXISTS name_nod VARCHAR,
  ADD COLUMN IF NOT EXISTS extra_price NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.menu_item_customizations
  ADD COLUMN IF NOT EXISTS menu_item_id UUID REFERENCES public.menu_items(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES public.customization_groups(id) ON DELETE CASCADE;

ALTER TABLE public.qr_codes
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS label VARCHAR,
  ADD COLUMN IF NOT EXISTS short_code VARCHAR,
  ADD COLUMN IF NOT EXISTS qr_image_url TEXT,
  ADD COLUMN IF NOT EXISTS scan_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS table_identifier TEXT,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.usage_logs
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS qr_code_id UUID REFERENCES public.qr_codes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS event_type VARCHAR DEFAULT 'scan',
  ADD COLUMN IF NOT EXISTS metadata JSONB,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.admin_access_logs
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS action VARCHAR DEFAULT '',
  ADD COLUMN IF NOT EXISTS ip_address TEXT,
  ADD COLUMN IF NOT EXISTS user_agent TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.admin_action_logs
  ADD COLUMN IF NOT EXISTS admin_id UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS action VARCHAR DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS details JSONB,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS table_no TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS items JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS line_notified BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.billing_records
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS receipt_number TEXT,
  ADD COLUMN IF NOT EXISTS package_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS package_days INTEGER DEFAULT 30,
  ADD COLUMN IF NOT EXISTS amount NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'bank_transfer',
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS plan_start_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS plan_end_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS note TEXT,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS company_name TEXT,
  ADD COLUMN IF NOT EXISTS company_address TEXT,
  ADD COLUMN IF NOT EXISTS tax_id TEXT,
  ADD COLUMN IF NOT EXISTS net_amount NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS vat_amount NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS original_amount NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS promotion_code TEXT,
  ADD COLUMN IF NOT EXISTS slip_trans_ref TEXT,
  ADD COLUMN IF NOT EXISTS slip_url TEXT,
  ADD COLUMN IF NOT EXISTS slip_data JSONB,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.rate_limits
  ADD COLUMN IF NOT EXISTS ip TEXT,
  ADD COLUMN IF NOT EXISTS request_count INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS reset_at BIGINT DEFAULT 0;

ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS endpoint TEXT,
  ADD COLUMN IF NOT EXISTS p256dh TEXT,
  ADD COLUMN IF NOT EXISTS auth TEXT,
  ADD COLUMN IF NOT EXISTS user_agent TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.error_logs
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS error_message TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS context JSONB,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_records_slip_trans_ref
  ON public.billing_records (slip_trans_ref)
  WHERE slip_trans_ref IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_billing_records_store_paid_desc
  ON public.billing_records (store_id, paid_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_store_created_desc
  ON public.orders (store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_store_status
  ON public.orders (store_id, status);

CREATE INDEX IF NOT EXISTS idx_menu_items_store_sort
  ON public.menu_items (store_id, sort_order ASC);

CREATE INDEX IF NOT EXISTS idx_menu_categories_store_sort
  ON public.menu_categories (store_id, sort_order ASC);

CREATE INDEX IF NOT EXISTS idx_qr_codes_short_code
  ON public.qr_codes (short_code);

CREATE INDEX IF NOT EXISTS idx_qr_codes_store_active
  ON public.qr_codes (store_id, is_active);

CREATE INDEX IF NOT EXISTS idx_stores_slug
  ON public.stores (slug);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_store_id
  ON public.push_subscriptions (store_id);


-- -----------------------------------------------------------------------------
-- 2. STRICT DB-LEVEL ADMIN CHECK (AND LOGIC), AUTH TRIGGERS & RECEIPT GENERATOR
-- -----------------------------------------------------------------------------
-- Resolve ERROR 42725 ("function public.is_admin() is not unique"):
-- Pre-existing databases may already have zero-arg public.is_admin(). Creating
-- a 1-arg overload WITH a DEFAULT (is_admin(uuid DEFAULT auth.uid())) makes
-- zero-arg calls ambiguous. Drop any >0-arg overloads first, then define TWO
-- non-overlapping signatures (0-arg is_admin() + required 1-arg is_admin(uuid)
-- WITHOUT DEFAULT) so both is_admin() and is_admin(uuid) resolve unambiguously.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT oid::regprocedure AS func_signature
    FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace
      AND (
        (proname = 'is_admin' AND (pronargs > 0 OR prorettype <> 'boolean'::regtype))
        OR (proname = 'generate_receipt_number' AND (pronargs > 0 OR prorettype <> 'text'::regtype))
        OR (proname = 'submit_customer_order')
      )
  ) LOOP
    EXECUTE 'DROP FUNCTION IF EXISTS ' || r.func_signature || ' CASCADE;';
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT (
    EXISTS (SELECT 1 FROM public.admins WHERE id = auth.uid())
    AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT (
    EXISTS (SELECT 1 FROM public.admins WHERE id = COALESCE(p_user_id, auth.uid()))
    AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = COALESCE(p_user_id, auth.uid()) AND role = 'admin')
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated, anon, service_role;

CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS trigger AS $$
BEGIN
  -- Allow PostgreSQL superusers, supabase_admin, or backend service_role
  IF (current_user IN ('postgres', 'supabase_admin', 'service_role'))
     OR (coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Regular sign-ups can only insert role = 'merchant' (or NULL defaulted to 'merchant')
    IF NEW.role IS NOT NULL AND NEW.role <> 'merchant' AND NOT public.is_admin() THEN
      NEW.role := 'merchant';
    END IF;
    RETURN NEW;
  END IF;

  -- On UPDATE: if role is unchanged, allow benign profile updates
  IF NEW.role IS NOT DISTINCT FROM OLD.role THEN
    RETURN NEW;
  END IF;

  IF public.is_admin() THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'ไม่อนุญาตให้แก้ไขสิทธิ์ role ด้วยตนเอง';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS tr_prevent_role_escalation ON public.profiles;
CREATE TRIGGER tr_prevent_role_escalation
  BEFORE INSERT OR UPDATE OF role ON public.profiles
  FOR EACH ROW EXECUTE PROCEDURE public.prevent_role_escalation();

-- Ensure auth.users -> public.profiles auto-creation trigger exists
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone, role)
  VALUES (
    new.id,
    COALESCE(new.email, ''),
    COALESCE(new.raw_user_meta_data->>'full_name', ''),
    new.raw_user_meta_data->>'phone',
    'merchant'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- Ensure phone-registered accounts (@phone.chiimenu.com) auto-confirm trigger exists
CREATE OR REPLACE FUNCTION public.auto_confirm_phone_users()
RETURNS trigger AS $$
BEGIN
  IF lower(COALESCE(new.email, '')) LIKE '%@phone.chiimenu.com' THEN
    new.email_confirmed_at := COALESCE(new.email_confirmed_at, now());
  END IF;
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_phone_auto_confirm ON auth.users;
CREATE TRIGGER on_auth_user_phone_auto_confirm
  BEFORE INSERT OR UPDATE ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.auto_confirm_phone_users();

-- Ensure sequential receipt generator CR-YYYYMMDD-XXXX exists
CREATE OR REPLACE FUNCTION public.generate_receipt_number()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today TEXT := TO_CHAR(NOW() AT TIME ZONE 'Asia/Bangkok', 'YYYYMMDD');
  v_prefix TEXT := 'CR-' || v_today || '-';
  v_seq INTEGER;
BEGIN
  SELECT COALESCE(MAX(CAST(SPLIT_PART(receipt_number, '-', 3) AS INTEGER)), 0) + 1
  INTO v_seq
  FROM public.billing_records
  WHERE receipt_number LIKE v_prefix || '%';

  RETURN v_prefix || LPAD(v_seq::TEXT, 4, '0');
END;
$$;

-- Ensure service-role order submission RPC exists AND lock direct anon execution
CREATE OR REPLACE FUNCTION public.submit_customer_order(
  p_store_id UUID,
  p_table_no TEXT,
  p_items    JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_store RECORD;
  v_order_id UUID;
  v_result JSONB;
BEGIN
  SELECT id, name, is_active
  INTO v_store
  FROM public.stores
  WHERE id = p_store_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Store not found';
  END IF;

  IF v_store.is_active IS FALSE THEN
    RAISE EXCEPTION 'This store is temporarily closed';
  END IF;

  INSERT INTO public.orders (
    store_id,
    table_no,
    items,
    status,
    line_notified
  )
  VALUES (
    p_store_id,
    p_table_no,
    p_items,
    'pending',
    false
  )
  RETURNING id INTO v_order_id;

  SELECT row_to_json(o) INTO v_result
  FROM public.orders o
  WHERE o.id = v_order_id;

  RETURN v_result;
END;
$$;


-- -----------------------------------------------------------------------------
-- 3. COMPLETE RLS ENABLEMENT, MERCHANT/ADMIN POLICIES & ANON ORDER LOCKDOWN
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.allergens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_allergens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customization_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customization_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_customizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_access_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_action_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.error_logs ENABLE ROW LEVEL SECURITY;

-- Table-level privileges so RLS policies evaluate cleanly without 42501
GRANT SELECT ON public.admins, public.stores, public.qr_codes, public.menu_categories,
  public.menu_items, public.allergens, public.menu_item_allergens,
  public.customization_groups, public.customization_options, public.menu_item_customizations
TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE ON public.profiles, public.stores TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.menu_categories, public.menu_items,
  public.menu_item_allergens, public.customization_groups, public.customization_options,
  public.menu_item_customizations, public.qr_codes, public.push_subscriptions
TO authenticated;
GRANT SELECT, UPDATE ON public.orders TO authenticated;
GRANT SELECT ON public.billing_records, public.admin_action_logs, public.error_logs TO authenticated;
GRANT SELECT, INSERT ON public.usage_logs TO anon, authenticated;

-- Ensure storage schema grants exist so RLS on storage.objects evaluates cleanly
GRANT SELECT ON storage.buckets TO anon, authenticated, service_role;
GRANT SELECT ON storage.objects TO anon, authenticated, service_role;
GRANT INSERT, UPDATE, DELETE ON storage.objects TO authenticated, service_role;

-- Lock direct anonymous PostgREST writes to orders (must go through /api/order/submit)
DROP POLICY IF EXISTS "Allow public insert orders" ON public.orders;
DROP POLICY IF EXISTS "Public can insert orders" ON public.orders;
REVOKE INSERT ON public.orders FROM anon;
REVOKE EXECUTE ON FUNCTION public.submit_customer_order(UUID, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_customer_order(UUID, TEXT, JSONB) TO service_role;

-- profiles RLS
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
ON public.profiles FOR SELECT TO authenticated
USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile"
ON public.profiles FOR INSERT TO authenticated
WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
ON public.profiles FOR UPDATE TO authenticated
USING (id = auth.uid() OR public.is_admin())
WITH CHECK (id = auth.uid() OR public.is_admin());

-- admins RLS
DROP POLICY IF EXISTS "Admins can view admins" ON public.admins;
DROP POLICY IF EXISTS "Users can check own admin status" ON public.admins;
CREATE POLICY "Users can check own admin status"
ON public.admins FOR SELECT TO authenticated
USING (id = auth.uid() OR public.is_admin());

-- stores RLS
DROP POLICY IF EXISTS "Public can view active stores" ON public.stores;
CREATE POLICY "Public can view active stores"
ON public.stores FOR SELECT TO anon, authenticated
USING (is_active = true);

DROP POLICY IF EXISTS "Merchants and Admins can view own store" ON public.stores;
CREATE POLICY "Merchants and Admins can view own store"
ON public.stores FOR SELECT TO authenticated
USING (owner_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Merchants can insert own store" ON public.stores;
CREATE POLICY "Merchants can insert own store"
ON public.stores FOR INSERT TO authenticated
WITH CHECK (owner_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Merchants and Admins can update store" ON public.stores;
CREATE POLICY "Merchants and Admins can update store"
ON public.stores FOR UPDATE TO authenticated
USING (owner_id = auth.uid() OR public.is_admin())
WITH CHECK (owner_id = auth.uid() OR public.is_admin());

-- orders RLS
DROP POLICY IF EXISTS "Merchants and Admins can view orders" ON public.orders;
CREATE POLICY "Merchants and Admins can view orders"
ON public.orders FOR SELECT TO authenticated
USING (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
);

DROP POLICY IF EXISTS "Merchants and Admins can update orders" ON public.orders;
CREATE POLICY "Merchants and Admins can update orders"
ON public.orders FOR UPDATE TO authenticated
USING (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
)
WITH CHECK (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
);

-- qr_codes RLS
DROP POLICY IF EXISTS "Public can view active qr codes" ON public.qr_codes;
DROP POLICY IF EXISTS "Public can view active qr_codes" ON public.qr_codes;
CREATE POLICY "Public can view active qr_codes"
ON public.qr_codes FOR SELECT TO anon, authenticated
USING (
  is_active = true
  AND deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = qr_codes.store_id AND s.is_active = true)
);

DROP POLICY IF EXISTS "Merchants and Admins can manage qr codes" ON public.qr_codes;
CREATE POLICY "Merchants and Admins can manage qr codes"
ON public.qr_codes FOR ALL TO authenticated
USING (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
)
WITH CHECK (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
);

-- menu_categories RLS
DROP POLICY IF EXISTS "Public can view active categories" ON public.menu_categories;
CREATE POLICY "Public can view active categories"
ON public.menu_categories FOR SELECT TO anon, authenticated
USING (
  is_active = true
  AND deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = menu_categories.store_id AND s.is_active = true)
);

DROP POLICY IF EXISTS "Merchants and Admins can manage categories" ON public.menu_categories;
CREATE POLICY "Merchants and Admins can manage categories"
ON public.menu_categories FOR ALL TO authenticated
USING (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
)
WITH CHECK (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
);

-- menu_items RLS
DROP POLICY IF EXISTS "Public can view available menu items" ON public.menu_items;
CREATE POLICY "Public can view available menu items"
ON public.menu_items FOR SELECT TO anon, authenticated
USING (
  is_available = true
  AND deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = menu_items.store_id AND s.is_active = true)
);

DROP POLICY IF EXISTS "Merchants and Admins can manage menu items" ON public.menu_items;
CREATE POLICY "Merchants and Admins can manage menu items"
ON public.menu_items FOR ALL TO authenticated
USING (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
)
WITH CHECK (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
);

-- allergens & menu_item_allergens RLS
DROP POLICY IF EXISTS "Public can view allergens" ON public.allergens;
CREATE POLICY "Public can view allergens"
ON public.allergens FOR SELECT TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "Public can view menu allergens" ON public.menu_item_allergens;
DROP POLICY IF EXISTS "Public can view active item allergens" ON public.menu_item_allergens;
CREATE POLICY "Public can view active item allergens"
ON public.menu_item_allergens FOR SELECT TO anon, authenticated
USING (
  menu_item_id IN (
    SELECT id FROM public.menu_items
    WHERE is_available = true AND deleted_at IS NULL
  )
);

DROP POLICY IF EXISTS "Merchants and Admins can manage item allergens" ON public.menu_item_allergens;
CREATE POLICY "Merchants and Admins can manage item allergens"
ON public.menu_item_allergens FOR ALL TO authenticated
USING (
  menu_item_id IN (
    SELECT id FROM public.menu_items
    WHERE store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  )
  OR public.is_admin()
)
WITH CHECK (
  menu_item_id IN (
    SELECT id FROM public.menu_items
    WHERE store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  )
  OR public.is_admin()
);

-- customization_groups, customization_options & menu_item_customizations RLS
DROP POLICY IF EXISTS "Public can view custom groups" ON public.customization_groups;
CREATE POLICY "Public can view custom groups"
ON public.customization_groups FOR SELECT TO anon, authenticated
USING (deleted_at IS NULL AND is_active = true);

DROP POLICY IF EXISTS "Merchants and Admins can manage custom groups" ON public.customization_groups;
CREATE POLICY "Merchants and Admins can manage custom groups"
ON public.customization_groups FOR ALL TO authenticated
USING (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
)
WITH CHECK (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
);

DROP POLICY IF EXISTS "Public can view custom options" ON public.customization_options;
CREATE POLICY "Public can view custom options"
ON public.customization_options FOR SELECT TO anon, authenticated
USING (deleted_at IS NULL AND is_active = true);

DROP POLICY IF EXISTS "Merchants and Admins can manage custom options" ON public.customization_options;
CREATE POLICY "Merchants and Admins can manage custom options"
ON public.customization_options FOR ALL TO authenticated
USING (
  group_id IN (
    SELECT id FROM public.customization_groups
    WHERE store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  )
  OR public.is_admin()
)
WITH CHECK (
  group_id IN (
    SELECT id FROM public.customization_groups
    WHERE store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  )
  OR public.is_admin()
);

DROP POLICY IF EXISTS "Public can view active item customizations" ON public.menu_item_customizations;
CREATE POLICY "Public can view active item customizations"
ON public.menu_item_customizations FOR SELECT TO anon, authenticated
USING (
  menu_item_id IN (
    SELECT id FROM public.menu_items
    WHERE is_available = true AND deleted_at IS NULL
  )
);

DROP POLICY IF EXISTS "Merchants and Admins can manage item customizations" ON public.menu_item_customizations;
CREATE POLICY "Merchants and Admins can manage item customizations"
ON public.menu_item_customizations FOR ALL TO authenticated
USING (
  menu_item_id IN (
    SELECT id FROM public.menu_items
    WHERE store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  )
  OR public.is_admin()
)
WITH CHECK (
  menu_item_id IN (
    SELECT id FROM public.menu_items
    WHERE store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  )
  OR public.is_admin()
);

-- billing_records, push_subscriptions, usage_logs & admin logs RLS
DROP POLICY IF EXISTS "Merchants and Admins can view billing records" ON public.billing_records;
CREATE POLICY "Merchants and Admins can view billing records"
ON public.billing_records FOR SELECT TO authenticated
USING (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
);

DROP POLICY IF EXISTS "store_owner_manage_push_subs" ON public.push_subscriptions;
CREATE POLICY "store_owner_manage_push_subs"
ON public.push_subscriptions FOR ALL TO authenticated
USING (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
)
WITH CHECK (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
);

DROP POLICY IF EXISTS "Public can insert usage logs" ON public.usage_logs;
CREATE POLICY "Public can insert usage logs"
ON public.usage_logs FOR INSERT TO anon, authenticated
WITH CHECK (
  EXISTS (SELECT 1 FROM public.stores s WHERE s.id = usage_logs.store_id AND s.is_active = true)
);

DROP POLICY IF EXISTS "Merchants and Admins can view usage logs" ON public.usage_logs;
CREATE POLICY "Merchants and Admins can view usage logs"
ON public.usage_logs FOR SELECT TO authenticated
USING (
  store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid())
  OR public.is_admin()
);

DROP POLICY IF EXISTS "Admins can view and manage action logs" ON public.admin_action_logs;
CREATE POLICY "Admins can view and manage action logs"
ON public.admin_action_logs FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can view error_logs" ON public.error_logs;
CREATE POLICY "Admins can view error_logs"
ON public.error_logs FOR SELECT TO authenticated
USING (public.is_admin());

-- Ensure Realtime publication includes public.orders safely
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
    END IF;
  END IF;
END $$;


-- -----------------------------------------------------------------------------
-- 4. STORAGE BUCKETS & OWNER-SCOPED STORAGE RLS (`store_assets` & `chiimenu-images`)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'store_assets',
  'store_assets',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chiimenu-images',
  'chiimenu-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read store_assets" ON storage.objects;
CREATE POLICY "Public read store_assets"
ON storage.objects FOR SELECT
USING (bucket_id = 'store_assets');

DROP POLICY IF EXISTS "Authenticated users upload store_assets" ON storage.objects;
CREATE POLICY "Authenticated users upload store_assets"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'store_assets');

DROP POLICY IF EXISTS "Public can view chiimenu-images" ON storage.objects;
CREATE POLICY "Public can view chiimenu-images"
ON storage.objects FOR SELECT
USING (bucket_id = 'chiimenu-images');

DROP POLICY IF EXISTS "Authenticated users can upload chiimenu-images" ON storage.objects;
CREATE POLICY "Authenticated users can upload chiimenu-images"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'chiimenu-images');

DROP POLICY IF EXISTS "Authenticated users update store_assets" ON storage.objects;
DROP POLICY IF EXISTS "Merchants can update their own files" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users delete store_assets" ON storage.objects;
DROP POLICY IF EXISTS "Merchants can delete their own files" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update chiimenu-images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users update chiimenu-images" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete chiimenu-images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users delete chiimenu-images" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own images" ON storage.objects;

DO $$
DECLARE
  v_has_owner_id BOOLEAN;
  v_owner_expr TEXT;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'storage' AND table_name = 'objects' AND column_name = 'owner_id'
  ) INTO v_has_owner_id;

  IF v_has_owner_id THEN
    v_owner_expr := 'owner_id = auth.uid()::text';
  ELSE
    v_owner_expr := 'owner = auth.uid()';
  END IF;

  EXECUTE format(
    'CREATE POLICY "Authenticated users update store_assets" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = ''store_assets'' AND (%s OR public.is_admin()))',
    v_owner_expr
  );
  EXECUTE format(
    'CREATE POLICY "Authenticated users delete store_assets" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = ''store_assets'' AND (%s OR public.is_admin()))',
    v_owner_expr
  );
  EXECUTE format(
    'CREATE POLICY "Authenticated users update chiimenu-images" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = ''chiimenu-images'' AND (%s OR public.is_admin()))',
    v_owner_expr
  );
  EXECUTE format(
    'CREATE POLICY "Authenticated users delete chiimenu-images" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = ''chiimenu-images'' AND (%s OR public.is_admin()))',
    v_owner_expr
  );
END $$;


-- -----------------------------------------------------------------------------
-- 5. ATOMIC 16-PARAMETER admin_update_store_plan RPC (BACKWARD COMPATIBLE)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT oid::regprocedure AS func_signature
    FROM pg_proc
    WHERE proname = 'admin_update_store_plan'
      AND pronamespace = 'public'::regnamespace
  ) LOOP
    EXECUTE 'DROP FUNCTION IF EXISTS ' || r.func_signature || ' CASCADE;';
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.admin_update_store_plan(
  p_store_id        UUID,
  p_plan_status     TEXT,
  p_trial_ends_at   TIMESTAMPTZ,
  p_action          TEXT,
  p_details         JSONB,
  p_amount          NUMERIC DEFAULT NULL,
  p_package_name    TEXT DEFAULT NULL,
  p_package_days    INTEGER DEFAULT NULL,
  p_note            TEXT DEFAULT NULL,
  p_original_amount NUMERIC DEFAULT NULL,
  p_discount_amount NUMERIC DEFAULT NULL,
  p_promotion_code  TEXT DEFAULT NULL,
  p_slip_trans_ref  TEXT DEFAULT NULL,
  p_slip_url        TEXT DEFAULT NULL,
  p_slip_data       JSONB DEFAULT NULL,
  p_payment_method  TEXT DEFAULT 'bank_transfer'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin_id UUID;
    v_receipt_no TEXT;
    v_has_used_promo BOOLEAN;
    v_expected_amount NUMERIC;
    v_standard_amount NUMERIC;
    v_first_time_amount NUMERIC;
BEGIN
    -- 1. Authorize admin or backend service_role
    IF NOT (
      public.is_admin()
      OR current_user IN ('postgres', 'supabase_admin', 'service_role')
      OR coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role'
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only admins can update store plans';
    END IF;

    -- 2. Lock store row FOR UPDATE to serialize concurrent renewals on the same store
    SELECT COALESCE(has_used_first_time_promo, false) INTO v_has_used_promo
    FROM public.stores
    WHERE id = p_store_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Store not found';
    END IF;

    -- 3. Validate deduct_custom note requirement
    IF p_action = 'deduct_custom' AND (p_note IS NULL OR trim(p_note) = '') THEN
        RAISE EXCEPTION 'Validation Error: note is required for deduct_custom action';
    END IF;

    -- 4. Authoritative package & promotion validation
    IF p_package_name IS NOT NULL AND p_package_days IS NOT NULL THEN
        IF p_package_days = 14 THEN
            v_standard_amount := 149;
            v_first_time_amount := 75;
        ELSIF p_package_days = 30 THEN
            v_standard_amount := 259;
            v_first_time_amount := 129;
        ELSIF p_package_days = 365 THEN
            v_standard_amount := 2590;
            v_first_time_amount := 1295;
        ELSE
            v_standard_amount := p_amount;
            v_first_time_amount := p_amount;
        END IF;

        IF p_promotion_code = 'FIRST_TIME_50' THEN
            IF v_has_used_promo = true THEN
                RAISE EXCEPTION 'Promotion FIRST_TIME_50 already consumed for this store.';
            END IF;
            v_expected_amount := v_first_time_amount;
            IF p_amount IS NOT NULL AND p_amount != v_expected_amount THEN
                RAISE EXCEPTION 'Amount mismatch. Expected %, but received %', v_expected_amount, p_amount;
            END IF;
        ELSIF p_promotion_code IS NOT NULL AND p_promotion_code != '' THEN
            RAISE EXCEPTION 'Invalid promotion code: %', p_promotion_code;
        ELSE
            v_expected_amount := v_standard_amount;
            IF p_amount IS NOT NULL AND p_amount != v_expected_amount AND p_package_days IN (14, 30, 365) THEN
                RAISE EXCEPTION 'Amount mismatch for standard price. Expected %, but received %', v_expected_amount, p_amount;
            END IF;
        END IF;
    END IF;

    -- 5. Update store plan atomically
    UPDATE public.stores
    SET
        plan_status = p_plan_status,
        trial_ends_at = p_trial_ends_at,
        updated_at = now(),
        has_used_first_time_promo = CASE
            WHEN p_promotion_code = 'FIRST_TIME_50' THEN true
            ELSE COALESCE(has_used_first_time_promo, false)
        END
    WHERE id = p_store_id;

    -- Resolve actor ID for audit trail
    v_admin_id := auth.uid();
    IF v_admin_id IS NULL THEN
        SELECT id INTO v_admin_id FROM public.admins WHERE id IN (SELECT id FROM auth.users) LIMIT 1;
        IF v_admin_id IS NULL THEN
            SELECT id INTO v_admin_id FROM public.profiles WHERE role = 'admin' AND id IN (SELECT id FROM auth.users) LIMIT 1;
        END IF;
    END IF;

    -- 6. Insert billing record atomically WITH slip_trans_ref (enforces idx_billing_records_slip_trans_ref inside TX)
    IF p_amount IS NOT NULL AND p_package_name IS NOT NULL AND p_package_days IS NOT NULL THEN
        v_receipt_no := public.generate_receipt_number();

        INSERT INTO public.billing_records (
            store_id, receipt_number, package_name, package_days, amount,
            payment_method, paid_at, plan_start_at, plan_end_at, note, created_by,
            original_amount, discount_amount, promotion_code,
            slip_trans_ref, slip_url, slip_data
        ) VALUES (
            p_store_id, v_receipt_no, p_package_name, p_package_days, p_amount,
            COALESCE(NULLIF(trim(p_payment_method), ''), 'bank_transfer'),
            now(), now(), p_trial_ends_at, p_note, v_admin_id,
            p_original_amount, p_discount_amount, p_promotion_code,
            NULLIF(trim(p_slip_trans_ref), ''), p_slip_url, p_slip_data
        );
    END IF;

    -- 7. Write admin action audit log
    IF v_admin_id IS NOT NULL THEN
        INSERT INTO public.admin_action_logs (
            admin_id, action, target_store_id, details
        ) VALUES (
            v_admin_id,
            p_action,
            p_store_id,
            COALESCE(p_details, '{}'::jsonb) || jsonb_build_object(
                'package_name', p_package_name,
                'package_days', p_package_days,
                'amount', p_amount,
                'promotion_code', p_promotion_code,
                'slip_trans_ref', p_slip_trans_ref
            )
        );
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_update_store_plan(uuid, text, timestamptz, text, jsonb, numeric, text, integer, text, numeric, numeric, text, text, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_store_plan(uuid, text, timestamptz, text, jsonb, numeric, text, integer, text, numeric, numeric, text, text, text, jsonb, text) TO authenticated, service_role;

COMMIT;

-- =============================================================================
-- ROLLBACK INSTRUCTIONS (Non-Destructive Reversal if ever needed)
-- =============================================================================
-- BEGIN;
-- -- 1. Restore OR-based public.is_admin() if needed (0-arg + non-defaulted 1-arg):
-- -- CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
-- --   SELECT (EXISTS (SELECT 1 FROM public.admins WHERE id = auth.uid()) OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));
-- -- $$;
-- -- CREATE OR REPLACE FUNCTION public.is_admin(p_user_id uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
-- --   SELECT (EXISTS (SELECT 1 FROM public.admins WHERE id = COALESCE(p_user_id, auth.uid())) OR EXISTS (SELECT 1 FROM public.profiles WHERE id = COALESCE(p_user_id, auth.uid()) AND role = 'admin'));
-- -- $$;
-- -- 2. Re-grant direct anon order RPC if reverting:
-- -- GRANT INSERT ON public.orders TO anon;
-- -- GRANT EXECUTE ON FUNCTION public.submit_customer_order(UUID, TEXT, JSONB) TO anon, authenticated;
-- COMMIT;
