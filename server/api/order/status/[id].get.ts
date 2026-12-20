import { resolveServerSupabase } from '../../../utils/runtimeEnv'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Public, read-only live status for a customer's own order (unguessable UUID).
// Exposes ONLY status fields; no items, table, store or personal data.
export default defineEventHandler(async (event) => {
  const id = String(getRouterParam(event, 'id') || '').trim()
  if (!UUID_RE.test(id)) {
    throw createError({ statusCode: 400, message: 'Invalid order id' })
  }

  const { supabase } = await resolveServerSupabase(event)
  const { data, error } = await supabase
    .from('orders')
    .select('status, cancel_reason')
    .eq('id', id)
    .maybeSingle()

  if (error || !data) {
    throw createError({ statusCode: 404, message: 'Order not found' })
  }

  setResponseHeader(event, 'Cache-Control', 'no-store')
  const raw = String(data.status || 'pending')
  const status = raw === 'paid' ? 'confirmed' : raw
  return { success: true, status, cancelReason: status === 'cancelled' ? data.cancel_reason || null : null }
})
