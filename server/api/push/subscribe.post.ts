import { resolveServerSupabase, resolveAuthenticatedUser, verifyThreeLayerAdmin } from '../../utils/runtimeEnv'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const { subscription, storeId } = body || {}

  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth || !storeId) {
    throw createError({ statusCode: 400, message: 'Missing valid subscription or storeId' })
  }

  const { supabase, rawUrl, secretKey, anonKey } = await resolveServerSupabase(event)
  const user = await resolveAuthenticatedUser(event, rawUrl, secretKey || anonKey)

  if (!user) {
    throw createError({ statusCode: 401, message: 'Unauthorized: authentication required' })
  }

  const { data: store } = await supabase
    .from('stores')
    .select('id, owner_id')
    .eq('id', storeId)
    .maybeSingle()

  if (!store) {
    throw createError({ statusCode: 404, message: 'Store not found' })
  }

  if (store.owner_id !== user.id) {
    const isAdmin = await verifyThreeLayerAdmin(event, supabase, user)
    if (!isAdmin) {
      throw createError({ statusCode: 403, message: 'Forbidden: store ownership required' })
    }
  }

  const { endpoint, keys } = subscription
  const { error } = await (supabase as any)
    .from('push_subscriptions')
    .upsert({
      store_id: storeId,
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth
    }, { onConflict: 'endpoint' })

  if (error) {
    throw createError({ statusCode: 500, message: error.message || 'Failed to save push subscription' })
  }

  return { success: true, stored: true }
})
