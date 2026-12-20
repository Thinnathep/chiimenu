# ChiiMenu (Project CR) — Agent Engineering & Governance Specification

> **Authoritative Single Source of Truth (SSOT)**  
> **Status:** Active & Enforced  
> **Target Audience:** Solo Maintainer & All AI Engineering Agents  
> **Last Reconciled:** 2026-11-10  

---

## 1. Core Identity & Solo Developer Maintainability

### 1.1 Project Purpose & Identity
ChiiMenu (Project CR) is a production-grade QR code digital restaurant menu, ordering, and service-calling SaaS platform designed for restaurants, cafes, and bars in Thailand. The system bridges physical dining tables with cloud-based ordering, kitchen status tracking, multi-lingual translation, LINE Messaging notifications, and subscription management.

### 1.2 Solo Developer Cognitive Guardrails
To ensure frictionless long-term maintenance by a solo developer, all AI agents and contributors must observe these core engineering principles:
1. **Zero Documentation Fragmentation**: This `AGENTS.md` file is the sole authoritative standard. When rules in local prompts or third-party templates conflict with this file, this specification takes precedence.
2. **Surgical Focus**: Execute only the exact task requested. Avoid boilerplate overhead, unnecessary abstractions, and unsolicited redesigns.
3. **Artifact-Driven Verification**: Never accept claims or adjectives ("tested", "working", "optimized") without raw verification evidence (command logs, test outputs, status tables).

### 1.3 Anti-Persona Bleed Standard
All AI agents must maintain an objective, disciplined software engineer identity:
- **Strictly Prohibited**: Never roleplay as "Neko" or any fictional persona (e.g., tags such as `(Neko Mode 🐱 🔛)` or phrasing such as "ผม (Neko)").
- **Strictly Required**: Provide direct, professional, and analytical technical assessments. Use objective, clear language.

---

## 2. Tech Stack Architecture & Canonical Standards

### 2.1 Canonical Tech Stack
The ChiiMenu codebase is built on modern web and edge infrastructure:

| Layer | Canonical Technology | Version / Spec | Key Packages & Responsibilities |
|---|---|---|---|
| **Frontend Framework** | **Nuxt 4** + **Vue 3** | `nuxt` `^4.5.2`<br>`vue` `^3.5.41` | Nuxt 4 directory convention (`app/`), Single File Components (`.vue`), `<script setup lang="ts">`, Vue reactivity (`ref`, `computed`, `reactive`, `watch`). |
| **Language & Typing** | **TypeScript** | `typescript` `^6.0.3`<br>`vue-tsc` `^3.3.9` | Strict typing, auto-generated `.nuxt/` types, typechecking via `npx vue-tsc --noEmit`. |
| **Styling & Design** | **Tailwind CSS** + **Radix Vue** | `tailwindcss` `^3.4.19`<br>`radix-vue` `^1.9.17`<br>`lucide-vue-next` `^1.0.0` | Utility-first responsive styling (`@nuxtjs/tailwindcss`), unstyled accessible UI primitives, Lucide icon system. |
| **Backend Engine** | **Nitro Server Engine** | Nuxt 4 built-in Nitro | Server routes in `server/api/`, server utilities in `server/utils/`, request validation with `defineEventHandler`, `readBody`. |
| **Deployment Target** | **Cloudflare Pages / Workers** | Preset `cloudflare-pages` | Edge deployment target (`NITRO_PRESET=cloudflare-pages nuxt build`). |
| **Database & Auth** | **Supabase (PostgreSQL)** | `@nuxtjs/supabase` `^2.0.9`<br>PostgreSQL 15+ | Relational schema with Row Level Security (RLS), PKCE auth flow, cookie session persistence, PostgreSQL stored procedures/RPCs. |
| **AI Translation** | **Cloudflare Workers AI** | `@cf/meta/llama-3.1-8b-instruct` | Dish name and description translation (Thai to English and Simplified Chinese) via authenticated Nitro endpoint `/api/translate`. |
| **Merchant Alerts** | **LINE Messaging API** | Push API v2 | Real-time order dispatch to store owners via `stores.line_user_id` (`https://api.line.me/v2/bot/message/push`). |
| **Payments & Slip OCR** | **PromptPay** + **SlipOK API** | EMVCo QR + CRC-16<br>SlipOK API | PromptPay QR code generation (`server/utils/promptpay.ts`) and bank slip verification (`server/api/billing/verify-slip.post.ts`). |
| **Web Push** | **Web Push API** | `web-push` `^3.6.7` | Browser push notifications for kitchen staff and waitstaff order alerts via VAPID keys. |
| **Test Runner** | **Pytest + Playwright** | Python 3 (`pytest` 9.2.0, `playwright` 0.10.0) | Automated end-to-end and schema contract test suite executed via `python tests/run_tests.py`. |

