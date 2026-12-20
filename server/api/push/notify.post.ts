import { resolveRuntimeSecret, resolveServerSupabase } from '../../utils/runtimeEnv'
import { sendEdgeWebPush } from '../../utils/webpushEdge'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const { storeId, title, message, orderId, secret } = body || {}

  const expectedSecret = resolveRuntimeSecret(event, 'webhookSecret', ['WEBHOOK_SECRET', 'NUXT_WEBHOOK_SECRET'])
  if (!expectedSecret || !secret || secret !== expectedSecret) {
    throw createError({ statusCode: 403, message: 'Forbidden' })
  }

  if (!storeId) {
    throw createError({ statusCode: 400, message: 'Missing storeId' })
  }

  const vapidPublicKey = resolveRuntimeSecret(event, 'vapidPublicKey', ['VAPID_PUBLIC_KEY', 'NUXT_VAPID_PUBLIC_KEY', 'NUXT_PUBLIC_VAPID_PUBLIC_KEY'])
  const vapidPrivateKey = resolveRuntimeSecret(event, 'vapidPrivateKey', ['VAPID_PRIVATE_KEY', 'NUXT_VAPID_PRIVATE_KEY'])
  const vapidEmail = resolveRuntimeSecret(event, 'vapidEmail', ['VAPID_EMAIL', 'NUXT_VAPID_EMAIL'], 'mailto:admin@chiimenu.com')

  if (!vapidPublicKey || !vapidPrivateKey) {
    console.warn('[push/notify] VAPID keys not configured, skipping web push')
    return { success: false, skipped: true, message: 'VAPID keys not configured' }
  }

  const { supabase, rawUrl, secretKey } = await resolveServerSupabase(event)
  if (!supabase || !rawUrl || !secretKey) {
    console.warn('[push/notify] Supabase service key missing, skipping push notification')
    return { success: false, skipped: true, message: 'Supabase service key missing' }
  }

  // Get all push subscriptions for this store
  const { data: subs, error: fetchErr } = await supabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
    .eq('store_id', storeId)

  if (fetchErr) {
    console.warn('[push/notify] fetch subs warning:', fetchErr.message)
    return { success: false, sent: 0, total: 0, warning: fetchErr.message }
  }

  if (!subs || subs.length === 0) {
    return { success: true, sent: 0, total: 0 }
  }

  const payload = JSON.stringify({
    title: title || '🍜 ChiiMenu — ออเดอร์ใหม่!',
    body: message || 'มีออเดอร์ใหม่เข้ามา กรุณาตรวจสอบ',
    tag: `order-${orderId || Date.now()}`,
    url: '/merchant/orders',
    orderId: orderId || null
  })

  let sent = 0
  const expiredEndpoints: string[] = []

  await Promise.allSettled(
    subs.map(async (sub: any) => {
      try {
        await sendEdgeWebPush(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          {
            subject: vapidEmail,
            publicKey: vapidPublicKey,
            privateKey: vapidPrivateKey
          },
          { ttl: 3600, urgency: 'high' }
        )
        sent++
      } catch (err: any) {
        if (err.statusCode === 410 || err.statusCode === 404) {
          expiredEndpoints.push(sub.endpoint)
        } else {
          console.error('[push/notify] send error:', err.statusCode, err.body || err.message)
        }
      }
    })
  )

  if (expiredEndpoints.length > 0) {
    await supabase
      .from('push_subscriptions')
      .delete()
      .in('endpoint', expiredEndpoints)
  }

  return { success: true, sent, total: subs.length, removed: expiredEndpoints.length }
})
