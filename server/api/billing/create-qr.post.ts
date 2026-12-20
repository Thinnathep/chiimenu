import { generatePromptPayPayload } from '../../utils/promptpay'
import {
  resolveRuntimeSecret,
  resolveServerSupabase,
  resolveAuthenticatedUser,
  verifyThreeLayerAdmin,
  toSatang,
  fromSatang
} from '../../utils/runtimeEnv'

const SUBSCRIPTION_PACKAGES: Record<string, { id: string; name: string; days: number; standard: number; firstTime: number }> = {
  '14d': {
    id: '14d',
    name: 'แพ็กเกจ 14 วัน',
    days: 14,
    standard: 149,
    firstTime: 75
  },
  'monthly': {
    id: 'monthly',
    name: 'แพ็กเกจ 1 เดือน',
    days: 30,
    standard: 259,
    firstTime: 129
  },
  'yearly': {
    id: 'yearly',
    name: 'แพ็กเกจ 1 ปี',
    days: 365,
    standard: 2590,
    firstTime: 1295
  }
}

export default defineEventHandler(async (event) => {
  try {
    const { supabase, rawUrl, secretKey, anonKey } = await resolveServerSupabase(event)

    if (!supabase) {
      throw createError({
        statusCode: 500,
        statusMessage: 'Database Initialization Error',
        message: 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง'
      })
    }

    const body = await readBody(event)
    const storeId = body?.storeId
    const packageId = body?.packageId

    if (!storeId || !packageId) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: 'Missing required parameters: storeId or packageId'
      })
    }

    const pkg = SUBSCRIPTION_PACKAGES[packageId]
    if (!pkg) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: `Invalid packageId: ${packageId}`
      })
    }

    // 1. Fetch store from database
    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, name, owner_id, plan_status, trial_ends_at, has_used_first_time_promo')
      .eq('id', storeId)
      .single()

    if (storeError || !store) {
      throw createError({
        statusCode: 404,
        statusMessage: 'Not Found',
        message: 'ไม่พบข้อมูลร้านค้าในระบบ'
      })
    }

    // 2. Validate current user (allow if user owns store or passes strict 3-layer admin guard)
    const user = await resolveAuthenticatedUser(event, rawUrl, secretKey || anonKey)

    if (!user) {
      throw createError({
        statusCode: 401,
        statusMessage: 'Unauthorized',
        message: 'กรุณาเข้าสู่ระบบก่อนทำรายการ'
      })
    }

    if (store.owner_id !== user.id) {
      const isAdmin = await verifyThreeLayerAdmin(event, supabase, user)
      if (!isAdmin) {
        throw createError({
          statusCode: 403,
          statusMessage: 'Forbidden',
          message: 'คุณไม่มีสิทธิ์ในการจัดการการชำระเงินสำหรับร้านค้านี้'
        })
      }
    }

    // 3. Determine authoritative pricing in Integer Satang (zero hardcoded personal PromptPay fallback)
    const isPromo = !store.has_used_first_time_promo
    const standardSatang = toSatang(pkg.standard)
    const firstTimeSatang = toSatang(pkg.firstTime)
    const amountSatang = isPromo ? firstTimeSatang : standardSatang
    const amount = fromSatang(amountSatang)
    const discountAmount = isPromo ? fromSatang(standardSatang - firstTimeSatang) : 0

    const promptpayId = resolveRuntimeSecret(event, 'promptpayId', ['PROMPTPAY_ID', 'NUXT_PROMPTPAY_ID', 'NUXT_PUBLIC_PROMPTPAY_ID'])
    const cleanId = promptpayId.replace(/[^0-9]/g, '')
    if (!promptpayId || cleanId.length < 10) {
      throw createError({
        statusCode: 500,
        statusMessage: 'PromptPay Configuration Missing',
        message: 'ระบบยังไม่ได้ตั้งค่าหมายเลข PromptPay รับชำระเงิน (Missing PROMPTPAY_ID)'
      })
    }

    const accountName = resolveRuntimeSecret(
      event,
      'promptpayAccountName',
      ['PROMPTPAY_ACCOUNT_NAME', 'NUXT_PROMPTPAY_ACCOUNT_NAME', 'NUXT_PUBLIC_PROMPTPAY_ACCOUNT_NAME'],
      'ChiiMenu'
    )

    // 4. Generate PromptPay EMVCo Payload
    const payload = generatePromptPayPayload(promptpayId, amount)

    return {
      success: true,
      qrDataUrl: '',
      payload,
      amount,
      standardAmount: pkg.standard,
      discountAmount,
      isPromo,
      package: {
        id: pkg.id,
        name: pkg.name,
        days: pkg.days
      },
      store: {
        id: store.id,
        name: store.name,
        currentExpiry: store.trial_ends_at
      },
      promptpayId,
      accountName
    }
  } catch (err: any) {
    console.error('[create-qr] Error:', err)
    if (err?.statusCode) {
      throw err
    }
    throw createError({
      statusCode: 500,
      statusMessage: 'Internal Server Error',
      message: err?.message || 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์ในการสร้าง QR Code'
    })
  }
})