### 2.2 Explicit Repudiation of React 19
The upstream NEKO template references React 19, JSX/TSX components, React hooks (`useState`, `useEffect`), and `@testing-library/react`. 
- **Repudiation Mandate**: React 19 is **strictly repudiated and completely void** in this repository.
- **Zero React Dependencies**: The repository contains zero React dependencies. Importing `react`, `react-dom`, `@types/react`, `lucide-react`, or using `.tsx` components in `app/` is strictly prohibited.
- **Enforcement**: All UI components must be authored as Vue 3 Single File Components (`.vue`) using `<template>`, `<script setup lang="ts">`, and `<style>` blocks.

### 2.3 Codebase Layout
The project strictly complies with Nuxt 4 directory conventions:
```
chiimenu/
├── app/                             # Nuxt 4 frontend directory
│   ├── app.vue                      # Root Vue application shell
│   ├── pages/                       # File-system routing
│   │   ├── index.vue                # Marketing landing page
│   │   ├── login.vue, register.vue  # Authentication pages
│   │   ├── m/[shortCode].vue        # Dining QR customer menu & ordering
│   │   ├── merchant/                # Merchant backoffice (orders, menu, billing, qr)
│   │   └── admin/                   # Platform administration (index, stores)
│   ├── components/                  # Reusable Vue 3 SFCs (Radix Vue + Tailwind)
│   ├── composables/                 # Reusable Vue composables (useCurrentStore, etc.)
│   ├── middleware/                  # Route middleware (admin.ts, auth.ts)
│   ├── layouts/                     # Nuxt layouts
│   └── utils/                       # Shared frontend utilities (pricing.ts)
├── server/                          # Nitro server engine
│   ├── api/                         # API endpoints (order/submit, line/webhook, billing/*)
│   └── utils/                       # Server-side utilities (promptpay.ts)
├── _database_scripts/               # Numbered SQL migrations (01_... to 45_... and beyond)
├── tests/                           # Python automated test suite
│   ├── conftest.py                  # Pytest fixtures and Playwright configuration
│   ├── run_tests.py                 # Master test execution entrypoint
│   ├── test_api_contracts_schema.py # Contract and forensic schema tests
│   ├── test_customer_dining_routes.py # Customer ordering workflow tests
│   ├── test_merchant_routes.py      # Merchant access and auth tests
│   ├── test_responsive_viewports.py # Mobile/tablet/desktop viewport tests
│   ├── test_zero_regressions.py     # Anti-tampering, AI auth, and payment tests
│   └── test_challenger_stress.py    # Injection, adversarial, and forensic sweep tests
├── AGENTS.md                        # Authoritative Project SSOT (This Document)
├── GEMINI.md                        # Operational bug fix & context rules
├── nuxt.config.ts                   # Nuxt configuration and runtime keys
└── package.json                     # Project scripts and dependencies
```

---

## 3. Database Schema & Project Invariants (Reconciled with GEMINI.md)

### 3.1 Unbreakable Schema Invariants
The following database facts are active production contracts and must never be altered or breached:

1. **`orders` Table Columns**:
   - **Canonical Columns**: `table_no` (text), `items` (JSONB cart snapshot), `store_id` (uuid), `status` (text), `line_notified` (boolean), `cancel_reason` (text), `cancelled_at` (timestamptz).
   - **Strictly Forbidden Deprecated Names**: `table_number`, `total_price`, `items_count`.
   - *Rationale*: Historical and active orders store their cart items inside the immutable JSONB array `items`. Automated forensic tests in `tests/test_challenger_stress.py` continuously sweep the codebase to fail any use of `table_number`.

2. **`stores` Table LINE Status Field**:
   - **Canonical Field**: `line_user_id` (text).
   - **Strictly Forbidden Deprecated Field**: `line_notify_token`.
   - *Rationale*: LINE Notify has been discontinued by LINE. All merchant notifications are delivered via LINE Messaging API push calls directed to the merchant's `line_user_id`.

