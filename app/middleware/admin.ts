export default defineNuxtRouteMiddleware(async () => {
  const client = useSupabaseClient()
  const config = useRuntimeConfig()

  const { data: authData } = await client.auth.getUser()
  const user = authData?.user

  if (!user?.id || !user?.email) {
    return navigateTo('/login')
  }

  // Layer 1: Check ADMIN_EMAILS whitelist from runtimeConfig
  const adminEmails = (config.public?.adminEmails || '')
    .split(',')
    .map((e: string) => e.trim().toLowerCase())
    .filter(Boolean)

  const layer1EmailMatch = adminEmails.includes(user.email.toLowerCase())
  if (!layer1EmailMatch) {
    return navigateTo('/')
  }

  // Layer 2 & Layer 3: Must pass BOTH public.admins AND public.profiles.role === 'admin'
  try {
    const [adminRes, profileRes] = await Promise.all([
      client.from('admins').select('id').eq('id', user.id).maybeSingle(),
      client.from('profiles').select('role').eq('id', user.id).maybeSingle()
    ])

    const layer2AdminsTable = Boolean((adminRes.data as any)?.id)
    const layer3ProfileRole = (profileRes.data as any)?.role === 'admin'

    if (layer1EmailMatch && layer2AdminsTable && layer3ProfileRole) {
      return // Strictly verified across all 3 layers!
    }
  } catch (e) {
    console.warn('[Admin Middleware] Error verifying 3-layer admin status:', e)
  }

  // Failed one or more admin security layers -> Redirect to home
  return navigateTo('/')
})
