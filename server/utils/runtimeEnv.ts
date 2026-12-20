import type { H3Event } from 'h3'
import { serverSupabaseServiceRole, serverSupabaseClient, serverSupabaseUser } from '#supabase/server'
import { createClient } from '@supabase/supabase-js'

export function getCloudflareEnv(event: H3Event): Record<string, any> {
  return (event.context as any)?.cloudflare?.env || {}
}

export function resolveRuntimeSecret(event: H3Event, configKey: string, envKeys: string[], fallback = ''): string {
  const config = useRuntimeConfig(event) as Record<string, any>
  const cfEnv = getCloudflareEnv(event)

  const directVal = config?.[configKey]
  if (typeof directVal === 'string' && directVal.trim()) {
    return directVal.trim()
  }

  const pubVal = config?.public?.[configKey]
  if (typeof pubVal === 'string' && pubVal.trim()) {
    return pubVal.trim()
  }

  for (const key of envKeys) {
    const cfVal = cfEnv?.[key]
    if (typeof cfVal === 'string' && cfVal.trim()) {
      return cfVal.trim()
    }
    if (typeof process !== 'undefined' && process.env?.[key]?.trim()) {
      return process.env[key]!.trim()
    }
  }

  return fallback
}

export async function resolveServerSupabase(event: H3Event): Promise<{
  supabase: any
  rawUrl: string
  secretKey: string
  anonKey: string
}> {
  const config = useRuntimeConfig(event) as Record<string, any>
  const rawUrl =
    resolveRuntimeSecret(event, 'supabaseUrl', ['SUPABASE_URL', 'NUXT_PUBLIC_SUPABASE_URL']) ||
    String(config?.public?.supabase?.url || '').trim()

  const secretKey =
    resolveRuntimeSecret(event, 'supabaseServiceKey', [
      'SUPABASE_SERVICE_KEY',
      'NUXT_SUPABASE_SERVICE_KEY',
      'NUXT_SUPABASE_SECRET_KEY',
      'SUPABASE_SECRET_KEY'
    ]) || String(config?.supabase?.serviceKey || config?.supabase?.secretKey || '').trim()

  const anonKey =
    resolveRuntimeSecret(event, 'supabaseKey', ['SUPABASE_KEY', 'NUXT_PUBLIC_SUPABASE_KEY']) ||
    String(config?.public?.supabase?.key || '').trim()

  let supabase: any = null
  if (rawUrl && secretKey) {
    supabase = createClient(rawUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  } else if (rawUrl && anonKey) {
    supabase = createClient(rawUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  } else {
    try {
      supabase = await serverSupabaseServiceRole(event)
    } catch {
      supabase = await serverSupabaseClient(event)
    }
  }

  return { supabase, rawUrl, secretKey, anonKey }
}

export async function resolveAuthenticatedUser(event: H3Event, rawUrl?: string, key?: string): Promise<any | null> {
  let user: any = null
  try {
    user = await serverSupabaseUser(event)
  } catch {
    // Fallback to Authorization Bearer token below
  }

  if (!user) {
    const authHeader = getHeader(event, 'authorization')
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim()
      if (token && rawUrl && key) {
        try {
          const tokenClient = createClient(rawUrl, key, {
            auth: { persistSession: false, autoRefreshToken: false }
          })
          const { data } = await tokenClient.auth.getUser(token)
          if (data?.user) {
            user = data.user
          }
        } catch {
          // Ignore invalid token
        }
      }
    }
  }

  return user
}

/**
 * Enforces the 3-Layer Admin Access Engine defined in AGENTS.md §3.1 (strict AND logic):
 * Layer 1: User email exists in ADMIN_EMAILS runtime config
 * Layer 2: User UUID exists in public.admins
 * Layer 3: User profile has role === 'admin' in public.profiles
 */
export async function verifyThreeLayerAdmin(
  event: H3Event,
  supabase: any,
  user: { id?: string; email?: string } | null
): Promise<boolean> {
  if (!user?.id || !user?.email || !supabase) {
    return false
  }

  const adminEmailsRaw = resolveRuntimeSecret(event, 'adminEmails', ['ADMIN_EMAILS', 'NUXT_PUBLIC_ADMIN_EMAILS'])
  const adminEmails = adminEmailsRaw
    .split(',')
    .map((e: string) => e.trim().toLowerCase())
    .filter(Boolean)

  // Layer 1: Env Whitelist
  const layer1Pass = adminEmails.includes(user.email.toLowerCase())
  if (!layer1Pass) return false

  try {
    const [adminRes, profileRes] = await Promise.all([
      supabase.from('admins').select('id').eq('id', user.id).maybeSingle(),
      supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
    ])

    // Layer 2: public.admins UUID match
    const layer2Pass = Boolean(adminRes?.data?.id)
    // Layer 3: public.profiles.role === 'admin'
    const layer3Pass = profileRes?.data?.role === 'admin'

    return layer1Pass && layer2Pass && layer3Pass
  } catch {
    return false
  }
}

export function toSatang(baht: number): number {
  return Math.round(Number(baht || 0) * 100)
}

export function fromSatang(satang: number): number {
  return Math.round(satang) / 100
}
