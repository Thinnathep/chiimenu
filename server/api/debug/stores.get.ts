import { resolveServerSupabase, resolveAuthenticatedUser, verifyThreeLayerAdmin } from '../../utils/runtimeEnv'

export default defineEventHandler(async (event) => {
    // Enforce strict 3-Layer Admin Access Engine across ALL environments (zero unauthenticated exposure)
    const { supabase, rawUrl, secretKey, anonKey } = await resolveServerSupabase(event)
    const user = await resolveAuthenticatedUser(event, rawUrl, secretKey || anonKey)
    const isAdmin = await verifyThreeLayerAdmin(event, supabase, user)

    if (!user || !isAdmin) {
        throw createError({
            statusCode: 403,
            statusMessage: 'Forbidden',
            message: '3-layer admin authorization required'
        })
    }

    if (!supabase) {
        throw createError({
            statusCode: 500,
            statusMessage: 'Supabase client not initialized'
        })
    }

    const { data: stores, error: storesErr } = await supabase
        .from('stores')
        .select('id, name, slug, line_user_id, plan_status, trial_ends_at')
        .order('created_at', { ascending: false })

    const { data: orders, error: ordersErr } = await supabase
        .from('orders')
        .select('id, store_id, table_no, status, line_notified, created_at, stores(name, slug, line_user_id)')
        .order('created_at', { ascending: false })
        .limit(5)

    return {
        stores,
        recentOrders: orders,
        errors: { storesErr, ordersErr }
    }
})
