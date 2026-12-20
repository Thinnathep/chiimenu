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

function decodeBase64ToUint8Array(base64Str: string): Uint8Array {
  const clean = base64Str.replace(/\s+/g, '')
  const raw = atob(clean)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i)
  }
  return bytes
}

export default defineEventHandler(async (event) => {
  const { supabase, rawUrl, secretKey, anonKey } = await resolveServerSupabase(event)
  const textDecoder = new TextDecoder('utf-8')

  // 1. Extract payload using Edge-safe Uint8Array (zero Node.js Buffer dependency)
  let fileBytes: Uint8Array | null = null
  let fileName = 'slip.jpg'
  let fileType = 'image/jpeg'
  let storeId = ''
  let packageId = ''

  const contentType = getHeader(event, 'content-type') || ''

  if (contentType.includes('multipart/form-data')) {
    const parts = await readMultipartFormData(event)
    if (parts && Array.isArray(parts)) {
      for (const part of parts) {
        if (part.name === 'slip' || part.name === 'file' || part.name === 'files') {
          fileBytes = new Uint8Array(part.data)
          if (part.filename) fileName = part.filename
          if (part.type) fileType = part.type
        } else if (part.name === 'storeId') {
          storeId = textDecoder.decode(part.data).trim()
        } else if (part.name === 'packageId') {
          packageId = textDecoder.decode(part.data).trim()
        }
      }
    }
  } else {
    const jsonBody = await readBody(event)
    storeId = jsonBody?.storeId || ''
    packageId = jsonBody?.packageId || ''
    if (jsonBody?.imageBase64) {
      const base64Data = String(jsonBody.imageBase64).replace(/^data:image\/\w+;base64,/, '')
      fileBytes = decodeBase64ToUint8Array(base64Data)
      fileName = jsonBody.fileName || 'slip.jpg'
      fileType = jsonBody.fileType || 'image/jpeg'
    }
  }

  if (!fileBytes || fileBytes.byteLength === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'กรุณาแนบรูปภาพสลิปการโอนเงิน'
    })
  }

  if (!storeId || !packageId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'ข้อมูลไม่ครบถ้วน: storeId หรือ packageId หายไป'
    })
  }

  const pkg = SUBSCRIPTION_PACKAGES[packageId]
  if (!pkg) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: `ไม่พบแพ็กเกจที่ระบุ (${packageId})`
    })
  }

  // 2. Fetch Store & Verify Authorization (Owner OR Strict 3-Layer Admin)
  const { data: store, error: storeError } = await supabase
    .from('stores')
    .select('id, name, owner_id, plan_status, trial_ends_at, has_used_first_time_promo')
    .eq('id', storeId)
    .single()

  if (storeError || !store) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Not Found',
      message: 'ไม่พบข้อมูลร้านค้านี้ในระบบ'
    })
  }

  const user = await resolveAuthenticatedUser(event, rawUrl, secretKey || anonKey)
  if (!user) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      message: 'กรุณาเข้าสู่ระบบก่อนทำรายการต่ออายุ'
    })
  }

  if (store.owner_id !== user.id) {
    const isAdmin = await verifyThreeLayerAdmin(event, supabase, user)
    if (!isAdmin) {
      throw createError({
        statusCode: 403,
        statusMessage: 'Forbidden',
        message: 'คุณไม่มีสิทธิ์ในการต่ออายุร้านค้านี้'
      })
    }
  }

  // 3. Determine expected amount in Integer Satang
  const isPromo = !store.has_used_first_time_promo
  const standardSatang = toSatang(pkg.standard)
  const firstTimeSatang = toSatang(pkg.firstTime)
  const expectedSatang = isPromo ? firstTimeSatang : standardSatang
  const expectedAmount = fromSatang(expectedSatang)
  const discountAmount = isPromo ? fromSatang(standardSatang - firstTimeSatang) : null

  // 4. Call SlipOK Verification Gateway
  const branchId = resolveRuntimeSecret(event, 'slipokBranchId', ['SLIPOK_BRANCH_ID', 'NUXT_SLIPOK_BRANCH_ID'])
  const apiKey = resolveRuntimeSecret(event, 'slipokApiKey', ['SLIPOK_API_KEY', 'NUXT_SLIPOK_API_KEY'])

  if (!branchId || !apiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: 'SlipOK Configuration Missing',
      message: 'ระบบตรวจสอบสลิปยังไม่ได้ตั้งค่า (Missing SLIPOK_BRANCH_ID / SLIPOK_API_KEY)'
    })
  }

  const slipFormData = new FormData()
  const blob = new Blob([fileBytes as unknown as BlobPart], { type: fileType })
  slipFormData.append('files', blob, fileName)
  slipFormData.append('log', 'true')
  slipFormData.append('amount', String(expectedAmount))

  let slipOkResult: any = null
  try {
    const slipOkResponse = await fetch(`https://api.slipok.com/api/line/apikey/${branchId}`, {
      method: 'POST',
      headers: {
        'x-authorization': apiKey,
        'User-Agent': 'ChiiMenu-Server/1.0'
      },
      body: slipFormData
    })

    slipOkResult = await slipOkResponse.json()
  } catch (err: any) {
    console.error('[SlipOK] Network / API Gateway Error:', err)
    throw createError({
      statusCode: 502,
      statusMessage: 'Bad Gateway',
      message: 'ไม่สามารถติดต่อเซิร์ฟเวอร์ตรวจสอบสลิป SlipOK ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง'
    })
  }

  if (!slipOkResult?.success || !slipOkResult?.data) {
    const code = slipOkResult?.code
    let thaiMsg = slipOkResult?.message || 'ไม่สามารถตรวจสอบความถูกต้องของสลิปได้'

    if (code === 1008) {
      thaiMsg = 'รูปภาพนี้ไม่ใช่สลิปโอนเงิน หรือ QR Code บนสลิปไม่ชัดเจน'
    } else if (code === 1012) {
      thaiMsg = 'สลิปนี้เคยถูกนำมาตรวจสอบแล้วในระบบ SlipOK (ไม่อนุญาตให้ใช้สลิปซ้ำ)'
    } else if (code === 1013) {
      thaiMsg = `ยอดเงินในสลิปไม่ตรงกับราคาแพ็กเกจ (ต้องการ ${expectedAmount} บาท)`
    } else if (code === 1014) {
      thaiMsg = 'สลิปนี้ไม่ได้โอนเข้าบัญชี PromptPay ของทาง ChiiMenu'
    }

    throw createError({
      statusCode: 400,
      statusMessage: 'Slip Verification Failed',
      message: thaiMsg
    })
  }

  const slipData = slipOkResult.data
  const transRef = String(slipData.transRef || '').trim()

  if (!transRef) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid Slip Data',
      message: 'ไม่พบรหัสอ้างอิงธุรกรรมธนาคาร (Transaction Reference) บนสลิป'
    })
  }

  // 5. Anti-Fraud Guard 1: Check transRef in database upfront
  const { data: existingRecord } = await supabase
    .from('billing_records')
    .select('id, receipt_number, created_at')
    .eq('slip_trans_ref', transRef)
    .maybeSingle()

  if (existingRecord) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Duplicate Slip',
      message: `สลิปนี้ถูกใช้งานไปแล้ว (เลขที่ใบเสร็จเดิม: ${existingRecord.receipt_number}) ไม่สามารถนำมาใช้ซ้ำได้`
    })
  }

  // 6. Anti-Fraud Guard 2: Verify Exact Amount in Integer Satang (tolerance <= 1 satang)
  const rawSlipAmount = Number(slipData.amount)
  if (isNaN(rawSlipAmount)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Amount Mismatch',
      message: 'ไม่พบยอดเงินที่ถูกต้องบนสลิป'
    })
  }
  const slipSatang = toSatang(rawSlipAmount)
  if (Math.abs(slipSatang - expectedSatang) > 1) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Amount Mismatch',
      message: `ยอดเงินในสลิป (${fromSatang(slipSatang)} บาท) ไม่ตรงกับราคาแพ็กเกจที่ต้องชำระ (${expectedAmount} บาท)`
    })
  }

  // 7. Anti-Fraud Guard 3: Check freshness (not older than 65 minutes, not > 10 minutes in the future)
  let slipDate: Date | null = null
  if (slipData.transTimestamp) {
    slipDate = new Date(slipData.transTimestamp)
  } else if (slipData.transDate && slipData.transTime) {
    const y = String(slipData.transDate).slice(0, 4)
    const m = String(slipData.transDate).slice(4, 6)
    const d = String(slipData.transDate).slice(6, 8)
    slipDate = new Date(`${y}-${m}-${d}T${slipData.transTime}+07:00`)
  }

  if (slipDate && !isNaN(slipDate.getTime())) {
    const ageMinutes = (Date.now() - slipDate.getTime()) / (1000 * 60)
    if (ageMinutes > 65) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Slip Expired',
        message: `สลิปนี้ทำรายการเมื่อ ${Math.round(ageMinutes)} นาทีที่แล้ว (เกินกำหนด 60 นาที) กรุณาใช้สลิปที่ทำรายการล่าสุด`
      })
    }
    if (ageMinutes < -10) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Invalid Slip Timestamp',
        message: 'เวลาบนสลิปไม่ถูกต้อง (เวลาในอนาคต) กรุณาตรวจสอบเวลาในอุปกรณ์ของคุณ'
      })
    }
  }

  // 8. Upload slip to Supabase Storage (Audit Trail)
  let slipUrl: string | null = null
  try {
    const storagePath = `slips/${store.id}/${Date.now()}_${transRef}.jpg`
    const { data: uploadData, error: uploadErr } = await supabase.storage
      .from('store_assets')
      .upload(storagePath, fileBytes, {
        contentType: fileType,
        upsert: true
      })

    if (!uploadErr && uploadData) {
      const { data: publicUrlData } = supabase.storage
        .from('store_assets')
        .getPublicUrl(storagePath)
      slipUrl = publicUrlData?.publicUrl || null
    }
  } catch (storageErr) {
    console.warn('[SlipOK] Slip storage upload error (non-fatal):', storageErr)
  }

  // 9. Calculate New Expiry Date
  const now = new Date()
  const currentEnd = store.trial_ends_at ? new Date(store.trial_ends_at) : now
  const baseDate = currentEnd > now ? currentEnd : now
  const newEnd = new Date(baseDate)
  newEnd.setDate(newEnd.getDate() + pkg.days)

  const baseRpcParams = {
    p_store_id: store.id,
    p_plan_status: 'active',
    p_trial_ends_at: newEnd.toISOString(),
    p_action: `paid_${pkg.days}`,
    p_details: {
      previous_end: store.trial_ends_at,
      new_end: newEnd.toISOString(),
      previous_status: store.plan_status,
      new_status: 'active',
      payment_method: 'promptpay_slipok',
      trans_ref: transRef,
      slip_url: slipUrl
    },
    p_amount: expectedAmount,
    p_package_name: pkg.name,
    p_package_days: pkg.days,
    p_note: `PromptPay SlipOK Auto (${transRef})`,
    p_original_amount: isPromo ? pkg.standard : null,
    p_discount_amount: discountAmount,
    p_promotion_code: isPromo ? 'FIRST_TIME_50' : null
  }

  // 10. Atomic RPC Call with slip_trans_ref (Migration 46) + Graceful Fallback if Migration 46 is not yet applied
  let rpcError: any = null
  let usedLegacyRpc = false

  const atomicRes = await supabase.rpc('admin_update_store_plan', {
    ...baseRpcParams,
    p_slip_trans_ref: transRef,
    p_slip_url: slipUrl,
    p_slip_data: slipData,
    p_payment_method: 'promptpay_slipok'
  })

  if (atomicRes.error) {
    const errMsg = String(atomicRes.error.message || '')
    const errCode = String(atomicRes.error.code || '')

    if (errCode === '23505' || errMsg.includes('idx_billing_records_slip_trans_ref') || errMsg.includes('duplicate key')) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Duplicate Slip',
        message: 'สลิปนี้ถูกใช้งานไปแล้ว ไม่สามารถนำมาใช้ซ้ำได้'
      })
    }

    // If DB still has 12-param signature (before running 46_...sql), fall back cleanly
    if (errMsg.includes('p_slip_trans_ref') || errCode === 'PGRST202') {
      usedLegacyRpc = true
      const legacyRes = await supabase.rpc('admin_update_store_plan', baseRpcParams)
      rpcError = legacyRes.error
    } else {
      rpcError = atomicRes.error
    }
  }

  if (rpcError) {
    console.error('[SlipOK] RPC Error:', rpcError)
    throw createError({
      statusCode: 500,
      statusMessage: 'RPC Failed',
      message: `ไม่สามารถบันทึกการต่ออายุร้านค้าได้: ${rpcError.message}`
    })
  }

  // 11. Fetch Receipt Number (and attach slip_trans_ref strictly if legacy 12-param RPC was used)
  let receiptNumber = ''
  if (usedLegacyRpc) {
    const noteExpected = `PromptPay SlipOK Auto (${transRef})`
    const { data: targetRecord } = await supabase
      .from('billing_records')
      .select('id, receipt_number')
      .eq('store_id', store.id)
      .eq('note', noteExpected)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (targetRecord?.id) {
      receiptNumber = targetRecord.receipt_number || ''
      const { error: updateRecErr } = await supabase
        .from('billing_records')
        .update({
          slip_trans_ref: transRef,
          slip_url: slipUrl,
          slip_data: slipData,
          payment_method: 'promptpay_slipok'
        })
        .eq('id', targetRecord.id)

      if (updateRecErr) {
        const uCode = String(updateRecErr.code || '')
        if (uCode === '23505' || String(updateRecErr.message || '').includes('duplicate key')) {
          throw createError({
            statusCode: 400,
            statusMessage: 'Duplicate Slip',
            message: 'ตรวจพบการใช้สลิปซ้ำในระบบ ไม่สามารถดำเนินการซ้ำได้'
          })
        }
        console.error('[SlipOK] Billing record metadata update error:', updateRecErr)
      }
    }
  } else {
    const { data: createdRecord } = await supabase
      .from('billing_records')
      .select('receipt_number')
      .eq('slip_trans_ref', transRef)
      .maybeSingle()
    receiptNumber = createdRecord?.receipt_number || ''
  }

  return {
    success: true,
    message: 'ตรวจสอบสลิปและต่ออายุแพ็กเกจเรียบร้อยแล้ว!',
    receiptNumber,
    newExpiryDate: newEnd.toISOString(),
    packageName: pkg.name,
    packageDays: pkg.days,
    amount: expectedAmount,
    transRef,
    slipUrl
  }
})
