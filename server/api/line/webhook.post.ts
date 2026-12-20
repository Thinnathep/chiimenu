import { resolveRuntimeSecret, resolveServerSupabase } from '../../utils/runtimeEnv'

async function verifyLineSignature(rawBody: string, signatureHeader: string, channelSecret: string): Promise<boolean> {
    if (!signatureHeader || !channelSecret) return false
    const encoder = new TextEncoder()
    const key = await crypto.subtle.importKey(
        'raw',
        encoder.encode(channelSecret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    )
    const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody))
    const sigBytes = new Uint8Array(sigBuffer)
    let binary = ''
    for (let i = 0; i < sigBytes.length; i++) {
        binary += String.fromCharCode(sigBytes[i]!)
    }
    const expectedBase64 = btoa(binary)

    if (expectedBase64.length !== signatureHeader.length) return false
    let diff = 0
    for (let i = 0; i < expectedBase64.length; i++) {
        diff |= expectedBase64.charCodeAt(i) ^ signatureHeader.charCodeAt(i)
    }
    return diff === 0
}

export default defineEventHandler(async (event) => {
    const rawBody = (await readRawBody(event, 'utf-8')) || ''
    const signature = getHeader(event, 'x-line-signature') || ''
    const channelSecret = resolveRuntimeSecret(event, 'lineChannelSecret', ['LINE_CHANNEL_SECRET', 'NUXT_LINE_CHANNEL_SECRET'])

    if (!channelSecret) {
        console.error('[LINE WEBHOOK] Missing LINE_CHANNEL_SECRET configuration')
        throw createError({
            statusCode: 503,
            statusMessage: 'Service Unavailable',
            message: 'LINE webhook secret is not configured'
        })
    }

    const isValidSig = await verifyLineSignature(rawBody, signature, channelSecret)
    if (!isValidSig) {
        throw createError({
            statusCode: 401,
            statusMessage: 'Unauthorized',
            message: 'Invalid LINE webhook signature'
        })
    }

    try {
        const body = rawBody ? JSON.parse(rawBody) : {}
        const events = body?.events || []
        const lineToken = resolveRuntimeSecret(event, 'lineChannelAccessToken', ['LINE_CHANNEL_ACCESS_TOKEN', 'NUXT_LINE_CHANNEL_ACCESS_TOKEN'])
        const { supabase } = await resolveServerSupabase(event)

        for (const ev of events) {
            const userId = ev?.source?.userId
            const replyToken = ev?.replyToken

            if (!userId || !replyToken || !lineToken) continue

            if (ev.type === 'message' && ev.message?.type === 'text') {
                const rawText = (ev.message.text || '').trim()

                // Strictly require explicit link prefix ("link <slug>" / "ผูก <slug>" / "ผูกร้าน <slug>" / "connect <slug>")
                const isExplicitLinkCmd = /^(?:link|ผูก|ผูกร้าน|connect)\s+/i.test(rawText)
                const targetSlug = isExplicitLinkCmd
                    ? rawText
                        .replace(/^(?:link|ผูก|ผูกร้าน|connect)\s+/i, '')
                        .replace(/^(?:https?:\/\/[^\/]+)?\/?m\//i, '')
                        .trim()
                        .toLowerCase()
                        .replace(/[^a-z0-9-]/g, '')
                    : ''

                if (isExplicitLinkCmd && targetSlug && supabase) {
                    const { data: storeData, error: findError } = await supabase
                        .from('stores')
                        .select('id, name, slug, line_user_id')
                        .eq('slug', targetSlug)
                        .single()

                    if (storeData && !findError) {
                        // Anti-Hijacking Protection: Only allow linking if line_user_id is currently empty/null (or already linked to this same userId)
                        if (storeData.line_user_id && storeData.line_user_id.trim() && storeData.line_user_id.trim() !== userId) {
                            await replyLineMessage(replyToken, lineToken, [
                                {
                                    type: 'text',
                                    text: `🔒 ไม่สามารถผูกร้านค้าได้\n\nร้าน "${storeData.name}" มีการเชื่อมต่อกับบัญชี LINE อื่นอยู่แล้ว\n\n🛡️ เพื่อความปลอดภัยของข้อมูลออเดอร์ หากคุณเป็นเจ้าของร้าน กรุณาไปที่เมนู "ตั้งค่าร้านค้า" ในระบบ ChiiMenu แล้วกดยกเลิกการผูกเดิมก่อน จึงจะสามารถผูกบัญชีใหม่ได้ค่ะ`
                                }
                            ])
                            continue
                        }

                        // Atomic conditional update: only set line_user_id if still unlinked (or already same userId)
                        const { data: updatedRows } = await supabase
                            .from('stores')
                            .update({ line_user_id: userId, updated_at: new Date().toISOString() })
                            .eq('id', storeData.id)
                            .or(`line_user_id.is.null,line_user_id.eq.,line_user_id.eq.${userId}`)
                            .select('id')

                        if (!updatedRows || updatedRows.length === 0) {
                            await replyLineMessage(replyToken, lineToken, [
                                {
                                    type: 'text',
                                    text: `🔒 ไม่สามารถผูกร้านค้าได้ เนื่องจากร้าน "${storeData.name}" มีการผูกบัญชีไว้แล้ว กรุณายกเลิกจากหน้าตั้งค่าร้านค้าก่อนค่ะ`
                                }
                            ])
                            continue
                        }

                        await replyLineMessage(replyToken, lineToken, [
                            {
                                type: 'text',
                                text: `🎉 เชื่อมต่อสำเร็จ!\n\nร้าน: ${storeData.name} (/m/${storeData.slug})\n\nระบบได้ผูกการแจ้งเตือนกับบัญชี LINE นี้เรียบร้อยแล้ว เมื่อลูกค้าสแกนสั่งอาหาร ออเดอร์จะเด้งเข้าแชทนี้ทันทีค่ะ 🔔`
                            }
                        ])
                        continue
                    } else {
                        await replyLineMessage(replyToken, lineToken, [
                            {
                                type: 'text',
                                text: `⚠️ ไม่พบร้านค้าที่มีลิงก์ "${targetSlug}" ในระบบ ChiiMenu\n\nกรุณาตรวจสอบชื่อลิงก์ร้านของคุณในเมนู "ตั้งค่าร้านค้า" อีกครั้งค่ะ`
                            }
                        ])
                        continue
                    }
                }

                await replyLineMessage(replyToken, lineToken, [
                    {
                        type: 'text',
                        text: `👋 สวัสดีค่ะ! ยินดีต้อนรับสู่ ChiiMenu Alerts 🔔\n\n🆔 LINE User ID ของคุณคือ:\n${userId}\n\n💡 วิธีผูกร้านค้ารับออเดอร์ทันที:\nพิมพ์:\nlink <ลิงก์ร้านของคุณ>\n(เช่น link pataew-padthai)\n\nหรือนำรหัส User ID ด้านบนไปกรอกในหน้า "ตั้งค่าร้านค้า" ในระบบ ChiiMenu ได้เลยค่ะ!`
                    }
                ])
            } else if (ev.type === 'follow') {
                await replyLineMessage(replyToken, lineToken, [
                    {
                        type: 'text',
                        text: `👋 ยินดีต้อนรับสู่ ChiiMenu Alerts 🔔\n\n🆔 LINE User ID ของคุณคือ:\n${userId}\n\n👉 วิธีผูกร้านค้ารับออเดอร์:\nพิมพ์:\nlink <ชื่อลิงก์ร้าน>\n(เช่น link pataew-padthai)\nเพื่อผูกร้านค้าอัตโนมัติได้ทันทีค่ะ!`
                    }
                ])
            }
        }

        return { status: 'ok' }
    } catch (err: any) {
        if (err?.statusCode) throw err
        console.error('[LINE WEBHOOK ERROR]', err)
        throw createError({
            statusCode: 500,
            statusMessage: 'Internal Server Error',
            message: err?.message || 'Webhook processing error'
        })
    }
})

async function replyLineMessage(replyToken: string, channelAccessToken: string, messages: any[]) {
    try {
        await $fetch('https://api.line.me/v2/bot/message/reply', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${channelAccessToken}`
            },
            body: {
                replyToken,
                messages
            }
        })
    } catch (e: any) {
        console.error('[LINE REPLY ERROR]', e?.data || e?.message || e)
    }
}
