import { resolveRuntimeSecret, resolveServerSupabase } from '../../utils/runtimeEnv'

// Daily lifecycle cron. Trigger once a day (Cloudflare Cron Trigger / external scheduler):
//   POST /api/cron/daily   header: x-cron-secret: <WEBHOOK_SECRET>
const DAY_MS = 24 * 60 * 60 * 1000
const GRACE_DAYS = 3
const BKK_OFFSET_MS = 7 * 60 * 60 * 1000

function bkkDayIndex(ms: number): number {
  return Math.floor((ms + BKK_OFFSET_MS) / DAY_MS)
}

async function linePush(token: string, to: string, text: string): Promise<boolean> {
  try {
    await $fetch('https://api.line.me/v2/bot/message/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: { to, messages: [{ type: 'text', text }] }
    })
    return true
  } catch {
    return false
  }
}

export default defineEventHandler(async (event) => {
  const expected = resolveRuntimeSecret(event, 'webhookSecret', ['WEBHOOK_SECRET', 'NUXT_WEBHOOK_SECRET'])
  const provided = getHeader(event, 'x-cron-secret') || ''
  if (!expected || provided !== expected) {
    throw createError({ statusCode: 403, message: 'Forbidden' })
  }

  const { supabase } = await resolveServerSupabase(event)
  const lineToken = resolveRuntimeSecret(event, 'lineChannelAccessToken', ['LINE_CHANNEL_ACCESS_TOKEN', 'NUXT_LINE_CHANNEL_ACCESS_TOKEN'])
  const adminLineId = resolveRuntimeSecret(event, 'adminLineUserId', ['ADMIN_LINE_USER_ID'])
  const origin = getRequestURL(event).origin
  const result = { reminders: 0, errorDigestSent: false, rateLimitsCleared: 0 }

  // 1. Expiry reminders (7 days, 1 day before; last day of grace). Stateless: exact Bangkok-day match.
  if (lineToken) {
    const { data: stores } = await supabase
      .from('stores')
      .select('id, name, line_user_id, trial_ends_at, is_active')
      .not('line_user_id', 'is', null)
      .not('trial_ends_at', 'is', null)
      .neq('is_active', false)
    const today = bkkDayIndex(Date.now())
    for (const s of stores || []) {
      const uid = String(s.line_user_id || '').trim()
      if (!uid) continue
      const diff = bkkDayIndex(new Date(s.trial_ends_at).getTime()) - today // days until expiry
      let text = ''
      if (diff === 7) text = `⏳ แพ็กเกจร้าน "${s.name}" จะหมดอายุใน 7 วัน`
      else if (diff === 1) text = `⚠️ แพ็กเกจร้าน "${s.name}" จะหมดอายุพรุ่งนี้`
      else if (diff === -(GRACE_DAYS - 1)) text = `🚨 วันสุดท้ายของช่วงผ่อนผัน ร้าน "${s.name}" จะหยุดรับออเดอร์หลังจากนี้ (ข้อมูลทั้งหมดเก็บไว้ 90 วัน)`
      if (!text) continue
      if (await linePush(lineToken, uid, `${text}\nต่ออายุที่: ${origin}/merchant/billing`)) result.reminders++
    }
  }

  // 2. rate_limits cleanup intentionally omitted (hard DELETE needs approval; expired rows are ignored via reset_at).

  // 3. Daily error digest to platform admin (only when errors exist).
  try {
    const since = new Date(Date.now() - DAY_MS).toISOString()
    const { data: errs, count } = await supabase
      .from('error_logs')
      .select('error_message', { count: 'exact' })
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(5)
    if (lineToken && adminLineId && (count || 0) > 0) {
      const lines = (errs || []).map((e: any, i: number) => `${i + 1}. ${String(e.error_message).slice(0, 80)}`).join('\n')
      result.errorDigestSent = await linePush(lineToken, adminLineId, `🧯 ChiiMenu: ${count} errors ใน 24 ชม.\n${lines}`)
    }
  } catch { /* non-fatal */ }

  return { success: true, ...result }
})
