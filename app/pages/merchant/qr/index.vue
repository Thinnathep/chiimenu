<script setup lang="ts">
import QRCode from 'qrcode'

definePageMeta({
  layout: 'merchant',
  middleware: ['auth']
})

const user = useSupabaseUser()
const client = useSupabaseClient()
const config = useRuntimeConfig()

// Base URL for the public menu (adjust in production)
const baseUrl = ref('http://localhost:3000')

const loading = ref(true)
const generating = ref(false)
const { store, fetchStore } = useCurrentStore()
const qrCodes = ref<any[]>([])

const newQrLabel = ref('')
const newTableIdentifier = ref('')

onMounted(async () => {
  // Determine the correct Base URL dynamically
  if (process.client) {
    baseUrl.value = window.location.origin
    
    // If running in development and user accessed via localhost,
    // fetch the real network IP so mobile phones can scan it successfully.
    if (import.meta.dev && window.location.hostname === 'localhost') {
      try {
        const { ip } = await $fetch('/api/get-ip')
        if (ip && ip !== 'localhost') {
          baseUrl.value = `http://${ip}:${window.location.port || 3000}`
        }
      } catch (e) {
        console.error('Failed to get local IP', e)
      }
    }
  }

  try {
    if (!store.value) {
      await fetchStore()
    }
    
    if (store.value) {
      await fetchQrCodes()
    }
  } catch (err) {
    console.error('Fetch QR page error:', err)
  } finally {
    loading.value = false
  }
})

const fetchQrCodes = async () => {
  const { data } = await client
    .from('qr_codes')
    .select('*')
    .eq('store_id', store.value.id)
    .order('created_at', { ascending: false })
  const activeRows = (data || []).filter((q: any) => !q.deleted_at)

  // Generate Data URLs for display in parallel
  if (activeRows.length > 0) {
    await Promise.all(
      activeRows.map(async (qr: any) => {
        const tableParam = qr.table_identifier ? `?t=${encodeURIComponent(qr.table_identifier)}` : ''
        const url = `${baseUrl.value}/m/${qr.short_code}${tableParam}`
        qr.dataUrl = await QRCode.toDataURL(url, {
          width: 300,
          margin: 2,
          color: {
            dark: '#000000',
            light: '#ffffff'
          }
        })
      })
    )
    qrCodes.value = activeRows
  } else {
    qrCodes.value = []
  }
}