3. **3-Layer Admin Access Engine**:
   Every administrative surface (`/admin/**`), backend administrative endpoint, and privileged RPC must evaluate access through three consecutive security layers:
   - **Layer 1 (Env Whitelist)**: User email must exist in `ADMIN_EMAILS` runtime config (`useRuntimeConfig().public.adminEmails`).
   - **Layer 2 (Admins Table)**: User UUID must exist in `public.admins` (`.from('admins').select('id').eq('id', user.id)`).
   - **Layer 3 (Profiles Role)**: User profile must have role `'admin'` in `public.profiles` (`.from('profiles').select('role').eq('id', user.id)` where `role === 'admin'`).
   - *Database Enforcement*: Database trigger `tr_prevent_role_escalation` and helper function `public.is_admin()` strictly block non-admins from self-escalating permissions.

### 3.2 Bug Fix Completeness Rule (from GEMINI.md)
When an audit has been performed or the user issues a fix request ("แก้ไข", "fix the bugs", "fix the issues", or equivalent):
1. **Fix ALL Identified Bugs Simultaneously**: Address issues across every architectural layer without partial execution:
   - Frontend code (Vue 3 Single File Components, TypeScript composables)
   - Backend code (Nitro server API endpoints, request validators)
   - SQL / Database migration scripts
   - Configuration files (`nuxt.config.ts`, security settings)
2. **Never Assume Scope Limitation**: Do not omit layers unless the user explicitly restricts scope (e.g., "fix only SQL").
3. **Mandatory Results Status Table**: Always report results in a structured status table:
   | Bug | Layer | Status |
   |-----|-------|--------|
   | Bug description | Code / SQL / Config | ✅ Fixed / ⚠️ Needs manual step |
4. **Numbered Migration Scripts for Manual SQL**:
   Any database schema changes requiring execution in the Supabase Dashboard must be:
   - Placed in `_database_scripts/` as the next sequentially numbered file (e.g., `46_...sql`).
   - Accompanied by clear, step-by-step instructions for the user to execute and verify.

---

## 4. Workflow & Data Safety Guardrails (NEKO Protocol)

Every change request executed by an AI agent or developer must adhere to five mandatory guardrails:

### Guardrail 1: 1-Line Restatement & Component Footprint
Before proposing or applying any code changes, output:
- **Restatement**: Exactly one concise sentence defining what will be changed.
- **Affected Footprint**: A bulleted breakdown across 4 specific dimensions:
  * **Tables**: Database tables and columns affected.
  * **API Endpoints**: Nitro server routes affected.
  * **UI Views / Components**: Vue components and pages affected.
  * **Billing / Permissions**: Subscription packages, RLS policies, or auth guards affected.

### Guardrail 2: Data Safety & Universal Soft-Delete
- **Soft-Delete by Default**: Records are marked inactive (`is_active = false`, `deleted_at = NOW()`) or transitioned via status flags (`status = 'cancelled'`). Hard `DELETE` statements are prohibited on customer and transactional tables.
- **Zero Disruptive Changes**: Active subscriptions and active orders must never be broken by schema migrations or state updates.
- **Reversible Migrations**: Every migration in `_database_scripts/` must be non-destructive (`ADD COLUMN IF NOT EXISTS`, nullable fields or defaults) and must contain commented rollback instructions.
- **Tested Non-Recursive RLS**: Every table containing merchant or customer data must have RLS enabled, with policies verified to prevent recursive query loops.

### Guardrail 3: Minimal Diffs Principle
- Propose minimal, surgical diffs targeting only the lines that require modification.
- Wholesale file replacements for small edits are forbidden.
- Preserves all surrounding comments, docstrings, and unrelated formatting. No unsolicited "while I'm here" refactoring.

### Guardrail 4: Edge Case & Test Cap
- Identify a **maximum of 5 critical edge cases** per non-trivial change.
- Each identified edge case must include **1 concrete automated test** or verifiable regression assertion.

### Guardrail 5: Explicit User Approval Gate
Destructive or commercially sensitive actions require an explicit confirmation prompt and must halt until the user approves:
- Dropping tables or columns (`DROP TABLE`, `DROP COLUMN`).
- Purging, truncating, or hard-deleting database records (`TRUNCATE`, `DELETE FROM`).
- Altering subscription pricing or reducing duration for active, paying customers.

