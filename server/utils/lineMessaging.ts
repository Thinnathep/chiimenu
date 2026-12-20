export const CENTRAL_LINE_MONTHLY_CAP = 250 // Reserve 50/300 LINE Free msgs for daily expiry & admin alerts

export function getCurrentMonthStartIso(): string {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0)).toISOString()
}

export async function resolveStoreLineToken(
  supabase: any,
  storeId: string,
  centralToken: string
): Promise<{
  token: string
  source: 'byo' | 'central' | 'central_capped' | 'none'
  blocked: boolean
}> {
  // 1. Prefer store's own BYO LINE Channel Access Token (zero cost to platform)
  try {
    const { data: secretRow } = await supabase
      .from('store_line_secrets')
      .select('channel_access_token, is_active')
      .eq('store_id', storeId)
      .maybeSingle()

    const byoToken = secretRow?.is_active ? String(secretRow?.channel_access_token || '').trim() : ''
    if (byoToken) {
      return { token: byoToken, source: 'byo', blocked: false }
    }
  } catch {
    // Table may not exist yet before Migration 47 is applied; fall through safely
  }

  const fallbackToken = String(centralToken || '').trim()
  if (!fallbackToken) {
    return { token: '', source: 'none', blocked: false }
  }

  // 2. Circuit breaker on central LINE OA to protect Free 300 msgs/month quota
  try {
    const monthStart = getCurrentMonthStartIso()
    const { count } = await supabase
      .from('usage_logs')
      .select('id', { count: 'exact', head: true })
      .eq('event_type', 'line_push_central')
      .gte('created_at', monthStart)

    if ((count || 0) >= CENTRAL_LINE_MONTHLY_CAP) {
      return { token: '', source: 'central_capped', blocked: true }
    }
  } catch {
    // Non-fatal; allow send if usage_logs query fails
  }

  return { token: fallbackToken, source: 'central', blocked: false }
}

export async function sendStoreLinePush(params: {
  supabase: any
  storeId: string
  toLineUserId: string
  centralToken: string
  text: string
  kind: 'order' | 'service_call' | 'spam_alert'
}): Promise<{ sent: boolean; source: 'byo' | 'central' | 'central_capped' | 'none' }> {
  const to = String(params.toLineUserId || '').trim()
  if (!to) return { sent: false, source: 'none' }

  const resolved = await resolveStoreLineToken(params.supabase, params.storeId, params.centralToken)
  if (!resolved.token || resolved.blocked) {
    if (resolved.blocked) {
      console.warn(`[LINE CIRCUIT BREAKER] Central monthly cap (${CENTRAL_LINE_MONTHLY_CAP}) reached; skipped ${params.kind} push for store ${params.storeId}.`)
    }
    return { sent: false, source: resolved.source }
  }

  await $fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${resolved.token}`
    },
    body: {
      to,
      messages: [{ type: 'text', text: params.text }]
    }
  })

  // Record usage asynchronously (non-fatal)
  try {
    await params.supabase.from('usage_logs').insert({
      store_id: params.storeId,
      event_type: resolved.source === 'byo' ? 'line_push_byo' : 'line_push_central',
      metadata: { kind: params.kind, sent_at: new Date().toISOString() }
    })
  } catch {
    // Non-fatal
  }

  return { sent: true, source: resolved.source }
}
