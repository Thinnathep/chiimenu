import { resolveRuntimeSecret, resolveServerSupabase, toSatang, fromSatang } from '../../utils/runtimeEnv'
import { sendStoreLinePush } from '../../utils/lineMessaging'

const MAX_REQUESTS = 30 // 30 orders per IP per store / 5 mins (prevents table-hopping spam while allowing restaurant shared Wi-Fi)
const WINDOW_MS = 5 * 60 * 1000 // 5 minutes
const SPAM_LOCK_MS = 60 * 60 * 1000 // 1 hour (60 mins) auto-lockdown when spammed

function sanitizeText(input: any, maxLength = 100): string {
    if (typeof input !== 'string') return ''
    return input
        .replace(/<[^>]*>?/gm, '') // Strip HTML tags
        .replace(/[\u0000-\u001F\u007F-\u009F]/g, '') // Strip control characters
        .trim()
        .slice(0, maxLength)
}

export default defineEventHandler(async (event) => {
    const { supabase } = await resolveServerSupabase(event)
    const lineToken = resolveRuntimeSecret(event, 'lineChannelAccessToken', ['LINE_CHANNEL_ACCESS_TOKEN', 'NUXT_LINE_CHANNEL_ACCESS_TOKEN'])
    const expectedSecret = resolveRuntimeSecret(event, 'webhookSecret', ['WEBHOOK_SECRET', 'NUXT_WEBHOOK_SECRET'])

    // 1. Parse and Validate Body
    const body = await readBody(event)
    const { storeId, tableNo, cart: rawCart, items: rawItems, note, orderNote } = body || {}
    const cart = rawCart || rawItems

    if (!storeId || !tableNo || !cart || !Array.isArray(cart) || cart.length === 0) {
        throw createError({
            statusCode: 400,
            statusMessage: 'Bad Request',
            message: 'Missing required fields: storeId, tableNo, or cart is empty.'
        })
    }

    if (cart.length > 50) {
        throw createError({
            statusCode: 400,
            statusMessage: 'Bad Request',
            message: 'Cart cannot exceed 50 items per order.'
        })
    }

    const cleanTableNo = sanitizeText(tableNo, 50)
    if (!cleanTableNo) {
        throw createError({
            statusCode: 400,
            statusMessage: 'Bad Request',
            message: 'Invalid table number or name.'
        })
    }

    const cleanOrderNote = sanitizeText(orderNote || note, 200)

    // 2. Rate Limiting & Anti-Spam Defense (keyed by IP + storeId so attackers cannot bypass by changing tableNo)
    try {
        const cfIp = getHeader(event, 'cf-connecting-ip')
        const realIp = getHeader(event, 'x-real-ip')
        const forwardedFor = getHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
        const ip = cfIp || realIp || forwardedFor || getRequestIP(event) || 'unknown'
        const rateKey = `${ip}:${storeId}:order`
        const now = Date.now()

        if (ip !== 'unknown' && supabase) {
            const { data: rateRecord } = await (supabase as any)
                .from('rate_limits')
                .select('*')
                .eq('ip', rateKey)
                .maybeSingle()

            if (rateRecord) {
                if (now > rateRecord.reset_at) {
                    await (supabase as any).from('rate_limits').update({ request_count: 1, reset_at: now + WINDOW_MS }).eq('ip', rateKey)
                } else {
                    if (rateRecord.request_count >= MAX_REQUESTS) {
                        const isAlready1HourLock = (rateRecord.reset_at - now) > (WINDOW_MS + 60000)
                        let lockUntil = rateRecord.reset_at

                        if (!isAlready1HourLock) {
                            lockUntil = now + SPAM_LOCK_MS
                            await (supabase as any).from('rate_limits').update({
                                request_count: rateRecord.request_count + 1,
                                reset_at: lockUntil
                            }).eq('ip', rateKey)

                            try {
                                const { data: alertStore } = await supabase
                                    .from('stores')
                                    .select('name, line_user_id')
                                    .eq('id', storeId)
                                    .maybeSingle()

                                if (alertStore?.line_user_id) {
                                    await sendStoreLinePush({
                                        supabase,
                                        storeId,
                                        toLineUserId: alertStore.line_user_id,
                                        centralToken: lineToken,
                                        kind: 'spam_alert',
                                        text: `🚨 [แจ้งเตือนสแปม ChiiMenu]\n📍 โต๊ะล่าสุด: ${cleanTableNo}\n⚠️ ตรวจพบการส่งคำสั่งซื้อถี่ผิดปกติจากอุปกรณ์เดียวกัน\n🔒 ระบบได้ระงับการสั่งจากอุปกรณ์นี้เป็นเวลา 1 ชั่วโมงเรียบร้อยแล้ว เพื่อประหยัดค่าข้อความ LINE และป้องกันออเดอร์แกล้ง`
                                    }).catch(() => {})
                                }
                            } catch (_) {}
                        }

                        const remainingMin = Math.max(1, Math.ceil((lockUntil - now) / 60000))
                        throw createError({
                            statusCode: 429,
                            statusMessage: 'Too Many Requests',
                            message: `ระงับการสั่งอาหารชั่วคราว (เหลือเวลาอีก ${remainingMin} นาที) เนื่องจากตรวจพบการส่งคำสั่งซื้อถี่ผิดปกติ กรุณาแจ้งพนักงานของร้านหากต้องการความช่วยเหลือ`
                        })
                    }
                    await (supabase as any).from('rate_limits').update({ request_count: rateRecord.request_count + 1 }).eq('ip', rateKey)
                }
            } else {
                await (supabase as any).from('rate_limits').upsert({ ip: rateKey, request_count: 1, reset_at: now + WINDOW_MS }, { onConflict: 'ip' })
            }
        }
    } catch (rateErr: any) {
        if (rateErr?.statusCode === 429) throw rateErr
    }

    try {
        // 3. Get Store Info (to check line_user_id, is_active, and plan status)
        const { data: store, error: storeError } = await supabase
            .from('stores')
            .select('id, name, name_en, slug, line_user_id, plan_status, trial_ends_at, is_active')
            .eq('id', storeId)
            .single() as any

        if (storeError || !store) {
            throw createError({
                statusCode: 404,
                statusMessage: 'Not Found',
                message: 'Store not found.'
            })
        }

        // 3a. Check if store is open/active
        if (store.is_active === false) {
            throw createError({
                statusCode: 403,
                statusMessage: 'Forbidden',
                message: 'ขณะนี้ร้านค้าปิดรับออเดอร์ชั่วคราว ไม่สามารถส่งคำสั่งซื้อได้ (Store is temporarily closed)'
            })
        }

        // 3b. Check plan expiration server-side with 3-day Grace Period (defence-in-depth)
        if (store.trial_ends_at) {
            const GRACE_PERIOD_MS = 3 * 24 * 60 * 60 * 1000 // 3 days (72 hours)
            const planEnd = new Date(store.trial_ends_at).getTime()
            if (planEnd + GRACE_PERIOD_MS < Date.now()) {
                throw createError({
                    statusCode: 403,
                    statusMessage: 'Forbidden',
                    message: 'ขณะนี้ร้านค้าอยู่นอกระยะเวลาให้บริการ กรุณาติดต่อทางร้านค้า (Store service period has expired)'
                })
            }
        }

        // 3c. Cross-verify item prices AND customization add-on prices from Database (Anti-Tampering Protection)
        const itemIds = cart
            .map((i: any) => i.menuItem?.id || i.menuItemId || i.menu_item_id || i.id)
            .filter((id: any) => typeof id === 'string' && id.length > 10)

        const dbItemMap = new Map<string, any>()
        const dbOptionByIdMap = new Map<string, any>()
        const dbOptionByNameMap = new Map<string, any>()

        if (itemIds.length > 0) {
            const [itemsRes, groupsRes] = await Promise.all([
                supabase
                    .from('menu_items')
                    .select('id, store_id, name_th, name_en, name_zh, price, is_available')
                    .in('id', itemIds)
                    .eq('store_id', storeId),
                supabase
                    .from('customization_groups')
                    .select('id, store_id, customization_options(id, group_id, name_th, name_en, name_zh, extra_price)')
                    .eq('store_id', storeId)
            ])

            if (itemsRes?.data && Array.isArray(itemsRes.data)) {
                itemsRes.data.forEach((di: any) => dbItemMap.set(di.id, di))
            }

            if (groupsRes?.data && Array.isArray(groupsRes.data)) {
                for (const grp of groupsRes.data) {
                    const opts = Array.isArray(grp.customization_options) ? grp.customization_options : []
                    for (const opt of opts) {
                        dbOptionByIdMap.set(opt.id, opt)
                        if (opt.name_th) dbOptionByNameMap.set(`${grp.id}:${opt.name_th.trim().toLowerCase()}`, opt)
                        if (opt.name_en) dbOptionByNameMap.set(`${grp.id}:${opt.name_en.trim().toLowerCase()}`, opt)
                        if (opt.name_zh) dbOptionByNameMap.set(`${grp.id}:${opt.name_zh.trim().toLowerCase()}`, opt)
                        if (opt.name_th) dbOptionByNameMap.set(`any:${opt.name_th.trim().toLowerCase()}`, opt)
                        if (opt.name_en) dbOptionByNameMap.set(`any:${opt.name_en.trim().toLowerCase()}`, opt)
                        if (opt.name_zh) dbOptionByNameMap.set(`any:${opt.name_zh.trim().toLowerCase()}`, opt)
                    }
                }
            }
        }

        // Sanitize each cart item and enforce authentic database prices in Integer Satang
        const sanitizedCart = cart.map((item: any) => {
            const rawQty = Number(item.quantity)
            const quantity = Number.isInteger(rawQty) && rawQty >= 1 && rawQty <= 99 ? rawQty : 1

            const itemId = item.menuItem?.id || item.menuItemId || item.menu_item_id || item.id
            const dbItem = itemId ? dbItemMap.get(itemId) : null

            // Security: Reject ghost items (not found in DB for this store)
            if (!dbItem) {
                throw createError({
                    statusCode: 400,
                    message: `รายการอาหาร "${item.menuItem?.name_th || item.name_th || itemId}" ไม่พบในระบบ`
                })
            }

            // Security: Reject sold-out items
            if (dbItem.is_available === false) {
                throw createError({
                    statusCode: 400,
                    message: `เมนู "${dbItem.name_th}" หมดชั่วคราว ไม่สามารถสั่งได้`
                })
            }

            const baseSatang = toSatang(Math.max(0, Number(dbItem.price || 0)))
            let addonsSatang = 0
            const verifiedAddonNames: string[] = []
            const verifiedSelectedAddons: Record<string, any> = {}

            // Authoritatively resolve every selected add-on against database customization_options
            const rawSelected = item.selectedAddons
            if (rawSelected && typeof rawSelected === 'object') {
                for (const [groupKey, selValue] of Object.entries(rawSelected)) {
                    const selections = Array.isArray(selValue) ? selValue : [selValue]
                    const normalizedSelections: any[] = []

                    for (const sel of selections) {
                        if (!sel) continue
                        let dbOpt: any = null
                        if (typeof sel === 'object') {
                            const optId = (sel as any).id || (sel as any).optionId
                            if (optId && dbOptionByIdMap.has(optId)) {
                                dbOpt = dbOptionByIdMap.get(optId)
                            } else {
                                const candidateName = String((sel as any).name_th || (sel as any).name || (sel as any).name_en || '').trim().toLowerCase()
                                if (candidateName) {
                                    dbOpt = dbOptionByNameMap.get(`${groupKey}:${candidateName}`) || dbOptionByNameMap.get(`any:${candidateName}`)
                                }
                            }
                        } else if (typeof sel === 'string') {
                            const cleanSel = sel.trim().toLowerCase()
                            dbOpt = dbOptionByIdMap.get(sel) || dbOptionByNameMap.get(`${groupKey}:${cleanSel}`) || dbOptionByNameMap.get(`any:${cleanSel}`)
                        }

                        if (!dbOpt) {
                            throw createError({
                                statusCode: 400,
                                message: `ตัวเลือกเสริมในเมนู "${dbItem.name_th}" ไม่ถูกต้องหรือไม่มีในระบบ`
                            })
                        }

                        const extraSatang = toSatang(Math.max(0, Number(dbOpt.extra_price || 0)))
                        addonsSatang += extraSatang
                        const displayAddonName = sanitizeText(dbOpt.name_th || dbOpt.name_en || dbOpt.name_zh || 'ตัวเลือกเสริม', 80)
                        verifiedAddonNames.push(displayAddonName)
                        normalizedSelections.push({
                            id: dbOpt.id,
                            name: displayAddonName,
                            name_th: dbOpt.name_th || '',
                            name_en: dbOpt.name_en || '',
                            name_zh: dbOpt.name_zh || '',
                            price: fromSatang(extraSatang)
                        })
                    }

                    if (normalizedSelections.length === 1) {
                        verifiedSelectedAddons[groupKey] = normalizedSelections[0]
                    } else if (normalizedSelections.length > 1) {
                        verifiedSelectedAddons[groupKey] = normalizedSelections
                    }
                }
            } else if (Array.isArray(item.addonNames) && item.addonNames.length > 0) {
                for (const rawAddonName of item.addonNames) {
                    const cleanLookup = String(rawAddonName || '').trim().toLowerCase()
                    if (!cleanLookup) continue
                    const dbOpt = dbOptionByNameMap.get(`any:${cleanLookup}`)
                    if (!dbOpt) {
                        throw createError({
                            statusCode: 400,
                            message: `ตัวเลือกเสริม "${sanitizeText(rawAddonName, 50)}" ไม่พบในระบบ`
                        })
                    }
                    addonsSatang += toSatang(Math.max(0, Number(dbOpt.extra_price || 0)))
                    verifiedAddonNames.push(sanitizeText(dbOpt.name_th || dbOpt.name_en || rawAddonName, 80))
                }
            }

            const verifiedUnitSatang = baseSatang + addonsSatang
            const verifiedUnitPrice = fromSatang(verifiedUnitSatang)

            const rawSpice = item.spiceLevel !== undefined && item.spiceLevel !== null ? Number(item.spiceLevel) : null
            const normalizedSpice = rawSpice !== null && Number.isInteger(rawSpice) && rawSpice >= 0 && rawSpice <= 4 ? rawSpice : null

            const cleanNote = sanitizeText(item.note, 200)
            const nameTh = sanitizeText(dbItem?.name_th || item.menuItem?.name_th || item.name_th || 'เมนูอาหาร', 100)
            const nameEn = sanitizeText(dbItem?.name_en || item.menuItem?.name_en || item.name_en || '', 100)
            const nameZh = sanitizeText(dbItem?.name_zh || item.menuItem?.name_zh || item.name_zh || '', 100)

            return {
                ...item,
                quantity,
                spiceLevel: normalizedSpice,
                selectedAddons: Object.keys(verifiedSelectedAddons).length > 0 ? verifiedSelectedAddons : {},
                addonNames: verifiedAddonNames,
                unitPrice: verifiedUnitPrice,
                price: verifiedUnitPrice,
                note: cleanNote,
                order_note: cleanOrderNote || undefined,
                name_th: nameTh,
                name_en: nameEn,
                name_zh: nameZh
            }
        })

        // 4. Save to Database (Table `orders` using canonical table_no and items JSONB)
        let order: any = null
        const { data: insertedOrder, error: insertError } = await supabase
            .from('orders')
            .insert({
                store_id: storeId,
                table_no: cleanTableNo,
                items: sanitizedCart,
                status: 'pending',
                line_notified: false
            } as any)
            .select()
            .single() as any

        if (!insertError && insertedOrder) {
            order = insertedOrder
        } else {
            const { data: rpcOrder, error: rpcError } = await supabase.rpc('submit_customer_order', {
                p_store_id: storeId,
                p_table_no: cleanTableNo,
                p_items: sanitizedCart
            })
            if (!rpcError && rpcOrder) {
                order = rpcOrder
            } else {
                console.error('Failed to insert order via table & RPC:', insertError, rpcError)
                throw createError({
                    statusCode: 500,
                    statusMessage: 'Internal Server Error',
                    message: 'Failed to save order: ' + (insertError?.message || rpcError?.message || 'Database insert error')
                })
            }
        }

        // Calculate Grand Total in Integer Satang and Pre-format Items Summary
        let grandTotalSatang = 0
        let itemsSummaryText = ''
        sanitizedCart.forEach((item: any, index: number) => {
            const quantity = item.quantity
            const itemTotalSatang = toSatang(item.unitPrice) * quantity
            const itemTotal = fromSatang(itemTotalSatang)
            grandTotalSatang += itemTotalSatang

            const nameTh = item.name_th
            const nameEn = item.name_en

            itemsSummaryText += `${index + 1}. ${quantity}x ${nameTh}${nameEn ? ` (${nameEn})` : ''}\n`

            if (item.spiceLevel !== undefined && item.spiceLevel !== null && item.spiceLevel !== 0) {
                const spiceMap: Record<number, string> = {
                    1: 'ไม่เผ็ด (Mild)',
                    2: 'เผ็ดน้อย (Low)',
                    3: 'เผ็ดกลาง (Medium)',
                    4: 'เผ็ดมาก (Hot)'
                }
                itemsSummaryText += `   🌶️ ความเผ็ด: ${spiceMap[Number(item.spiceLevel)] || `ระดับ ${item.spiceLevel}`}\n`
            }

            if (item.addonNames && Array.isArray(item.addonNames) && item.addonNames.length > 0) {
                itemsSummaryText += `   ➕ ตัวเลือกเสริม: ${item.addonNames.join(', ')}\n`
            }

            if (item.note && item.note.trim()) {
                itemsSummaryText += `   💬 โน้ต: ${item.note.trim()}\n`
            }

            itemsSummaryText += `   💰 ฿${itemTotal.toLocaleString('th-TH')}\n\n`
        })

        const grandTotal = fromSatang(grandTotalSatang)

        // 5. Send to LINE OA (canonical stores.line_user_id)
        if (store.line_user_id && store.line_user_id.trim()) {
            try {
                const nowThai = new Date().toLocaleString('th-TH', {
                    timeZone: 'Asia/Bangkok',
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                })

                let messageText = `🔔 มีออเดอร์ใหม่เข้า!\n`
                messageText += `📍 โต๊ะ: ${cleanTableNo}\n`
                if (cleanOrderNote) {
                    messageText += `📝 โน้ตจากลูกค้า: ${cleanOrderNote}\n`
                }
                messageText += `⏰ เวลา: ${nowThai} น.\n`
                messageText += `--------------------------------\n`
                messageText += itemsSummaryText
                messageText += `--------------------------------\n`
                messageText += `💵 ยอดรวมทั้งหมด: ฿${grandTotal.toLocaleString('th-TH')}`

                if (messageText.length > 4900) {
                    messageText = messageText.slice(0, 4850) + '\n\n...(มีรายการเพิ่มเติม กรุณาตรวจสอบในระบบ)'
                }

                const pushResult = await sendStoreLinePush({
                    supabase,
                    storeId,
                    toLineUserId: store.line_user_id,
                    centralToken: lineToken,
                    kind: 'order',
                    text: messageText
                })

                if (pushResult.sent) {
                    await (supabase as any)
                        .from('orders')
                        .update({ line_notified: true })
                        .eq('id', order.id)
                }
            } catch (lineError: any) {
                console.warn(`[LINE NOTIFICATION] Delivery note for store ${storeId}:`, lineError?.data?.message || lineError?.message || lineError)
            }
        }

        // 6. Send Offline Web Push Notification to Store Devices (only if WEBHOOK_SECRET is configured)
        if (expectedSecret) {
            try {
                const pushNoteText = cleanOrderNote ? ` (${cleanOrderNote})` : ''
                const fetcher: any = (event as any).$fetch || $fetch
                await fetcher('/api/push/notify', {
                    method: 'POST',
                    body: {
                        storeId,
                        title: `🍜 ออเดอร์ใหม่! โต๊ะ ${cleanTableNo}`,
                        message: `โต๊ะ ${cleanTableNo} สั่ง ${sanitizedCart.length} รายการ (฿${grandTotal.toLocaleString('th-TH')})${pushNoteText}`,
                        orderId: order.id,
                        secret: expectedSecret
                    }
                })
            } catch (pushError: any) {
                console.warn(`[PUSH NOTIFICATION] Delivery note for store ${storeId}:`, pushError?.data?.message || pushError?.message || pushError)
            }
        }

        return {
            success: true,
            orderId: order.id,
            message: 'Order placed successfully.'
        }
    } catch (err: any) {
        console.error('Submit API Error: ', err)
        throw createError({
            statusCode: err.statusCode || 500,
            statusMessage: err.statusMessage || 'Internal Server Error',
            message: err.message || String(err)
        })
    }
})
