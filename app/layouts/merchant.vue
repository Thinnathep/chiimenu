<script setup lang="ts">
import { 
  LayoutDashboard, 
  ClipboardList, 
  QrCode, 
  Utensils, 
  BarChart3, 
  Store, 
  CreditCard, 
  BookOpen, 
  ShieldCheck, 
  Menu, 
  X, 
  ChevronDown, 
  ChevronLeft,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut, 
  User,
  Smartphone
} from 'lucide-vue-next'

const user = useSupabaseUser()
const client = useSupabaseClient()
const router = useRouter()
const config = useRuntimeConfig()

const { locale, locales, setLocale } = useI18n()
const mobileMenuOpen = ref(false)
const isUserDropdownOpen = ref(false)
const isCollapsed = ref(false)

const { store, isAdmin, loading, fetchStore, clearStore } = useCurrentStore()
const { openSettings: openCookieSettings } = useCookieConsent()

// ── Order Notification & PWA ────────────────────────────────────────────────
const {
  soundEnabled,
  notificationPermission,
  isSubscribed,
  showInstallBanner,
  toggleSound,
  subscribeToWebPush,
  stopRealtimeListener,
  openInstallModal,
  dismissInstallBanner,
  initialize: initNotifications
} = useOrderNotification()

onMounted(async () => {
  // Load persisted sidebar state from localStorage
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('merchant_sidebar_collapsed')
    if (saved !== null) {
      isCollapsed.value = saved === 'true'
    }
  }
  await fetchStore()
  // Initialize push notifications & PWA after store is loaded
  await nextTick()
  await initNotifications()
})

onUnmounted(() => {
  stopRealtimeListener()
})

const toggleSidebar = () => {
  isCollapsed.value = !isCollapsed.value
  if (typeof window !== 'undefined') {
    localStorage.setItem('merchant_sidebar_collapsed', String(isCollapsed.value))
  }
}

const daysRemaining = computed(() => {
  if (!store.value?.trial_ends_at) return 0
  const trialEnd = new Date(store.value.trial_ends_at).getTime()
  const now = new Date().getTime()
  return Math.ceil((trialEnd - now) / (1000 * 60 * 60 * 24))
})

const GRACE_PERIOD_MS = 3 * 24 * 60 * 60 * 1000 // 3 days (72 hours)

// In Grace Period: plan expired, but within 72 hrs grace buffer
const isInGracePeriod = computed(() => {
  if (!store.value?.trial_ends_at) return false
  const end = new Date(store.value.trial_ends_at).getTime()
  const now = Date.now()
  return now >= end && now < (end + GRACE_PERIOD_MS)
})

// Grace Period hours remaining
const graceHoursRemaining = computed(() => {
  if (!store.value?.trial_ends_at) return 0
  const end = new Date(store.value.trial_ends_at).getTime()
  const graceEnd = end + GRACE_PERIOD_MS
  const diff = graceEnd - Date.now()
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60)))
})

// Fully locked: plan expired AND 3-day grace period exceeded
const isTrialExpired = computed(() => {
  if (!store.value?.trial_ends_at) return false
  const end = new Date(store.value.trial_ends_at).getTime()
  return (end + GRACE_PERIOD_MS) < Date.now()
})

const logout = async () => {
  const swal = useAlert()
  const result = await swal.fire({
    title: (useNuxtApp().$i18n.t('confirm_logout_title') as string) || 'ยืนยันการออกจากระบบ',
    text: (useNuxtApp().$i18n.t('confirm_logout_text') as string) || 'คุณต้องการออกจากระบบ ChiiMenu ใช่หรือไม่?',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#e11d48',
    cancelButtonColor: '#64748b',
    confirmButtonText: (useNuxtApp().$i18n.t('btn_logout_confirm') as string) || 'ออกจากระบบ',
    cancelButtonText: (useNuxtApp().$i18n.t('btn_cancel') as string) || 'ยกเลิก'
  })

  if (!result.isConfirmed) return

  clearStore()
  await client.auth.signOut()
  router.push('/login')
}

