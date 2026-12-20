import { resolveServerSupabase, resolveAuthenticatedUser, verifyThreeLayerAdmin } from '../../utils/runtimeEnv'

export default defineEventHandler(async (event) => {
  const { supabase, rawUrl, secretKey, anonKey } = await resolveServerSupabase(event)
  const user = await resolveAuthenticatedUser(event, rawUrl, secretKey || anonKey)
  if (!user) {
    throw createError({ statusCode: 401, message: 'Unauthorized' })
  }

  const body = await readBody(event)
  const storeId = String(body?.storeId || '').trim()
  const action = body?.action === 'clear' ? 'clear' : 'save'
  const rawToken = typeof body?.channelAccessToken === 'string' ? body.channelAccessToken.trim() : ''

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

  if (action === 'save') {
    if (rawToken.length < 30 || rawToken.length > 500 || /\s/.test(rawToken)) {
      throw createError({
        statusCode: 400,
        message: 'รูปแบบ LINE Channel Access Token ไม่ถูกต้อง (กรุณาคัดลอก Long-lived token จาก LINE Developers)'
      })
    }

    const { error } = await supabase
      .from('store_line_secrets')
      .upsert(
        {
          store_id: storeId,
          channel_access_token: rawToken,
          is_active: true,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'store_id' }
      )

    if (error) {
      throw createError({ statusCode: 500, message: 'ไม่สามารถบันทึก Token ได้ (กรุณาตรวจสอบว่ารัน Migration 47 แล้ว)' })
    }

    setResponseHeader(event, 'Cache-Control', 'no-store')
    return {
      success: true,
      configured: true,
      last4: rawToken.slice(-4)
    }
  }

  // Soft-deactivate BYO token (no hard DELETE per Guardrail 2)
  const { error } = await supabase
    .from('store_line_secrets')
    .upsert(
      {
        store_id: storeId,
        channel_access_token: '',
        is_active: false,
        updated_at: new Date().toISOString()
      },
      { onConflict: 'store_id' }
    )

  if (error) {
    throw createError({ statusCode: 500, message: 'ไม่สามารถปิดการใช้งาน Token ได้' })
  }

  setResponseHeader(event, 'Cache-Control', 'no-store')
  return {
    success: true,
    configured: false,
    last4: null
  }
})