const generateRandomString = (length = 6) => {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  let result = ''
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

const createQrCode = async () => {
  if (!store.value) return
  generating.value = true
  
  // Generate a unique 6-character short code
  let shortCode = generateRandomString(6)
  
  const labelText = newQrLabel.value.trim() || (useNuxtApp().$i18n.t('qr_default_label') as string)
  const tableIdText = newTableIdentifier.value.trim() || newQrLabel.value.trim() || null

  // Basic collision check (in production, should be handled by DB unique constraint + retry)
  const { error } = await (client as any).from('qr_codes').insert({
    store_id: store.value.id,
    label: labelText,
    table_identifier: tableIdText,
    short_code: shortCode,
    is_active: true
  })
  
  generating.value = false
  
  if (!error) {
    newQrLabel.value = ''
    newTableIdentifier.value = ''
    useToast().success('สร้าง QR Code ประจำโต๊ะสำเร็จ!')
    await fetchQrCodes()
  } else {
    useToast().error(useNuxtApp().$i18n.t('qr_error_create'))
  }
}

const toggleStatus = async (qr: any) => {
  const newStatus = !qr.is_active
  qr.is_active = newStatus
  await (client as any).from('qr_codes').update({ is_active: newStatus }).eq('id', qr.id)
  useToast().info(newStatus ? 'เปิดใช้งาน QR Code แล้ว' : 'ปิดการใช้งาน QR Code แล้ว')
}

const deleteQr = async (id: string) => {
  const swal = useAlert()
  const result = await swal.fire({
    title: (useNuxtApp().$i18n.t('qr_delete_title') as string) || 'ยืนยันการลบ QR Code?',
    text: (useNuxtApp().$i18n.t('qr_delete_text') as string) || 'ต้องการลบ QR Code นี้ใช่หรือไม่? (เมื่อลบแล้ว โต๊ะนี้จะไม่สามารถสแกนสั่งอาหารได้)',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#e11d48',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ใช่, ลบเลย',
    cancelButtonText: (useNuxtApp().$i18n.t('btn_cancel') as string) || 'ยกเลิก'
  })

  if (!result.isConfirmed) return

  const { error: softErr } = await (client as any)
    .from('qr_codes')
    .update({ is_active: false, deleted_at: new Date().toISOString() })
    .eq('id', id)
  if (softErr) {
    await (client as any).from('qr_codes').update({ is_active: false }).eq('id', id)
  }
  useToast().success('ลบ QR Code เรียบร้อยแล้ว')
  await fetchQrCodes()
}

const downloadQr = (qr: any) => {
  const link = document.createElement('a')
  link.download = `ChiiMenu-QR-${qr.label || qr.short_code}.png`
  link.href = qr.dataUrl
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

const escHtml = (s: string) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

// Self-service: download every active table QR as a ZIP of PNGs
const downloadAllZip = async () => {
  const rows = qrCodes.value.filter((q: any) => q.is_active && q.dataUrl)
  if (!rows.length) return
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()
  rows.forEach((q: any, i: number) => {
    const name = String(q.label || q.short_code).replace(/[\\/:*?"<>|]/g, '_')
    zip.file(`${i + 1}-${name}.png`, q.dataUrl.split(',')[1], { base64: true })
  })
  const blob = await zip.generateAsync({ type: 'blob' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `ChiiMenu-QR-${store.value?.name || 'store'}.zip`
  a.click()
  URL.revokeObjectURL(a.href)
}

// Self-service: printable table standees (one per A5-ish card)
const printStandees = () => {
  const rows = qrCodes.value.filter((q: any) => q.is_active && q.dataUrl)
  if (!rows.length) return
  const w = window.open('', '_blank')
  if (!w) { useToast().warning('กรุณาอนุญาต Pop-up เพื่อพิมพ์'); return }
  const cards = rows.map((q: any) => `<div class="c"><h2>${escHtml(store.value?.name || '')}</h2><img src="${q.dataUrl}"><p class="t">${escHtml(q.label || q.table_identifier || '')}</p><p>สแกนเพื่อสั่งอาหาร · Scan to order · 扫码点餐</p></div>`).join('')
  w.document.write(`<!doctype html><meta charset="utf-8"><title>QR</title><style>body{font-family:sans-serif;margin:0}.c{width:50%;float:left;box-sizing:border-box;padding:24px;text-align:center;border:1px dashed #bbb;page-break-inside:avoid;height:48vh}img{width:220px}.t{font-size:28px;font-weight:700;margin:4px 0}p{margin:2px 0;color:#444;font-size:13px}</style>${cards}`)
  w.document.close()
  w.focus()
  setTimeout(() => w.print(), 300)
}
</script>

<template>
  <div class="w-full pb-12">
    <div class="mb-8">
      <h1 class="text-2xl font-bold tracking-tight text-foreground">{{ $t('qr_title') }}</h1>
      <p class="text-muted-foreground mt-1">{{ $t('qr_subtitle') }}</p>
    </div>

    <div v-if="loading" class="p-8 text-center text-muted-foreground bg-card rounded-lg border">
      {{ $t('menu_list_loading') }}
    </div>
    
    <div v-else-if="!store" class="p-8 text-center bg-card rounded-lg border">
      {{ $t('qr_no_store') }}
    </div>

    <div v-else class="space-y-8">
      
      <!-- Create New QR -->
      <div class="bg-card shadow-sm border rounded-lg p-6">
        <h2 class="text-lg font-medium mb-4">{{ $t('qr_create_title') }}</h2>
        <form @submit.prevent="createQrCode" class="flex flex-col sm:flex-row gap-4 items-end">
          <div class="flex-1 w-full">
            <label class="block text-sm font-medium text-foreground mb-1">{{ $t('qr_label_input') }} <span class="text-xs text-muted-foreground">(เช่น โต๊ะ 1, โซนแอร์)</span></label>
            <input v-model="newQrLabel" type="text" :placeholder="$t('qr_label_placeholder')" class="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary">
          </div>
          <div class="w-full sm:w-48">
            <label class="block text-sm font-medium text-foreground mb-1">หมายเลขโต๊ะ (Table ID)</label>
            <input v-model="newTableIdentifier" type="text" placeholder="เช่น 1, A2, VIP" class="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary">
          </div>
          <button type="submit" :disabled="generating" class="inline-flex justify-center rounded-md border border-transparent bg-primary py-2 px-6 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50 h-[38px]">
            {{ generating ? $t('qr_generating') : $t('qr_create_btn') }}
          </button>
        </form>
      </div>

      <div v-if="qrCodes.length" class="flex flex-wrap gap-2">
        <button @click="printStandees" class="rounded-md border border-input bg-background py-1.5 px-4 text-sm font-medium hover:bg-muted">🖨️ พิมพ์ป้ายตั้งโต๊ะทั้งหมด</button>
        <button @click="downloadAllZip" class="rounded-md border border-input bg-background py-1.5 px-4 text-sm font-medium hover:bg-muted">📦 ดาวน์โหลด ZIP</button>
      </div>

      <!-- QR Codes List -->
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-6">
        <div v-if="qrCodes.length === 0" class="col-span-full p-12 text-center text-muted-foreground bg-card border rounded-lg border-dashed">
          <svg class="mx-auto h-12 w-12 text-muted-foreground mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 4v16m8-8H4" />
          </svg>
          <p>{{ $t('qr_empty') }}</p>
        </div>
        
        <div v-for="qr in qrCodes" :key="qr.id" class="bg-card shadow-sm border rounded-lg overflow-hidden flex flex-col" :class="!qr.is_active ? 'opacity-75' : ''">
          <div class="p-4 border-b bg-muted/30 flex justify-between items-center">
            <h3 class="font-bold text-foreground truncate" :title="qr.label">{{ qr.label || $t('qr_default_label') }}</h3>
            <div class="flex gap-2">
              <span class="text-xs bg-primary/10 text-primary px-2 py-1 rounded-full font-medium font-mono">{{ qr.short_code }}</span>
            </div>
          </div>
          
          <div class="p-6 flex flex-col items-center flex-1">
            <!-- The QR Image -->
            <div class="bg-white p-2 rounded-lg border shadow-sm mb-4 relative group">
              <img :src="qr.dataUrl" alt="QR Code" class="w-48 h-48 object-contain">
              
              <!-- Inactive overlay -->
              <div v-if="!qr.is_active" class="absolute inset-0 bg-background/80 flex items-center justify-center rounded-lg">
                <span class="text-destructive font-bold px-3 py-1 bg-destructive/10 rounded-full text-sm">{{ $t('qr_suspended') }}</span>
              </div>
            </div>
            
            <p class="text-xs text-muted-foreground text-center mb-6 break-all w-full px-2">
              {{ baseUrl }}/m/{{ qr.short_code }}<span v-if="qr.table_identifier">?t={{ encodeURIComponent(qr.table_identifier) }}</span>
            </p>
            
            <!-- Actions -->
            <div class="flex gap-2 w-full mt-auto">
              <button @click="downloadQr(qr)" class="flex-1 inline-flex justify-center items-center rounded-md border border-input bg-background py-1.5 px-3 text-xs font-medium text-foreground shadow-sm hover:bg-muted">
                <svg class="w-4 h-4 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                {{ $t('qr_save_img') }}
              </button>
              
              <!-- Dropdown menu equivalent for small actions -->
              <button @click="toggleStatus(qr)" class="px-3 py-1.5 border border-input rounded-md text-xs font-medium" :class="qr.is_active ? 'text-orange-600 hover:bg-orange-50' : 'text-green-600 hover:bg-green-50'">
                {{ qr.is_active ? $t('qr_suspend_btn') : $t('qr_activate_btn') }}
              </button>
              
              <button @click="deleteQr(qr.id)" class="px-3 py-1.5 border border-input rounded-md text-xs font-medium text-destructive hover:bg-destructive/10">
                {{ $t('qr_delete_btn') }}
              </button>
            </div>
          </div>
        </div>
      </div>
      
    </div>
  </div>
</template>
