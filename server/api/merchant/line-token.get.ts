import { resolveServerSupabase, resolveAuthenticatedUser, verifyThreeLayerAdmin } from '../../utils/runtimeEnv'

export default defineEventHandler(async (event) => {
  const { supabase, rawUrl, secretKey, anonKey } = await resolveServerSupabase(event)
  const user = await resolveAuthenticatedUser(event, rawUrl, secretKey || anonKey)
  if (!user) {
    throw createError({ statusCode: 401, message: 'Unauthorized' })
  }

  const storeId = String(getQuery(event).storeId || '').trim()
  if (!storeId) {
    throw createError({ statusCode: 400, message: 'Missing storeId' })
  }

  const isAdmin = await verifyThreeLayerAdmin(event, supabase, user)
  const { data: store } = await supabase
    .from('stores')
    .select('id, owner_id')
    .eq('id', storeId)
    .maybeSingle()

  if (!store || (!isAdmin && store.owner_id !== user.id)) {
    throw createError({ statusCode: 403, message: 'Forbidden' })
  }

  setResponseHeader(event, 'Cache-Control', 'no-store')

  try {
    const { data: secretRow } = await supabase
      .from('store_line_secrets')
      .select('channel_access_token, is_active, updated_at')
      .eq('store_id', storeId)
      .maybeSingle()

    const raw = secretRow?.is_active ? String(secretRow?.channel_access_token || '').trim() : ''
    const configured = raw.length > 0
    return {
      success: true,
      configured,
      last4: configured ? raw.slice(-4) : null,
      updatedAt: configured ? secretRow?.updated_at || null : null
    }
  } catch {
    // Migration 47 not applied yet
    return { success: true, configured: false, last4: null, updatedAt: null }
  }
})
