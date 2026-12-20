<script setup lang="ts">
import { ShieldCheck, ShieldAlert } from 'lucide-vue-next'

const props = defineProps<{
  userEmail?: string
  userId?: string
}>()

const emit = defineEmits<{
  (e: 'unlock'): void
  (e: 'lock'): void
}>()

const client = useSupabaseClient()
const config = useRuntimeConfig()
const isUnlocked = ref(false)
const verifying = ref(true)
const errorMsg = ref('')

const verifyThreeLayerAdminStatus = async () => {
  verifying.value = true
  errorMsg.value = ''

  try {
    const { data: authData } = await client.auth.getUser()
    const authUser = authData?.user
    if (!authUser?.id || !authUser?.email) {
      isUnlocked.value = false
      errorMsg.value = 'ไม่พบเซสชันผู้ดูแลระบบ กรุณาเข้าสู่ระบบใหม่'
      emit('lock')
      return
    }

    const adminEmails = (config.public?.adminEmails || '')
      .split(',')
      .map((e: string) => e.trim().toLowerCase())
      .filter(Boolean)

    const layer1Pass = adminEmails.includes(authUser.email.toLowerCase())

    const [adminRes, profileRes] = await Promise.all([
      client.from('admins').select('id').eq('id', authUser.id).maybeSingle(),
      client.from('profiles').select('role').eq('id', authUser.id).maybeSingle()
    ])

    const layer2Pass = Boolean((adminRes.data as any)?.id)
    const layer3Pass = (profileRes.data as any)?.role === 'admin'

    if (layer1Pass && layer2Pass && layer3Pass) {
      isUnlocked.value = true
      emit('unlock')
    } else {
      isUnlocked.value = false
      errorMsg.value = 'บัญชีนี้ไม่ผ่านเงื่อนไข 3-Layer Admin Access Engine (ADMIN_EMAILS + public.admins + profiles.role = admin)'
      emit('lock')
    }
  } catch (err: any) {
    isUnlocked.value = false
    errorMsg.value = err?.message || 'เกิดข้อผิดพลาดในการตรวจสอบสิทธิ์ผู้ดูแลระบบ'
    emit('lock')
  } finally {
    verifying.value = false
  }
}

onMounted(() => {
  verifyThreeLayerAdminStatus()
})

const lockSession = () => {
  navigateTo('/')
}

defineExpose({
  isUnlocked,
  lockSession
})
</script>

<template>
  <div>
    <div
      v-if="isUnlocked"
      class="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#132525] border border-gray-200 dark:border-[#1B4B4A] rounded-2xl px-4 sm:px-5 py-3 shadow-xs mb-6 transition-colors"
    >
      <div class="flex items-center gap-3">
        <div class="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
          <ShieldCheck class="w-4 h-4 sm:w-5 sm:h-5" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <span class="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400"></span>
              3-Layer Admin Guard Verified
            </span>
            <span class="text-[10px] px-2 py-0.5 rounded-full bg-[#E8572E]/15 text-[#E8572E] border border-[#E8572E]/30 font-mono font-bold">
              ENV ∧ ADMINS ∧ PROFILE
            </span>
          </div>
          <p class="text-xs text-gray-600 dark:text-gray-300 font-mono mt-0.5 truncate">
            ผู้ดูแลระบบ: <strong class="text-gray-900 dark:text-white">{{ props.userEmail || 'Authorized Admin' }}</strong>
          </p>
        </div>
      </div>
    </div>

    <div v-else-if="verifying" class="p-8 text-center text-xs text-gray-500 dark:text-gray-400">
      กำลังตรวจสอบสิทธิ์ 3-Layer Admin Access Engine...
    </div>

    <div v-else class="min-h-[45vh] flex items-center justify-center p-4">
      <div class="w-full max-w-md bg-white dark:bg-[#132525] border border-rose-200 dark:border-rose-900/50 rounded-2xl p-6 text-center space-y-3">
        <ShieldAlert class="w-10 h-10 text-rose-600 mx-auto" />
        <h2 class="text-base font-bold text-gray-900 dark:text-white">ไม่อนุญาตให้เข้าถึงส่วนผู้ดูแลระบบ</h2>
        <p class="text-xs text-gray-600 dark:text-gray-300">{{ errorMsg }}</p>
      </div>
    </div>
  </div>
</template>