const route = useRoute()
const isBillingPage = computed(() => route.path.includes('/merchant/billing'))

const handleLocaleChange = (e: Event) => {
  const target = e.target as HTMLSelectElement
  if (target) {
    setLocale(target.value as any)
  }
}
</script>

<template>
  <div class="flex h-screen overflow-hidden bg-muted/20">
    
    <!-- DESKTOP SIDEBAR (Collapsible & Persistent) -->
    <aside 
      class="hidden md:flex flex-col border-r bg-card z-20 shrink-0 transition-all duration-300 ease-in-out relative"
      :class="isCollapsed ? 'w-[72px]' : 'w-64'"
    >
      <!-- Sidebar Header (Logo & Toggle Button) -->
      <div 
        class="h-16 flex items-center border-b shrink-0 transition-all duration-300"
        :class="isCollapsed ? 'justify-center px-2' : 'justify-between px-5'"
      >
        <NuxtLink to="/merchant/dashboard" class="flex items-center gap-2.5 group overflow-hidden">
          <img src="/logo-icon.png" alt="ChiiMenu" class="w-8 h-8 rounded-xl object-contain shadow-xs shrink-0 group-hover:scale-105 transition-transform">
          <span 
            v-show="!isCollapsed" 
            class="text-xl font-black tracking-tight text-foreground whitespace-nowrap transition-opacity duration-200"
          >
            ChiiMenu
          </span>
        </NuxtLink>

        <!-- Toggle Collapse Button -->
        <button 
          type="button"
          @click="toggleSidebar"
          class="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
          :class="isCollapsed ? 'absolute -right-3 top-5 bg-card border shadow-xs z-30 rounded-full w-6 h-6 flex items-center justify-center p-0' : ''"
          :title="isCollapsed ? 'ขยายแถบเมนู (Expand Sidebar)' : 'ย่อแถบเมนู (Collapse Sidebar)'"
        >
          <ChevronRight v-if="isCollapsed" class="w-3.5 h-3.5" />
          <PanelLeftClose v-else class="w-4 h-4" />
        </button>
      </div>

      <!-- Navigation Links Container -->
      <nav class="flex-1 overflow-y-auto py-3 space-y-4 overflow-x-hidden">
        
        <!-- Group 1: Operations (การขาย & หน้าร้าน) -->
        <div class="space-y-0.5">
          <div 
            v-if="!isCollapsed" 
            class="px-5 pb-1.5 text-[10px] font-bold tracking-wider text-muted-foreground/60 uppercase truncate"
          >
            {{ $t('nav_section_ops') }}
          </div>
          <div v-else class="my-1.5 mx-3 border-t border-border/40"></div>

          <!-- Dashboard -->
          <NuxtLink 
            v-if="!isTrialExpired" 
            to="/merchant/dashboard" 
            class="flex items-center text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent group" 
            :class="isCollapsed ? 'justify-center px-0 py-2.5 mx-2 rounded-xl border-l-0' : 'px-5 py-2.5 gap-3'"
            active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            :title="isCollapsed ? $t('nav_dashboard') : undefined"
          >
            <LayoutDashboard class="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" />
            <span v-show="!isCollapsed" class="whitespace-nowrap">{{ $t('nav_dashboard') }}</span>
          </NuxtLink>

          <!-- Orders -->
          <NuxtLink 
            v-if="!isTrialExpired" 
            to="/merchant/orders" 
            class="flex items-center text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent group" 
            :class="isCollapsed ? 'justify-center px-0 py-2.5 mx-2 rounded-xl border-l-0' : 'px-5 py-2.5 gap-3'"
            active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            :title="isCollapsed ? $t('nav_orders') : undefined"
          >
            <ClipboardList class="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" />
            <span v-show="!isCollapsed" class="whitespace-nowrap">{{ $t('nav_orders') }}</span>
          </NuxtLink>

          <!-- QR Codes -->
          <NuxtLink 
            v-if="!isTrialExpired" 
            to="/merchant/qr" 
            class="flex items-center text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent group" 
            :class="isCollapsed ? 'justify-center px-0 py-2.5 mx-2 rounded-xl border-l-0' : 'px-5 py-2.5 gap-3'"
            active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            :title="isCollapsed ? $t('nav_qr_codes') : undefined"
          >
            <QrCode class="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" />
            <span v-show="!isCollapsed" class="whitespace-nowrap">{{ $t('nav_qr_codes') }}</span>
          </NuxtLink>
        </div>

        <!-- Group 2: Menu & Items (เมนูอาหาร) -->
        <div class="space-y-0.5">
          <div 
            v-if="!isCollapsed" 
            class="px-5 pb-1.5 text-[10px] font-bold tracking-wider text-muted-foreground/60 uppercase truncate"
          >
            {{ $t('nav_section_menu') }}
          </div>
          <div v-else class="my-1.5 mx-3 border-t border-border/40"></div>

          <!-- Menu Management -->
          <NuxtLink 
            v-if="!isTrialExpired" 
            to="/merchant/menu" 
            class="flex items-center text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent group" 
            :class="isCollapsed ? 'justify-center px-0 py-2.5 mx-2 rounded-xl border-l-0' : 'px-5 py-2.5 gap-3'"
            active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            :title="isCollapsed ? $t('nav_menu_manage') : undefined"
          >
            <Utensils class="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" />
            <span v-show="!isCollapsed" class="whitespace-nowrap">{{ $t('nav_menu_manage') }}</span>
          </NuxtLink>
        </div>

        <!-- Group 3: Analytics & BI (รายงาน & สถิติ) -->
        <div class="space-y-0.5">
          <div 
            v-if="!isCollapsed" 
            class="px-5 pb-1.5 text-[10px] font-bold tracking-wider text-muted-foreground/60 uppercase truncate"
          >
            {{ $t('nav_section_analytics') }}
          </div>
          <div v-else class="my-1.5 mx-3 border-t border-border/40"></div>

          <!-- Sales Analytics -->
          <NuxtLink 
            v-if="!isTrialExpired" 
            to="/merchant/analytics" 
            class="flex items-center text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent group" 
            :class="isCollapsed ? 'justify-center px-0 py-2.5 mx-2 rounded-xl border-l-0' : 'px-5 py-2.5 gap-3'"
            active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            :title="isCollapsed ? $t('nav_analytics') : undefined"
          >
            <BarChart3 class="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" />
            <span v-show="!isCollapsed" class="whitespace-nowrap">{{ $t('nav_analytics') }}</span>
          </NuxtLink>
        </div>

        <!-- Group 4: Settings & Plans (ตั้งค่า & บัญชี) -->
        <div class="space-y-0.5">
          <div 
            v-if="!isCollapsed" 
            class="px-5 pb-1.5 text-[10px] font-bold tracking-wider text-muted-foreground/60 uppercase truncate"
          >
            {{ $t('nav_section_settings') }}
          </div>
          <div v-else class="my-1.5 mx-3 border-t border-border/40"></div>

          <!-- Store Settings -->
          <NuxtLink 
            v-if="!isTrialExpired" 
            to="/merchant/store/settings" 
            class="flex items-center text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent group" 
            :class="isCollapsed ? 'justify-center px-0 py-2.5 mx-2 rounded-xl border-l-0' : 'px-5 py-2.5 gap-3'"
            active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            :title="isCollapsed ? $t('nav_store_settings') : undefined"
          >
            <Store class="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" />
            <span v-show="!isCollapsed" class="whitespace-nowrap">{{ $t('nav_store_settings') }}</span>
          </NuxtLink>

          <!-- Billing & Plans -->
          <NuxtLink 
            to="/merchant/billing" 
            class="flex items-center text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent group" 
            :class="isCollapsed ? 'justify-center px-0 py-2.5 mx-2 rounded-xl border-l-0' : 'px-5 py-2.5 gap-3'"
            active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            :title="isCollapsed ? $t('nav_billing') : undefined"
          >
            <CreditCard class="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" />
            <span v-show="!isCollapsed" class="whitespace-nowrap">{{ $t('nav_billing') }}</span>
          </NuxtLink>

          <!-- Merchant Guide -->
          <NuxtLink 
            to="/merchant/guide" 
            class="flex items-center text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent group" 
            :class="isCollapsed ? 'justify-center px-0 py-2.5 mx-2 rounded-xl border-l-0' : 'px-5 py-2.5 gap-3'"
            active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            :title="isCollapsed ? $t('nav_guide') : undefined"
          >
            <BookOpen class="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" />
            <span v-show="!isCollapsed" class="whitespace-nowrap">{{ $t('nav_guide') }}</span>
          </NuxtLink>
        </div>

        <!-- Group 5: Super Admin (if isAdmin) -->
        <div v-if="isAdmin" class="space-y-0.5 pt-1">
          <div 
            v-if="!isCollapsed" 
            class="px-5 pb-1.5 text-[10px] font-bold tracking-wider text-orange-600/70 uppercase truncate"
          >
            {{ $t('nav_section_admin') }}
          </div>
          <div v-else class="my-1.5 mx-3 border-t border-orange-500/20"></div>

          <NuxtLink 
            to="/admin/stores" 
            class="flex items-center text-sm font-bold text-orange-600 hover:bg-orange-500/10 hover:text-orange-700 transition-all rounded-r-2xl border-l-4 border-transparent group" 
            :class="isCollapsed ? 'justify-center px-0 py-2.5 mx-2 rounded-xl border-l-0' : 'px-5 py-2.5 gap-3'"
            active-class="!border-orange-600 !bg-orange-500/15 !text-orange-700"
            :title="isCollapsed ? $t('nav_admin') : undefined"
          >
            <ShieldCheck class="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" />
            <span v-show="!isCollapsed" class="whitespace-nowrap">{{ $t('nav_admin') }}</span>
          </NuxtLink>
        </div>

      </nav>

      <!-- Sidebar Footer (Version & Release Info) -->
      <div 
        class="border-t border-border bg-muted/10 shrink-0 transition-all duration-300"
        :class="isCollapsed ? 'p-2 text-center' : 'p-4'"
      >
        <div v-if="!isCollapsed" class="flex items-center justify-between text-[11px]">
          <span class="font-bold text-foreground truncate">ChiiMenu</span>
          <span class="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-mono font-bold text-[10px]">v1.2</span>
        </div>
        <span v-else class="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary font-mono font-bold text-[9px] inline-block">
          v1.2
        </span>
      </div>
    </aside>

    <!-- MAIN CONTENT AREA -->
    <div class="flex-1 flex flex-col min-w-0 overflow-hidden">
      
      <!-- Top Header (Desktop & Mobile) -->
      <header class="h-16 flex items-center justify-between border-b bg-card px-4 sm:px-6 shrink-0 z-10">
        <div class="flex items-center gap-2">
          <!-- Mobile Hamburger Toggle Button -->
          <button 
            @click="mobileMenuOpen = true" 
            class="md:hidden text-muted-foreground hover:text-foreground p-2 -ml-2 rounded-xl hover:bg-muted transition-colors cursor-pointer"
            title="Open Menu"
          >
            <Menu class="w-6 h-6" />
          </button>

          <!-- Mobile Brand Logo -->
          <NuxtLink to="/merchant/dashboard" class="md:hidden flex items-center gap-2">
            <img src="/logo-icon.png" alt="ChiiMenu" class="w-7 h-7 rounded-xl object-contain shadow-xs">
            <span class="text-lg font-bold tracking-tight text-foreground">ChiiMenu</span>
          </NuxtLink>
        </div>
        
        <!-- Right Header Items: Language Switcher & Account Menu -->
        <div class="flex items-center gap-3 ml-auto">
          <!-- Language Selector -->
          <select 
            v-model="locale" 
            @change="handleLocaleChange"
            class="bg-transparent border border-border rounded-xl text-xs font-semibold px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-primary text-foreground cursor-pointer"
          >
            <option v-for="l in locales" :key="l.code" :value="l.code">
              {{ l.name }}
            </option>
          </select>

          <!-- User Dropdown Menu -->
          <div class="relative ml-1">
            <button 
              @click="isUserDropdownOpen = !isUserDropdownOpen" 
              class="flex items-center max-w-xs text-xs font-semibold bg-muted/50 rounded-xl focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary px-3 py-1.5 transition-colors hover:bg-muted border cursor-pointer"
            >
              <span class="sr-only">Open user menu</span>
              <span class="text-xs font-semibold text-foreground mr-1">จัดการบัญชี</span>
              <ChevronDown class="w-3.5 h-3.5 text-muted-foreground" />
            </button>
            
            <div v-if="isUserDropdownOpen" @click="isUserDropdownOpen = false" class="fixed inset-0 z-40"></div>
            
            <div v-if="isUserDropdownOpen" class="origin-top-right absolute right-0 mt-2 w-48 rounded-2xl shadow-lg bg-card ring-1 ring-black/5 divide-y divide-border z-50 overflow-hidden border border-border">
              <div class="py-1">
                <NuxtLink to="/merchant/profile" @click="isUserDropdownOpen = false" class="flex items-center gap-2 px-4 py-2.5 text-sm text-foreground hover:bg-muted transition-colors">
                  <User class="w-4 h-4 text-muted-foreground" />
                  <span>โปรไฟล์ส่วนตัว</span>
                </NuxtLink>
              </div>
              <div class="py-1">
                <button @click="logout" class="flex items-center gap-2 w-full text-left px-4 py-2.5 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors cursor-pointer">
                  <LogOut class="w-4 h-4" />
                  <span>ออกจากระบบ</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <!-- PWA Install Banner -->
      <Transition enter-active-class="transition ease-out duration-300" enter-from-class="-translate-y-full opacity-0" enter-to-class="translate-y-0 opacity-100" leave-active-class="transition ease-in duration-200" leave-from-class="translate-y-0 opacity-100" leave-to-class="-translate-y-full opacity-0">
        <div
          v-if="showInstallBanner"
          class="bg-gradient-to-r from-primary to-rose-600 text-white px-4 py-2.5 flex items-center justify-between gap-3 shrink-0"
        >
          <div class="flex items-center gap-2.5">
            <Smartphone class="w-4 h-4 shrink-0" />
            <div>
              <p class="text-xs font-bold">ติดตั้งแอป ChiiMenu บนหน้าจอหลัก</p>
              <p class="text-[11px] text-white/85">กดเข้าใช้งานได้ทันที รับแจ้งเตือนออเดอร์ไวขึ้น</p>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button @click="openInstallModal()" class="bg-white text-primary text-xs font-bold px-3 py-1.5 rounded-xl hover:bg-white/90 transition-colors cursor-pointer shadow-xs">
              ติดตั้ง
            </button>
            <button @click="dismissInstallBanner" class="text-white/70 hover:text-white p-1 cursor-pointer">
              <X class="w-4 h-4" />
            </button>
          </div>
        </div>
      </Transition>

      <!-- Scrollable Main Content Container -->
      <main class="flex-1 overflow-y-auto bg-muted/20 pb-8">
        <div class="p-4 sm:p-6 lg:p-8 w-full max-w-[1600px] mx-auto">
          
          <!-- Loading State -->
          <div v-if="loading" class="flex justify-center items-center py-20">
            <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
          </div>
          
          <!-- Trial Expired Lock Screen -->
          <div v-else-if="isTrialExpired && !isBillingPage" class="max-w-xl mx-auto bg-card rounded-3xl shadow-lg border-2 overflow-hidden text-center mt-8" :class="!store?.has_used_first_time_promo ? 'border-rose-300' : 'border-red-200'">
            <div :class="!store?.has_used_first_time_promo ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white p-6 sm:p-8' : 'bg-red-500 text-white p-6'">
              <div v-if="!store?.has_used_first_time_promo" class="inline-block bg-white text-rose-600 font-bold px-3 py-1 rounded-full text-xs sm:text-sm mb-3 shadow-sm">🔥 สิทธิพิเศษต่ออายุครั้งแรก ลด 50%</div>
              <h2 class="font-black text-2xl sm:text-3xl">
                {{ !store?.has_used_first_time_promo ? 'สิทธิ์ทดลองใช้ครบกำหนดแล้ว' : 'แพ็กเกจร้านค้าหมดอายุแล้ว' }}
              </h2>
              <p class="mt-2 text-white/90 text-sm sm:text-base" v-if="!store?.has_used_first_time_promo">
                สแกน PromptPay ต่ออายุอัตโนมัติใน 3 วินาที เปิดรับออเดอร์ต่อได้ทันที
              </p>
              <p class="mt-2 text-red-100 text-sm" v-else>
                ต่ออายุอัตโนมัติผ่าน PromptPay QR เพื่อเปิดรับออเดอร์ต่อเนื่องทันที
              </p>
            </div>

            <div class="p-6 sm:p-8">
              <NuxtLink to="/merchant/billing" class="inline-flex items-center justify-center gap-2 w-full py-3.5 bg-primary text-primary-foreground font-bold text-base sm:text-lg rounded-2xl shadow-md hover:bg-primary/90 transition-all cursor-pointer">
                <span>เลือกแพ็กเกจ & ต่ออายุทันที</span>
                <span class="text-xl">→</span>
              </NuxtLink>
            </div>
          </div>

          <!-- Normal Page Content Area -->
          <div v-else class="space-y-4">
            <!-- Grace Period Warning Banner (Active during 72-hour grace period) -->
            <div 
              v-if="isInGracePeriod && !isBillingPage" 
              class="p-3.5 sm:p-4 rounded-2xl bg-amber-500/10 border-2 border-amber-500/30 text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
            >
              <div class="flex items-center gap-3">
                <span class="text-xl sm:text-2xl">⏳</span>
                <div>
                  <p class="font-bold text-xs sm:text-sm">
                    อยู่ในระยะผ่อนผัน (เหลือ {{ graceHoursRemaining }} ชม.) — ลูกค้ายังสแกนสั่งได้ปกติ
                  </p>
                  <p class="text-[11px] sm:text-xs text-amber-800/80 dark:text-amber-300/80">
                    ต่ออายุผ่าน PromptPay อัตโนมัติเพื่อไม่ให้หน้าร้านสะดุด
                  </p>
                </div>
              </div>
              <NuxtLink 
                to="/merchant/billing" 
                class="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all shrink-0 text-center"
              >
                ต่ออายุทันที →
              </NuxtLink>
            </div>

            <slot />
          </div>

          <!-- App System Footer (Clean, Responsive, Support & Privacy Links) -->
          <footer class="mt-16 pt-6 pb-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
            <div class="flex items-center gap-2">
              <img src="/logo-icon.png" alt="ChiiMenu" class="w-5 h-5 rounded-md object-contain">
              <span class="font-bold text-foreground">ChiiMenu</span>
              <span>•</span>
              <span>&copy; {{ new Date().getFullYear() }} All rights reserved.</span>
            </div>

            <div class="flex items-center gap-4 flex-wrap justify-center font-medium">
              <NuxtLink to="/merchant/guide" class="hover:text-primary transition-colors">{{ $t('nav_guide') }}</NuxtLink>
              <span>•</span>
              <NuxtLink to="/merchant/billing" class="hover:text-primary transition-colors">{{ $t('nav_billing') }}</NuxtLink>
              <span>•</span>
              <NuxtLink to="/privacy" class="hover:text-primary transition-colors">นโยบายความเป็นส่วนตัว</NuxtLink>
              <span>•</span>
              <button
                type="button"
                @click="openCookieSettings"
                class="hover:text-primary transition-colors cursor-pointer font-medium"
              >
                ตั้งค่าคุกกี้
              </button>
              <span>•</span>
              <a 
                href="https://line.me/R/ti/p/@819wgrsj" 
                target="_blank" 
                rel="noopener noreferrer" 
                class="hover:text-emerald-700 font-bold transition-colors inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800"
              >
                <span>💬 ติดต่อช่วยเหลือ LINE: @819wgrsj</span>
              </a>
            </div>
          </footer>

        </div>
      </main>

    </div>

    <!-- MOBILE DRAWER (Full Slide-Out Menu for Phones) -->
    <div 
      v-if="mobileMenuOpen" 
      @click="mobileMenuOpen = false" 
      class="fixed inset-0 bg-black/50 z-40 md:hidden backdrop-blur-xs transition-opacity"
    ></div>

    <Transition 
      enter-active-class="transition ease-in-out duration-300 transform" 
      enter-from-class="-translate-x-full" 
      enter-to-class="translate-x-0" 
      leave-active-class="transition ease-in-out duration-300 transform" 
      leave-from-class="translate-x-0" 
      leave-to-class="-translate-x-full"
    >
      <div v-if="mobileMenuOpen" class="fixed inset-y-0 left-0 w-[280px] bg-card shadow-2xl z-50 md:hidden flex flex-col h-full overflow-y-auto select-none">
        
        <!-- Drawer Header -->
        <div class="p-5 border-b border-border flex items-center justify-between bg-muted/30">
          <div class="flex items-center gap-2.5">
            <img src="/logo-icon.png" alt="ChiiMenu" class="w-7 h-7 rounded-xl object-contain shadow-xs">
            <span class="text-xl font-black tracking-tight text-foreground">ChiiMenu</span>
          </div>
          <button @click="mobileMenuOpen = false" class="text-muted-foreground hover:text-foreground bg-muted p-1.5 rounded-full transition-colors cursor-pointer">
            <X class="w-5 h-5" />
          </button>
        </div>
        
        <!-- Drawer Menu Groups -->
        <div class="py-3 space-y-4 flex-1">
          
          <!-- Mobile Group 1: Operations -->
          <div class="space-y-0.5">
            <div class="px-6 pb-1.5 text-[10px] font-bold tracking-wider text-muted-foreground/60 uppercase">
              {{ $t('nav_section_ops') }}
            </div>

            <NuxtLink 
              to="/merchant/dashboard" 
              @click="mobileMenuOpen = false" 
              class="flex items-center gap-3 px-6 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent" 
              active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            >
              <LayoutDashboard class="w-4 h-4 shrink-0" />
              <span>{{ $t('nav_dashboard') }}</span>
            </NuxtLink>

            <NuxtLink 
              to="/merchant/orders" 
              @click="mobileMenuOpen = false" 
              class="flex items-center gap-3 px-6 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent" 
              active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            >
              <ClipboardList class="w-4 h-4 shrink-0" />
              <span>{{ $t('nav_orders') }}</span>
            </NuxtLink>

            <NuxtLink 
              to="/merchant/qr" 
              @click="mobileMenuOpen = false" 
              class="flex items-center gap-3 px-6 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent" 
              active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            >
              <QrCode class="w-4 h-4 shrink-0" />
              <span>{{ $t('nav_qr_codes') }}</span>
            </NuxtLink>
          </div>

          <!-- Mobile Group 2: Menu -->
          <div class="space-y-0.5">
            <div class="px-6 pb-1.5 text-[10px] font-bold tracking-wider text-muted-foreground/60 uppercase">
              {{ $t('nav_section_menu') }}
            </div>

            <NuxtLink 
              to="/merchant/menu" 
              @click="mobileMenuOpen = false" 
              class="flex items-center gap-3 px-6 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent" 
              active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            >
              <Utensils class="w-4 h-4 shrink-0" />
              <span>{{ $t('nav_menu_manage') }}</span>
            </NuxtLink>
          </div>

          <!-- Mobile Group 3: Analytics -->
          <div class="space-y-0.5">
            <div class="px-6 pb-1.5 text-[10px] font-bold tracking-wider text-muted-foreground/60 uppercase">
              {{ $t('nav_section_analytics') }}
            </div>

            <NuxtLink 
              to="/merchant/analytics" 
              @click="mobileMenuOpen = false" 
              class="flex items-center gap-3 px-6 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent" 
              active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            >
              <BarChart3 class="w-4 h-4 shrink-0" />
              <span>{{ $t('nav_analytics') }}</span>
            </NuxtLink>
          </div>

          <!-- Mobile Group 4: Settings -->
          <div class="space-y-0.5">
            <div class="px-6 pb-1.5 text-[10px] font-bold tracking-wider text-muted-foreground/60 uppercase">
              {{ $t('nav_section_settings') }}
            </div>

            <NuxtLink 
              to="/merchant/store/settings" 
              @click="mobileMenuOpen = false" 
              class="flex items-center gap-3 px-6 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent" 
              active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            >
              <Store class="w-4 h-4 shrink-0" />
              <span>{{ $t('nav_store_settings') }}</span>
            </NuxtLink>

            <NuxtLink 
              to="/merchant/billing" 
              @click="mobileMenuOpen = false" 
              class="flex items-center gap-3 px-6 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent" 
              active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            >
              <CreditCard class="w-4 h-4 shrink-0" />
              <span>{{ $t('nav_billing') }}</span>
            </NuxtLink>

            <NuxtLink 
              to="/merchant/guide" 
              @click="mobileMenuOpen = false" 
              class="flex items-center gap-3 px-6 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-all rounded-r-2xl border-l-4 border-transparent" 
              active-class="!border-primary !bg-primary/10 !text-primary !font-bold"
            >
              <BookOpen class="w-4 h-4 shrink-0" />
              <span>{{ $t('nav_guide') }}</span>
            </NuxtLink>
          </div>

          <!-- Mobile Group 5: Super Admin -->
          <div v-if="isAdmin" class="space-y-0.5 pt-1">
            <div class="px-6 pb-1.5 text-[10px] font-bold tracking-wider text-orange-600/70 uppercase">
              {{ $t('nav_section_admin') }}
            </div>

            <NuxtLink 
              to="/admin/stores" 
              @click="mobileMenuOpen = false" 
              class="flex items-center gap-3 px-6 py-2.5 text-sm font-bold text-orange-600 hover:bg-orange-500/10 hover:text-orange-700 transition-all rounded-r-2xl border-l-4 border-transparent" 
              active-class="!border-orange-600 !bg-orange-500/15 !text-orange-700"
            >
              <ShieldCheck class="w-4 h-4 shrink-0" />
              <span>{{ $t('nav_admin') }}</span>
            </NuxtLink>
          </div>

        </div>
        
        <!-- Drawer Footer -->
        <div class="p-5 border-t border-border bg-muted/10 space-y-3">
           <button @click="logout" class="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-muted text-foreground rounded-xl font-medium hover:bg-muted/80 transition-colors border shadow-xs cursor-pointer">
             <LogOut class="w-4 h-4 text-destructive" />
             <span>{{ $t('nav_logout') }}</span>
           </button>
           <div class="flex items-center justify-between text-[11px] pt-1">
             <span class="font-bold text-foreground">ChiiMenu Platform</span>
             <span class="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-mono font-bold text-[10px]">v1.1.0</span>
           </div>
        </div>
      </div>
    </Transition>


    <!-- Comprehensive Android / iOS PWA Install Modal -->
    <PwaInstallModal />

  </div>
</template>