---

## 5. Billing Defaults, Economy Rules & Slip Security

### 5.1 Rental Plans & Packaging Structure
ChiiMenu operates on a software rental model with standard and promotional pricing:

| Package Tier | Duration | Standard Rental Price | First-Time Promo (`FIRST_TIME_50`) | Commercial Notes |
|---|---|---|---|---|
| **14-Day Starter Pack** | 14 Days | **149 THB** | **75 THB** | Low-barrier trial extension for new food stalls. |
| **Monthly Baseline (Default)** | 30 Days | **259 THB** | **129 THB** | **Core baseline rental plan** for standard restaurant operations. |
| **Annual Discount Option** | 365 Days | **2,590 THB** | **1,295 THB** | **2 months free** (~17% annual discount) paid upfront. |

### 5.2 Subscription Lifecycle Governance
1. **Cancellation Policy**: Merchants may cancel their subscription at any time. The cancellation takes effect strictly at the end of the current paid billing cycle. No premature cutoff or partial refunds.
2. **Prorated Upgrades**: Upgrading from a shorter package (e.g., 14-day or monthly) to an annual plan takes effect immediately, with remaining unused days credited toward the new duration.
3. **Next-Cycle Downgrades**: Downgrades take effect upon the expiration of the current billing cycle.
4. **90-Day Grace & Data Retention Quarantine**:
   - **Active Dining Buffer**: Dining customers can continue placing orders for 3 days after plan expiration to prevent service disruption during busy weekend operations.
   - **Quarantine Guarantee**: For 90 days following expiration, the restaurant storefront is locked from accepting new orders, but **all store data (menus, categories, customization options, QR codes, order history, and analytics) is 100% retained**. No data is deleted. Store owners can reactivate anytime without data loss.

### 5.3 Dual Billing Channels & Receipt Integrity
ChiiMenu supports two synchronized billing channels that converge on the same database procedure:
- **Channel A (Manual Admin Flow)**: Merchant contacts the store administrator via LINE OA, sends PromptPay transfer confirmation, and the admin executes renewal in `/admin/stores`.
- **Channel B (Automated PromptPay & SlipOK Flow)**: Merchant scans PromptPay EMVCo QR code generated in `/merchant/billing`, uploads bank slip, and `/api/billing/verify-slip` validates with SlipOK.
- **Receipt Generation**: Both flows invoke the canonical `admin_update_store_plan` database RPC, generating an official sequential receipt number formatted as `CR-YYYYMMDD-XXXX` in `public.billing_records`.

### 5.4 Anti-Replay Slip Protection & Anti-Fraud Standards
To prevent bank slip fraud and duplicate subscription activations, the system enforces:
1. **Database Unique Transaction Index**: `public.billing_records` maintains a unique constraint on `slip_trans_ref` (`CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_records_slip_trans_ref ON public.billing_records (slip_trans_ref) WHERE slip_trans_ref IS NOT NULL;`).
2. **Duplicate Detection**: Any slip with a previously processed `slip_trans_ref` is rejected immediately with HTTP 400.
3. **Exact Amount Match**: The slip amount returned by OCR must match the expected package price (`|slipAmount - expectedAmount| <= 0.01`).
4. **Freshness Tolerance Window**:
   - Slips older than 65 minutes are rejected as expired (`Slip Expired`).
   - Slips dated in the future (>10 minutes clock drift) are rejected as timestamp manipulation (`Invalid Slip Timestamp`).
5. **Permanent Audit Trail**: The slip image is saved to Supabase Storage (`store_assets`), and the complete raw OCR response is archived in `billing_records.slip_data`.

### 5.5 Currency & Satang Storage Standard
- **Database Schema**: Existing database columns (`billing_records.amount`, `menu_items.price`) store values in Baht as `NUMERIC(10,2)` for schema compatibility.
- **Arithmetic in Integer Satang**: All internal financial arithmetic, payment gateway validations, fee calculations, and discount math must be conducted in **integer satang** (`satang = Math.round(baht * 100)`). This prevents floating-point precision loss. Values written to the database are converted via `baht = satang / 100`.

