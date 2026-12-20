export interface CookieCategories {
  necessary: boolean
  analytics: boolean
  marketing: boolean
}

export interface CookieConsentData {
  categories: CookieCategories
  version: string
  timestamp: string
}

export const CONSENT_COOKIE_NAME = 'cookie_consent'
export const CURRENT_CONSENT_VERSION = '1.0.0'
export const CONSENT_COOKIE_MAX_AGE = 60 * 60 * 24 * 180 // 6 months (180 days) in seconds

export const useCookieConsent = () => {
  const cookie = useCookie<CookieConsentData | null>(CONSENT_COOKIE_NAME, {
    maxAge: CONSENT_COOKIE_MAX_AGE,
    sameSite: 'lax',
    secure: process.client ? window.location.protocol === 'https:' : true,
    path: '/'
  })

  // Local state for UI controls
  const showCustomize = useState<boolean>('cookie_consent_show_customize', () => false)
  const isLoaded = useState<boolean>('cookie_consent_is_loaded', () => false)

  // Validate stored cookie data
  const isValidConsent = computed(() => {
    if (!cookie.value) return false
    return (
      cookie.value.version === CURRENT_CONSENT_VERSION &&
      typeof cookie.value.categories?.necessary === 'boolean' &&
      typeof cookie.value.categories?.analytics === 'boolean' &&
      typeof cookie.value.categories?.marketing === 'boolean'
    )
  })

  // Show banner only on first visit, when consent version changes, or when customize panel is opened
  const showBanner = computed(() => {
    if (!isLoaded.value) return false
    if (showCustomize.value) return true
    return !isValidConsent.value
  })

  const currentConsent = computed<CookieConsentData>(() => {
    if (isValidConsent.value && cookie.value) {
      return cookie.value
    }
    return {
      categories: {
        necessary: true,
        analytics: false,
        marketing: false
      },
      version: CURRENT_CONSENT_VERSION,
      timestamp: ''
    }
  })

  const dispatchConsentEvent = (data: CookieConsentData) => {
    if (process.client) {
      window.dispatchEvent(
        new CustomEvent('cookie_consent_updated', {
          detail: data
        })
      )
    }
  }

  const saveConsent = (categories: { analytics: boolean; marketing: boolean }) => {
    const payload: CookieConsentData = {
      categories: {
        necessary: true,
        analytics: Boolean(categories.analytics),
        marketing: Boolean(categories.marketing)
      },
      version: CURRENT_CONSENT_VERSION,
      timestamp: new Date().toISOString()
    }
    cookie.value = payload
    showCustomize.value = false
    dispatchConsentEvent(payload)
  }

  const acceptAll = () => {
    saveConsent({ analytics: true, marketing: true })
  }

  const rejectNonEssential = () => {
    saveConsent({ analytics: false, marketing: false })
  }

  const openSettings = () => {
    showCustomize.value = true
  }

  const closeSettings = () => {
    showCustomize.value = false
  }

  const hasConsent = (category: keyof CookieCategories): boolean => {
    if (category === 'necessary') return true
    return Boolean(currentConsent.value.categories[category])
  }

  /**
   * Helper to execute a callback or dynamically load scripts only when the category has been consented.
   */
  const onConsent = (category: keyof CookieCategories, callback: () => void) => {
    if (hasConsent(category)) {
      callback()
      return
    }
    if (process.client) {
      const handler = (event: Event) => {
        const customEvent = event as CustomEvent<CookieConsentData>
        if (customEvent.detail?.categories?.[category]) {
          callback()
          window.removeEventListener('cookie_consent_updated', handler)
        }
      }
      window.addEventListener('cookie_consent_updated', handler)
    }
  }

  /**
   * Dynamic script loader that enforces category consent before injecting the script.
   */
  const loadConsentedScript = (
    category: 'analytics' | 'marketing',
    src: string,
    id?: string,
    attrs: Record<string, string> = {}
  ) => {
    onConsent(category, () => {
      if (!process.client) return
      if (id && document.getElementById(id)) return
      const script = document.createElement('script')
      if (id) script.id = id
      script.src = src
      script.async = true
      Object.entries(attrs).forEach(([k, v]) => script.setAttribute(k, v))
      document.head.appendChild(script)
    })
  }

  onMounted(() => {
    isLoaded.value = true
    if (isValidConsent.value && cookie.value) {
      dispatchConsentEvent(cookie.value)
    }
  })

  return {
    showBanner,
    showCustomize,
    isLoaded,
    currentConsent,
    acceptAll,
    rejectNonEssential,
    saveConsent,
    openSettings,
    closeSettings,
    hasConsent,
    onConsent,
    loadConsentedScript
  }
}
