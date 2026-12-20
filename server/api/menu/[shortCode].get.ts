import { resolveServerSupabase } from '../../utils/runtimeEnv'

const PUBLIC_STORE_COLUMNS = [
    'id',
    'name',
    'name_en',
    'name_zh',
    'slug',
    'description',
    'description_en',
    'description_zh',
    'address',
    'address_en',
    'address_zh',
    'phone',
    'logo_url',
    'cover_url',
    'default_language',
    'is_active',
    'trial_ends_at'
].join(', ')

export default defineEventHandler(async (event) => {
    const shortCode = getRouterParam(event, 'shortCode')

    if (!shortCode) {
        throw createError({
            statusCode: 400,
            statusMessage: 'Missing short code'
        })
    }

    const { supabase } = await resolveServerSupabase(event)

    if (!supabase) {
        throw createError({
            statusCode: 500,
            statusMessage: 'Supabase service client initialization failed'
        })
    }

    let targetStoreId: string | null = null
    let qrData: any = null

    // 1a. Try to match from qr_codes table (short_code)
    const { data: qrMatch } = await supabase
        .from('qr_codes')
        .select('store_id, id, table_identifier, label, short_code')
        .eq('short_code', shortCode)
        .eq('is_active', true)
        .maybeSingle()

    if (qrMatch?.store_id) {
        targetStoreId = qrMatch.store_id
        qrData = qrMatch
    } else {
        // 1b. Fallback: Try by store slug
        const { data: storeBySlug } = await supabase
            .from('stores')
            .select('id, is_active')
            .eq('slug', shortCode)
            .maybeSingle()

        if (storeBySlug?.id) {
            targetStoreId = storeBySlug.id
        } else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(shortCode)) {
            // 1c. Fallback: Try by store UUID directly
            const { data: storeById } = await supabase
                .from('stores')
                .select('id, is_active')
                .eq('id', shortCode)
                .maybeSingle()

            if (storeById?.id) {
                targetStoreId = storeById.id
            }
        }
    }

    if (!targetStoreId) {
        return {
            notFound: true,
            message: 'Store not found'
        }
    }

    // 2. Fetch Store public fields first (never leak owner_id, line_user_id, or internal flags)
    const { data: rawStoreData } = await supabase
        .from('stores')
        .select(PUBLIC_STORE_COLUMNS)
        .eq('id', targetStoreId)
        .single()

    if (!rawStoreData) {
        return {
            notFound: true,
            message: 'Store details not found'
        }
    }

    const isStoreClosed = rawStoreData.is_active === false
    let isStoreLocked = false

    if (rawStoreData.trial_ends_at) {
        const GRACE_PERIOD_MS = 3 * 24 * 60 * 60 * 1000 // 3 days (72 hours)
        const planEnd = new Date(rawStoreData.trial_ends_at).getTime()
        if (planEnd + GRACE_PERIOD_MS < Date.now()) {
            isStoreLocked = true
        }
    }

    // Strip internal trial_ends_at before returning to unauthenticated tourist client
    const { trial_ends_at: _omitTrialEndsAt, ...publicStore } = rawStoreData as any

    // Do not return full menu catalog if store is closed or expired beyond 3-day grace
    if (isStoreClosed || isStoreLocked) {
        return {
            success: true,
            store: publicStore,
            categories: [],
            menuItems: [],
            qrData,
            isStoreClosed,
            isStoreLocked
        }
    }

    // 3. Fetch Active Categories and Available Menu Items in parallel
    const [catRes, itemRes] = await Promise.all([
        supabase
            .from('menu_categories')
            .select('*')
            .eq('store_id', targetStoreId)
            .eq('is_active', true)
            .order('sort_order'),
        supabase
            .from('menu_items')
            .select(`
                *,
                menu_item_allergens (
                    allergens (*)
                ),
                menu_item_customizations (
                    customization_groups (
                        *,
                        customization_options (*)
                    )
                )
            `)
            .eq('store_id', targetStoreId)
            .eq('is_available', true)
            .order('sort_order')
    ])

    return {
        success: true,
        store: publicStore,
        categories: catRes.data || [],
        menuItems: itemRes.data || [],
        qrData,
        isStoreClosed,
        isStoreLocked
    }
})