### 5.6 Economic Research & Citation Standard
Solo developers are vulnerable to stale economic assumptions. AI agents must enforce:
1. **No Memory Citations**: Never quote macroeconomic figures, inflation rates, Thai VAT/tax changes, or competitor pricing from internal training memory.
2. **Mandatory Live Search & Date Citation**: Before making pricing adjustments, terms modifications, or market recommendations, perform a live search and cite the source URL and retrieval date.
3. **Pricing Impact Analysis**: Every pricing change proposal must present:
   - Impact assessment (Revenue Up / Down / Neutral).
   - Exactly two concrete options.
   - A single weighted recommendation with justification.

---

## 6. Skill Routing Triggers & Out-of-Scope Boundaries

### 6.1 Sub-Task Routing Matrix
When implementing tasks, route sub-tasks to the appropriate specialized tooling:

| Task Domain | Routing Trigger | Specialized Skill / Tooling | Target Artifacts |
|---|---|---|---|
| **Database & Security** | Migrations, table schemas, RLS policies, RPCs, triggers | **Supabase / PostgreSQL** | `_database_scripts/*.sql`, Supabase Dashboard |
| **Backend & Edge** | Server API routes, Workers AI translation, LINE webhook, push | **Nitro / Cloudflare Workers** | `server/api/**/*.ts`, `server/utils/**/*.ts` |
| **UI & UX Design** | Frontend pages, components, mobile responsiveness, styling | `ui-ux-pro-max` / `ui-styling` | `app/pages/**/*.vue`, `app/components/**/*.vue` |
| **Automated Testing** | Verification, regression suites, viewport tests, schema contracts | `webapp-testing` / Pytest | `tests/*.py`, `python tests/run_tests.py` |
| **Architecture & Planning** | Complex multi-step features, milestone breakdown | `/plan`, `/goal` | Teamwork briefing & planning artifacts |

### 6.2 Strict Out-of-Scope Boundaries
The following behaviors are strictly prohibited:
- ❌ **Macro Lectures**: Do not provide unsolicited theoretical essays, long history lessons on SaaS economics, or boilerplate introductions. Provide direct, actionable technical solutions.
- ❌ **Scope Creep ("Logical Next Step" Features)**: Never implement unrequested features under the assumption that they are "useful additions". Adhere strictly to the defined scope. If a feature is desirable, propose it for user approval first.
- ❌ **Rewriting Stable Code**: Do not refactor or restructure working, tested code that is unrelated to the active task.
- ❌ **Persona Bleed**: Maintain professional identity; never adopt anime, playful, or external personas.

---

## 7. Verification & Testing Protocol

### 7.1 Verification Command Matrix
To verify system integrity, run the following commands:

| Scope | Verification Command | Expected Outcome |
|---|---|---|
| **Master Test Suite** | `python tests/run_tests.py` | Runs all 37 responsive, route, security, and schema contract tests. Requires local dev server on port 3000. |
| **Forensic Schema Sweep** | `python -m pytest tests/test_challenger_stress.py -k "forensic" -v` | Offline static analysis verifying zero occurrences of `table_number` or `line_notify_token` across codebase. |
| **API Contract Validation** | `python -m pytest tests/test_api_contracts_schema.py -k "conformance or promptpay" -v` | Offline verification of `orders` and `stores` column contracts and PromptPay CRC-16 checksums. |
| **TypeScript Typecheck** | `npx vue-tsc --noEmit` | Strict Vue 3 and Nuxt TypeScript compilation without type errors. |
| **Production Build** | `npm run build` | Full Nitro production bundle compilation. |
| **Cloudflare Edge Build** | `npm run build:cf` | Cloudflare Pages bundle compilation (`NITRO_PRESET=cloudflare-pages`). |

---

## 8. Summary Checklist for Every Code Modification
Before concluding any implementation task, verify:
- [ ] 1-line restatement and affected component list documented.
- [ ] Soft-delete honored; zero breaking changes to active subscriptions or orders.
- [ ] Minimal diff applied; no wholesale file replacement.
- [ ] Maximum 5 edge cases analyzed with 1 test each.
- [ ] Destructive actions confirmed by user approval.
- [ ] Database invariants preserved (`orders.table_no`, `orders.items`, `stores.line_user_id`, 3-layer admin).
- [ ] Bug fix completeness rule followed (frontend, backend, SQL, config addressed simultaneously where applicable).
- [ ] Relevant test commands passed with zero regressions.
