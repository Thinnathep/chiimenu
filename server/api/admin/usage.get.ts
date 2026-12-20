import {
  resolveServerSupabase,
  resolveAuthenticatedUser,
  verifyThreeLayerAdmin,
  toSatang,
  fromSatang
} from '../../utils/runtimeEnv'
import { CENTRAL_LINE_MONTHLY_CAP, getCurrentMonthStartIso } from '../../utils/lineMessaging'

const LINE_FREE_MONTHLY_LIMIT = 300
const SUPABASE_FREE_RECOMMENDED_STORES = 5
const MONTHLY_BASELINE_BAHT = 259
const PRO_INFRA_MONTHLY_BAHT = 1050 // Supabase Pro (~875 THB) + Cloudflare Workers Paid (~175 THB)

export default defineEventHandler(async (event) => {
  const { supabase, rawUrl, secretKey, anonKey } = await resolveServerSupabase(event)
  const user = await resolveAuthenticatedUser(event, rawUrl, secretKey || anonKey)

  if (!user) {
    throw createError({ statusCode: 401, message: 'Unauthorized' })
  }

  // Strict 3-Layer Admin Access Check (AGENTS.md §3.1)
  const isAdmin = await verifyThreeLayerAdmin(event, supabase, user)
  if (!isAdmin) {
    throw createError({ statusCode: 403, message: 'Forbidden: 3-Layer Admin Access Required' })
  }

  const monthStart = getCurrentMonthStartIso()
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  const [
    storesRes,
    ordersMonthRes,
    ordersTotalRes,
    menuItemsTotalRes,
    usageLogsTotalRes,
    rateLimitsTotalRes,
    errors24hRes,
    lineCentralRes,
    lineByoRes,
    serviceCallsMonthRes,
    byoSecretsRes
  ] = await Promise.all([
    supabase.from('stores').select('id, name, slug, is_active, plan_status, trial_ends_at, line_user_id'),
    supabase.from('orders').select('store_id, line_notified').gte('created_at', monthStart),
    supabase.from('orders').select('id', { count: 'exact', head: true }),
    supabase.from('menu_items').select('id', { count: 'exact', head: true }),
    supabase.from('usage_logs').select('id', { count: 'exact', head: true }),
    supabase.from('rate_limits').select('ip', { count: 'exact', head: true }),
    supabase.from('error_logs').select('id', { count: 'exact', head: true }).gte('created_at', since24h),
    supabase.from('usage_logs').select('id', { count: 'exact', head: true }).eq('event_type', 'line_push_central').gte('created_at', monthStart),
    supabase.from('usage_logs').select('id', { count: 'exact', head: true }).eq('event_type', 'line_push_byo').gte('created_at', monthStart),
    supabase.from('usage_logs').select('id', { count: 'exact', head: true }).eq('event_type', 'service_request').gte('created_at', monthStart),
    supabase.from('store_line_secrets').select('store_id, is_active').eq('is_active', true).then((r: any) => r, () => ({ data: [], error: true }))
  ])

  const allStores = (storesRes.data || []) as any[]
  const byoStoreIds = new Set<string>(
    ((byoSecretsRes?.data || []) as any[]).map((r) => String(r.store_id))
  )

  const nowMs = Date.now()
  let activeStores = 0
  let payingStores = 0
  let lineConnectedStores = 0

  const storeMap = new Map<string, any>()
  for (const s of allStores) {
    storeMap.set(s.id, s)
    if (s.is_active !== false) activeStores++
    if (s.line_user_id && String(s.line_user_id).trim()) lineConnectedStores++
    const endMs = s.trial_ends_at ? new Date(s.trial_ends_at).getTime() : 0
    if (s.plan_status === 'active' && endMs > nowMs) {
      payingStores++
    }
  }

  // Aggregate monthly orders per store
  const ordersMonthRows = (ordersMonthRes.data || []) as any[]
  const orderCountByStore = new Map<string, number>()
  let legacyLineNotifiedOrders = 0
  for (const row of ordersMonthRows) {
    const sid = String(row.store_id || '')
    if (sid) orderCountByStore.set(sid, (orderCountByStore.get(sid) || 0) + 1)
    if (row.line_notified) legacyLineNotifiedOrders++
  }

  const topStores = Array.from(orderCountByStore.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([storeId, ordersThisMonth]) => {
      const s = storeMap.get(storeId)
      return {
        storeId,
        storeName: s?.name || 'Unknown Store',
        slug: s?.slug || '-',
        ordersThisMonth,
        hasByoLine: byoStoreIds.has(storeId),
        hasLineConnected: Boolean(s?.line_user_id)
      }
    })

  const centralUsed = lineCentralRes.count || 0
  const byoUsed = lineByoRes.count || 0
  const centralPct = Math.min(100, Math.round((centralUsed / LINE_FREE_MONTHLY_LIMIT) * 100))

  // Integer satang math for revenue / margin projection (AGENTS.md §5.5)
  const estRevenueSatang = payingStores * toSatang(MONTHLY_BASELINE_BAHT)
  const proInfraSatang = toSatang(PRO_INFRA_MONTHLY_BAHT)
  const netAfterProSatang = estRevenueSatang - proInfraSatang

  const warnings: string[] = []
  if (centralUsed >= CENTRAL_LINE_MONTHLY_CAP) {
    warnings.push(`LINE กลางแตะเพดานตัดวงจรแล้ว (${centralUsed}/${CENTRAL_LINE_MONTHLY_CAP}) — ออเดอร์ร้านที่ยังไม่ตั้ง BYO LINE จะไม่ยิง LINE กลาง`)
  } else if (centralUsed >= Math.round(CENTRAL_LINE_MONTHLY_CAP * 0.8)) {
    warnings.push(`LINE กลางใช้งานเกิน 80% ของเพดานฟรี (${centralUsed}/${LINE_FREE_MONTHLY_LIMIT}) — แนะนำให้ร้านที่มียอดสูงตั้ง BYO LINE OA`)
  }
  if (activeStores >= SUPABASE_FREE_RECOMMENDED_STORES) {
    warnings.push(`มีร้านที่เปิดใช้งาน ${activeStores} ร้าน (เกินเกณฑ์แนะนำ Free Tier ${SUPABASE_FREE_RECOMMENDED_STORES} ร้าน) — ตรวจสอบ Supabase Egress (5 GB) และพิจารณาอัปเกรด Supabase Pro เมื่อมีร้านจ่ายเงินครบ 5 ร้าน`)
  }
  if ((errors24hRes.count || 0) >= 10) {
    warnings.push(`พบ Error ในระบบ ${errors24hRes.count} รายการใน 24 ชม. ล่าสุด`)
  }

  const tierSuggestion =
    payingStores >= 5 || activeStores >= 8
      ? 'pro_recommended'
      : warnings.length > 0
        ? 'upgrade_soon'
        : 'free'

  setResponseHeader(event, 'Cache-Control', 'no-store')

  return {
    success: true,
    generatedAt: new Date().toISOString(),
    monthStart,
    line: {
      centralUsed,
      centralCap: CENTRAL_LINE_MONTHLY_CAP,
      freeLimit: LINE_FREE_MONTHLY_LIMIT,
      centralPct,
      byoUsed,
      legacyLineNotifiedOrders,
      byoStoresCount: byoStoreIds.size,
      lineConnectedStores,
      byoMigrationReady: !byoSecretsRes?.error
    },
    orders: {
      thisMonth: ordersMonthRows.length,
      total: ordersTotalRes.count || 0,
      serviceCallsThisMonth: serviceCallsMonthRes.count || 0,
      topStores
    },
    db: {
      storesTotal: allStores.length,
      activeStores,
      payingStores,
      menuItemsTotal: menuItemsTotalRes.count || 0,
      ordersTotal: ordersTotalRes.count || 0,
      usageLogsTotal: usageLogsTotalRes.count || 0,
      rateLimitsTotal: rateLimitsTotalRes.count || 0,
      errors24h: errors24hRes.count || 0
    },
    economics: {
      baselineMonthlyBaht: MONTHLY_BASELINE_BAHT,
      estimatedMonthlyRevenueBaht: fromSatang(estRevenueSatang),
      proInfraCostBaht: PRO_INFRA_MONTHLY_BAHT,
      netAfterProBaht: fromSatang(netAfterProSatang),
      breakEvenStores: Math.ceil(PRO_INFRA_MONTHLY_BAHT / MONTHLY_BASELINE_BAHT),
      tierSuggestion,
      warnings
    }
  }
})
