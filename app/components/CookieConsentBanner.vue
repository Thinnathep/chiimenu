<script setup lang="ts">
import { ref, watch } from 'vue'
import { Cookie, ShieldCheck, BarChart3, Megaphone, Settings2, X, Check } from 'lucide-vue-next'
import { useCookieConsent } from '~/composables/useCookieConsent'

const {
  showBanner,
  showCustomize,
  currentConsent,
  acceptAll,
  rejectNonEssential,
  saveConsent,
  openSettings,
  closeSettings
} = useCookieConsent()

// Local draft state for customize panel (no pre-ticked non-essential categories)
const draftAnalytics = ref(false)
const draftMarketing = ref(false)

// Sync local draft with current stored preferences when customize panel opens
watch(
  () => showCustomize.value,
  (isOpen) => {
    if (isOpen) {
      draftAnalytics.value = currentConsent.value.categories.analytics || false
      draftMarketing.value = currentConsent.value.categories.marketing || false
    }
  },
  { immediate: true }
)

const handleSaveCustom = () => {
  saveConsent({
    analytics: draftAnalytics.value,
    marketing: draftMarketing.value
  })
}
</script>

<template>
  <aside
    v-if="showBanner"
    class="fixed bottom-0 inset-x-0 z-50 p-3 sm:p-4 md:p-6 pointer-events-none"
    role="dialog"
    aria-label="การตั้งค่าความยินยอมคุกกี้ (Cookie Consent)"
    aria-modal="false"
  >
    <!-- Main Banner Shell -->
    <div
      class="max-w-4xl mx-auto bg-card text-card-foreground border border-border/80 shadow-2xl rounded-2xl sm:rounded-3xl p-4 sm:p-6 backdrop-blur-xl pointer-events-auto transition-all animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <!-- Normal Banner View (When Customize is NOT open) -->
      <div v-if="!showCustomize" class="space-y-4">
        <div class="flex items-start gap-3 sm:gap-4">
          <div
            class="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5"
            aria-hidden="true"
          >
            <Cookie class="w-5 h-5" />
          </div>
          <div class="space-y-1.5 flex-1 min-w-0">
            <h2 class="text-sm sm:text-base font-bold text-foreground flex items-center gap-2">
              <span>นโยบายการใช้งานคุกกี้ (Cookie Consent)</span>
            </h2>
            <p class="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              เว็บไซต์ ChiiMenu ใช้คุกกี้ที่จำเป็นเพื่อการทำงานของระบบ (เช่น การเข้าสู่ระบบและตะกร้าสั่งอาหาร)
              และอาจใช้คุกกี้วิเคราะห์หรือการตลาดเมื่อได้รับความยินยอมจากท่าน
              เพื่อพัฒนาประสบการณ์การใช้งานให้ดียิ่งขึ้นตามมาตรฐาน PDPA ท่านสามารถเลือกตั้งค่าหรือเพิกถอนความยินยอมได้ตลอดเวลา
              อ่านเพิ่มเติมได้ที่
              <NuxtLink
                to="/privacy#cookies"
                class="underline underline-offset-4 text-primary hover:text-primary/80 font-medium transition-colors"
              >
                นโยบายความเป็นส่วนตัวและคุกกี้
              </NuxtLink>
            </p>
          </div>
        </div>

        <!-- 3 Buttons with Equal Visual Weight (PDPA Anti-Dark Pattern Compliance) -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 pt-2">
          <!-- 1. Accept All -->
          <button
            type="button"
            @click="acceptAll"
            class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm border border-slate-300 dark:border-slate-700 bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 active:scale-[0.98] transition-all cursor-pointer shadow-xs focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            <Check class="w-4 h-4" aria-hidden="true" />
            <span>ยอมรับทั้งหมด (Accept all)</span>
          </button>

          <!-- 2. Reject Non-Essential -->
          <button
            type="button"
            @click="rejectNonEssential"
            class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm border border-slate-300 dark:border-slate-700 bg-card text-foreground hover:bg-muted/80 active:scale-[0.98] transition-all cursor-pointer shadow-xs focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            <X class="w-4 h-4" aria-hidden="true" />
            <span>ปฏิเสธที่ไม่จำเป็น (Reject non-essential)</span>
          </button>

          <!-- 3. Customize -->
          <button
            type="button"
            @click="openSettings"
            class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm border border-slate-300 dark:border-slate-700 bg-muted text-foreground hover:bg-muted/80 active:scale-[0.98] transition-all cursor-pointer shadow-xs focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            <Settings2 class="w-4 h-4" aria-hidden="true" />
            <span>ตั้งค่าคุกกี้ (Customize)</span>
          </button>
        </div>
      </div>

      <!-- Customize Panel View -->
      <div v-else class="space-y-5" role="region" aria-label="ปรับแต่งการยินยอมคุกกี้">
        <div class="flex items-center justify-between border-b pb-3">
          <div class="flex items-center gap-2">
            <Settings2 class="w-5 h-5 text-primary" aria-hidden="true" />
            <h2 class="text-sm sm:text-base font-bold text-foreground">
              ปรับแต่งความยินยอมคุกกี้ (Cookie Preferences)
            </h2>
          </div>
          <button
            type="button"
            @click="closeSettings"
            class="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            aria-label="ปิดแผงการตั้งค่า"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <p class="text-xs text-muted-foreground leading-relaxed">
          ท่านสามารถเลือกเปิดหรือปิดความยินยอมสำหรับหมวดหมู่คุกกี้แต่ละประเภทได้ตามต้องการ
          โดยคุกกี้ที่จำเป็นอย่างยิ่งจะไม่สามารถปิดได้เนื่องจากจำเป็นต่อการให้บริการ
        </p>

        <!-- Categories List -->
        <div class="space-y-3">
          <!-- 1. Necessary (Always On) -->
          <div class="p-3.5 sm:p-4 rounded-xl border bg-muted/40 flex items-start justify-between gap-4">
            <div class="space-y-1">
              <div class="flex items-center gap-2">
                <ShieldCheck class="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span class="text-xs sm:text-sm font-bold text-foreground">
                  คุกกี้ที่จำเป็นอย่างยิ่ง (Strictly Necessary)
                </span>
                <span class="px-2 py-0.5 text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-md">
                  เปิดใช้งานเสมอ (Always active)
                </span>
              </div>
              <p class="text-xs text-muted-foreground leading-relaxed pl-6">
                จำเป็นต่อการทำงานพื้นฐาน เช่น การรักษาความปลอดภัย การเข้าสู่ระบบ เซสชันร้านค้า และตะกร้าสั่งอาหาร
              </p>
            </div>
            <div class="shrink-0 pt-0.5">
              <input
                type="checkbox"
                checked
                disabled
                aria-label="คุกกี้ที่จำเป็นอย่างยิ่ง บังคับเปิดใช้งานเสมอ"
                class="w-5 h-5 rounded accent-emerald-600 cursor-not-allowed opacity-80"
              />
            </div>
          </div>

          <!-- 2. Analytics (Off by default) -->
          <label
            for="cookie-category-analytics"
            class="p-3.5 sm:p-4 rounded-xl border bg-card hover:bg-muted/30 transition-colors flex items-start justify-between gap-4 cursor-pointer"
          >
            <div class="space-y-1">
              <div class="flex items-center gap-2">
                <BarChart3 class="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                <span class="text-xs sm:text-sm font-bold text-foreground">
                  คุกกี้เพื่อการวิเคราะห์และสถิติ (Analytics)
                </span>
              </div>
              <p class="text-xs text-muted-foreground leading-relaxed pl-6">
                ช่วยให้เข้าใจพฤติกรรมการใช้งาน สถิติผู้เข้าชม เพื่อนำไปพัฒนาและปรับปรุงประสิทธิภาพของระบบ
              </p>
            </div>
            <div class="shrink-0 pt-0.5">
              <input
                id="cookie-category-analytics"
                type="checkbox"
                v-model="draftAnalytics"
                role="switch"
                :aria-checked="draftAnalytics"
                class="w-5 h-5 rounded accent-primary cursor-pointer"
              />
            </div>
          </label>

          <!-- 3. Marketing (Off by default) -->
          <label
            for="cookie-category-marketing"
            class="p-3.5 sm:p-4 rounded-xl border bg-card hover:bg-muted/30 transition-colors flex items-start justify-between gap-4 cursor-pointer"
          >
            <div class="space-y-1">
              <div class="flex items-center gap-2">
                <Megaphone class="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" aria-hidden="true" />
                <span class="text-xs sm:text-sm font-bold text-foreground">
                  คุกกี้เพื่อการตลาดและการประชาสัมพันธ์ (Marketing)
                </span>
              </div>
              <p class="text-xs text-muted-foreground leading-relaxed pl-6">
                ใช้เพื่อนำเสนอโปรโมชัน ข่าวสาร และสิทธิประโยชน์ที่ตรงกับความสนใจของท่าน
              </p>
            </div>
            <div class="shrink-0 pt-0.5">
              <input
                id="cookie-category-marketing"
                type="checkbox"
                v-model="draftMarketing"
                role="switch"
                :aria-checked="draftMarketing"
                class="w-5 h-5 rounded accent-primary cursor-pointer"
              />
            </div>
          </label>
        </div>

        <!-- Customize Actions (Equal Weight) -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 pt-2 border-t">
          <button
            type="button"
            @click="handleSaveCustom"
            class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm border border-slate-300 dark:border-slate-700 bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 active:scale-[0.98] transition-all cursor-pointer shadow-xs focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            <Check class="w-4 h-4" aria-hidden="true" />
            <span>บันทึกการตั้งค่า (Save preferences)</span>
          </button>

          <button
            type="button"
            @click="acceptAll"
            class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm border border-slate-300 dark:border-slate-700 bg-card text-foreground hover:bg-muted/80 active:scale-[0.98] transition-all cursor-pointer shadow-xs focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            <span>ยอมรับทั้งหมด (Accept all)</span>
          </button>

          <button
            type="button"
            @click="rejectNonEssential"
            class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm border border-slate-300 dark:border-slate-700 bg-muted text-foreground hover:bg-muted/80 active:scale-[0.98] transition-all cursor-pointer shadow-xs focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            <span>ปฏิเสธที่ไม่จำเป็น (Reject non-essential)</span>
          </button>
        </div>
      </div>
    </div>
  </aside>
</template>
