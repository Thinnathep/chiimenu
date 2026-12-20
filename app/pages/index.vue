<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { 
  Globe, 
  QrCode, 
  Zap, 
  MessageSquare, 
  Store, 
  Smartphone, 
  Scan, 
  LayoutDashboard,
  CheckCircle2,
  Check,
  Sparkles,
  ArrowRight,
  ExternalLink,
  ShieldCheck,
  HelpCircle,
  ChevronDown,
  Flame,
  Utensils,
  Receipt,
  Headphones,
  BellRing,
  Wallet
} from 'lucide-vue-next'
import { SUBSCRIPTION_PACKAGES } from '~/utils/pricing'
import { useCookieConsent } from '~/composables/useCookieConsent'

const user = useSupabaseUser()
const { auth } = useSupabaseClient()
const { openSettings: openCookieSettings } = useCookieConsent()

const logout = async () => {
  await auth.signOut()
}

// Parallax State
const mouseX = ref(0)
const mouseY = ref(0)
const isMobile = ref(false)

const handleMouseMove = (e: MouseEvent) => {
  if (isMobile.value) return // If gyro is active, don't use mouse
  
  // Calculate delta from center of screen (-1 to 1)
  const x = (e.clientX / window.innerWidth) * 2 - 1
  const y = (e.clientY / window.innerHeight) * 2 - 1
  
  requestAnimationFrame(() => {
    mouseX.value = x
    mouseY.value = y
  })
}

const handleOrientation = (e: DeviceOrientationEvent) => {
  if (e.beta === null || e.gamma === null) return
  isMobile.value = true // Detected gyro, disable mouse track
  
  // Normalize beta (up/down) around 45 degrees holding angle
  const beta = Math.max(-45, Math.min(45, (e.beta || 0) - 45)) / 45
  // Normalize gamma (left/right) 
  const gamma = Math.max(-45, Math.min(45, e.gamma || 0)) / 45
  
  requestAnimationFrame(() => {
    mouseX.value = gamma 
    mouseY.value = beta
  })
}

onMounted(() => {
  window.addEventListener('mousemove', handleMouseMove)
  window.addEventListener('deviceorientation', handleOrientation)
})

onUnmounted(() => {
  window.removeEventListener('mousemove', handleMouseMove)
  window.removeEventListener('deviceorientation', handleOrientation)
})

// Parallax Layers
const foregroundStyle = computed(() => ({
  transform: `translate3d(${mouseX.value * -30}px, ${mouseY.value * -30}px, 0) scale(1.02) rotate(3deg)`,
  transition: isMobile.value ? 'transform 0.1s ease-out' : 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
}))

const badgeStyle = computed(() => ({
  transform: `translate3d(${mouseX.value * -40}px, ${mouseY.value * -40}px, 0) scale(1.05)`,
  transition: isMobile.value ? 'transform 0.1s ease-out' : 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
}))

const midgroundStyle = computed(() => ({
  transform: `translate3d(${mouseX.value * -15}px, ${mouseY.value * -15}px, 0) scale(1.01) rotate(-6deg)`,
  transition: isMobile.value ? 'transform 0.1s ease-out' : 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
}))

const backgroundStyle = computed(() => ({
  transform: `translate3d(${mouseX.value * 25}px, ${mouseY.value * 25}px, 0)`,
  transition: isMobile.value ? 'transform 0.1s ease-out' : 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
}))

const textLayerStyle = computed(() => ({
  transform: `translate3d(${mouseX.value * 10}px, ${mouseY.value * 10}px, 0)`,
  transition: isMobile.value ? 'transform 0.1s ease-out' : 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
}))

// FAQ Accordion State
const activeFaq = ref<number | null>(null)
const toggleFaq = (index: number) => {
  activeFaq.value = activeFaq.value === index ? null : index
}

const faqs = [
  {
    q: 'ต้องซื้อเครื่อง POS หรืออุปกรณ์ใหม่ไหม? ผู้สูงอายุใช้ยากไหม?',
    a: 'ไม่ต้องซื้อเครื่องใหม่ค่ะ! ใช้มือถือ iPad หรือคอมเครื่องเดิมได้เลย ออกแบบปุ่มใหญ่ อ่านง่าย มีปุ่มขยายตัวอักษร (ก+/ก++) ให้ผู้สูงอายุและคนทุกวัยใช้งานได้คล่องตั้งแต่วันแรก'
  },
  {
    q: 'หักเปอร์เซ็นต์ยอดขาย (GP) หรือไม่?',
    a: 'ไม่หัก 0% GP ทุกออเดอร์ค่ะ! ลูกค้าจ่ายเงินตรงกับร้าน 100% เราคิดเพียงค่าสมาชิกรายเดือนสุดคุ้ม เฉลี่ยวันละไม่ถึง 5 บาท'
  },
  {
    q: 'ลูกค้าต้องโหลดแอปไหม?',
    a: 'ไม่ต้องโหลดแอปค่ะ เปิดกล้องสแกน QR ที่โต๊ะ เมนู 3 ภาษา (ไทย/อังกฤษ/จีน) พร้อมรูปและเสียงอ่านจะเปิดขึ้นมาทันที'
  },
  {
    q: 'ระบบแปลภาษา AI และแจ้งเตือน LINE ทำงานอย่างไร?',
    a: 'พิมพ์ชื่อเมนูภาษาไทยแล้วกด "แปลด้วย AI" ระบบสร้างคำอธิบายอังกฤษ-จีนให้ทันทีใน 1 วินาที เมื่อลูกค้าสั่ง ออเดอร์จะเด้งเข้าแชท LINE ร้านและหน้าจอครัวพร้อมเสียงกระดิ่งทันที'
  },
  {
    q: 'สมัครและต่ออายุแพ็กเกจอย่างไร?',
    a: 'ทดลองใช้ฟรี 7 วันเต็ม (แถมระยะผ่อนผันอีก 3 วัน) เมื่อต้องการต่ออายุ สามารถสแกนจ่ายผ่าน PromptPay QR และอัปโหลดสลิปเพื่อเปิดใช้งานอัตโนมัติได้ทันทีตลอด 24 ชม.'
  }
]
</script>

<template>
  <div class="relative min-h-screen overflow-hidden bg-background font-sans selection:bg-primary/20 scroll-smooth">
    <!-- Background Decorators (Background Layer) -->
    <div :style="backgroundStyle" class="absolute top-0 right-0 w-[800px] h-[800px] bg-primary/5 rounded-full blur-[100px] opacity-80 pointer-events-none -translate-y-1/2 translate-x-1/3"></div>
    <div :style="backgroundStyle" class="absolute bottom-0 left-0 w-[600px] h-[600px] bg-rose-500/10 rounded-full blur-[80px] opacity-60 pointer-events-none translate-y-1/3 -translate-x-1/3"></div>
    
    <!-- Navbar -->
    <header class="sticky top-0 z-50 w-full bg-background/80 backdrop-blur-md border-b border-border/40">
      <nav class="max-w-7xl mx-auto px-6 lg:px-12 py-4 flex items-center justify-between">
        <NuxtLink to="/" class="flex items-center gap-3 group">
          <img src="/logo-icon.png" alt="ChiiMenu" class="w-10 h-10 rounded-2xl object-contain shadow-md shadow-primary/20 group-hover:scale-105 transition-transform">
          <span class="text-2xl font-black tracking-tight text-foreground bg-clip-text">ChiiMenu</span>
        </NuxtLink>

        <!-- Nav Navigation Links -->
        <div class="hidden md:flex items-center gap-8 text-sm font-semibold text-muted-foreground">
          <a href="#features" class="hover:text-primary transition-colors">จุดเด่นระบบ</a>
          <a href="#demo" class="hover:text-primary transition-colors flex items-center gap-1">
            <span>เมนูตัวอย่าง</span>
            <span class="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-bold">Demo</span>
          </a>
          <a href="#pricing" class="hover:text-primary transition-colors">ราคาแพ็กเกจ</a>
          <a href="#faq" class="hover:text-primary transition-colors">คำถามที่พบบ่อย</a>
        </div>

        <!-- Auth Actions -->
        <div class="flex items-center gap-3">
          <ClientOnly>
            <div v-if="user">
              <NuxtLink to="/merchant/dashboard" class="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground text-sm font-bold rounded-xl shadow-md shadow-primary/20 hover:bg-primary/90 transition-all">
                <span>เข้าสู่แดชบอร์ด</span>
                <ArrowRight class="w-4 h-4" />
              </NuxtLink>
            </div>
            <div v-else class="flex items-center gap-2">
              <NuxtLink to="/login" class="hidden sm:inline-flex px-3.5 py-2 text-sm font-bold text-foreground hover:text-primary transition-colors">
                เข้าสู่ระบบ
              </NuxtLink>
              <NuxtLink to="/register" class="inline-flex items-center gap-1 px-4 py-2 bg-primary text-primary-foreground text-sm font-bold rounded-xl shadow-md shadow-primary/20 hover:bg-primary/90 transition-all">
                <span>ทดลองใช้ฟรี</span>
              </NuxtLink>
            </div>
            <template #fallback>
              <NuxtLink to="/register" class="inline-flex items-center gap-1 px-4 py-2 bg-primary text-primary-foreground text-sm font-bold rounded-xl shadow-md shadow-primary/20 hover:bg-primary/90 transition-all">
                <span>ทดลองใช้ฟรี</span>
              </NuxtLink>
            </template>
          </ClientOnly>
        </div>
      </nav>
    </header>

    <!-- Hero Section (Full-screen Edge-to-Edge) -->
    <main class="relative z-10 w-full px-6 lg:px-12 pt-10 pb-16 lg:pt-16 lg:pb-24 flex flex-col lg:flex-row items-center justify-between gap-12 lg:gap-8 max-w-7xl mx-auto">
      
      <!-- Left: Text Content -->
      <div :style="textLayerStyle" class="w-full lg:w-[58%] flex flex-col items-center lg:items-start text-center lg:text-left z-10">
        
        <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-primary/10 text-primary mb-5 border border-primary/20 backdrop-blur-md animate-fade-in-up">
          <span class="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
          <span class="text-xs sm:text-sm font-bold tracking-wide">ระบบเมนู QR ใช้งานง่ายทุกวัย • เพื่อร้านอาหารทั่วไทย & ทั่วโลก</span>
        </div>
        
        <h1 class="text-3xl sm:text-5xl lg:text-6xl font-black text-foreground mb-5 tracking-tight leading-[1.15] animate-fade-in-up" style="animation-delay: 0.1s;">
          เมนู QR <span class="text-transparent bg-clip-text bg-gradient-to-r from-primary to-rose-600">3 ภาษา</span><br/>
          สแกนสั่งง่าย • เด้งเตือนเข้า LINE
        </h1>
        
        <p class="text-sm sm:text-lg text-muted-foreground mb-7 max-w-xl animate-fade-in-up font-medium leading-relaxed" style="animation-delay: 0.2s;">
          เปลี่ยนเมนูธรรมดาเป็นเมนูออนไลน์ ไทย-อังกฤษ-จีน ด้วย AI ใน 1 คลิก ใช้ง่ายทุกวัยทั้งเจ้าของร้านและลูกค้า ไม่ต้องโหลดแอป ไม่ต้องซื้อเครื่อง POS ใหม่ <strong class="text-foreground">0% GP รับเงินเต็ม 100%</strong>
        </p>
        
        <!-- CTA Action Area -->
        <div class="w-full sm:max-w-lg mx-auto lg:mx-0 animate-fade-in-up" style="animation-delay: 0.3s;">
          <ClientOnly>
            <div v-if="user" class="p-6 bg-card/80 backdrop-blur-xl rounded-3xl border border-border shadow-xl">
              <div class="flex items-center gap-3 mb-4">
                <div class="w-12 h-12 bg-primary/10 rounded-2xl flex items-center justify-center text-primary">
                  <Store class="w-6 h-6" />
                </div>
                <div class="text-left">
                  <p class="text-xs text-muted-foreground">ยินดีต้อนรับกลับมา</p>
                  <p class="text-sm font-bold text-foreground truncate max-w-[240px]">{{ user.email }}</p>
                </div>
              </div>
              <div class="flex flex-col sm:flex-row gap-3">
                <NuxtLink to="/merchant/dashboard" class="flex-1 flex justify-center items-center gap-2 py-3 bg-primary text-primary-foreground font-bold rounded-xl hover:bg-primary/90 transition-all shadow-md">
                  <span>เข้าสู่แดชบอร์ด</span>
                  <ArrowRight class="w-4 h-4" />
                </NuxtLink>
                <button @click="logout" class="flex-1 py-3 bg-muted text-muted-foreground font-bold rounded-xl hover:bg-muted/80 transition-all">
                  ออกจากระบบ
                </button>
              </div>
            </div>
            
            <div v-else class="flex flex-col sm:flex-row gap-3 w-full">
              <NuxtLink to="/register" class="flex-1 py-4 px-6 bg-primary text-primary-foreground font-bold rounded-2xl hover:bg-primary/90 transition-all shadow-xl shadow-primary/25 hover:-translate-y-0.5 text-base flex justify-center items-center gap-2">
                <span>ทดลองใช้งานฟรี 7 วัน</span>
                <ArrowRight class="w-4 h-4" />
              </NuxtLink>
              <a href="/m/chiimenu-cr" target="_blank" rel="noopener noreferrer" class="flex-1 py-4 px-6 bg-card text-foreground font-bold rounded-2xl border border-input hover:bg-muted transition-all text-base shadow-sm flex justify-center items-center gap-2 hover:-translate-y-0.5">
                <Sparkles class="w-4 h-4 text-amber-500" />
                <span>ดูเมนูตัวอย่างจริง</span>
                <ExternalLink class="w-3.5 h-3.5 text-muted-foreground" />
              </a>
            </div>

            <template #fallback>
              <div class="flex flex-col sm:flex-row gap-3 w-full">
                <NuxtLink to="/register" class="flex-1 py-4 px-6 bg-primary text-primary-foreground font-bold rounded-2xl hover:bg-primary/90 transition-all shadow-xl shadow-primary/25 hover:-translate-y-0.5 text-base flex justify-center items-center gap-2">
                  <span>ทดลองใช้งานฟรี 7 วัน</span>
                  <ArrowRight class="w-4 h-4" />
                </NuxtLink>
                <a href="/m/chiimenu-cr" target="_blank" rel="noopener noreferrer" class="flex-1 py-4 px-6 bg-card text-foreground font-bold rounded-2xl border border-input hover:bg-muted transition-all text-base shadow-sm flex justify-center items-center gap-2">
                  <Sparkles class="w-4 h-4 text-amber-500" />
                  <span>ดูเมนูตัวอย่างจริง</span>
                </a>
              </div>
            </template>
          </ClientOnly>
        </div>
        
        <!-- Features Badges List -->
        <div class="mt-7 flex flex-wrap justify-center lg:justify-start gap-x-5 gap-y-2.5 animate-fade-in-up text-xs font-bold text-muted-foreground" style="animation-delay: 0.4s;">
          <div class="flex items-center gap-1.5"><Globe class="w-4 h-4 text-primary" /> 3 ภาษา (ไทย/EN/จีน)</div>
          <div class="flex items-center gap-1.5"><Scan class="w-4 h-4 text-primary" /> ปุ่มใหญ่ ใช้ง่ายทุกวัย (ก+)</div>
          <div class="flex items-center gap-1.5"><BellRing class="w-4 h-4 text-primary" /> เด้งเข้า LINE ทันที</div>
          <div class="flex items-center gap-1.5"><Wallet class="w-4 h-4 text-primary" /> 0% GP รับเต็ม 100%</div>
        </div>
      </div>
      
      <!-- Right: Visual/Graphics (Parallax Area) -->
      <div class="w-full lg:w-[42%] relative flex justify-center lg:justify-end items-center animate-fade-in-up" style="animation-delay: 0.3s; perspective: 1000px;">
        <!-- Abstract Dashboard / Phone Composition -->
        <div class="relative w-full max-w-lg aspect-square lg:aspect-auto lg:h-[640px] flex justify-center items-center">
          
          <!-- Large Decorative Circle (Background) -->
          <div :style="backgroundStyle" class="absolute inset-0 bg-gradient-to-br from-primary/10 to-rose-500/5 rounded-full blur-3xl transform scale-90"></div>
          
          <!-- Mockup Element 1: Phone (Midground Layer) -->
          <div :style="midgroundStyle" class="absolute z-20 left-[5%] lg:left-[10%] top-[8%] lg:top-[10%] w-56 sm:w-64 h-[460px] sm:h-[510px] bg-card rounded-[2.5rem] border-[6px] border-border shadow-2xl shadow-black/10 overflow-hidden flex flex-col">
            <!-- Notch -->
            <div class="w-24 h-5 bg-border mx-auto rounded-b-xl absolute top-0 left-1/2 -translate-x-1/2 z-30"></div>
            <!-- Screen Content -->
            <div class="flex-1 bg-slate-50 dark:bg-slate-900 p-4 pt-10 flex flex-col gap-3">
              <!-- Store header mockup -->
              <div class="w-full p-3 bg-primary/10 rounded-2xl flex items-center justify-between">
                <div class="flex items-center gap-2">
                  <div class="w-8 h-8 rounded-xl bg-primary text-white flex items-center justify-center font-black text-xs">C</div>
                  <div>
                    <div class="text-[11px] font-bold text-foreground">ChiiMenu Cafe</div>
                    <div class="text-[9px] text-muted-foreground">📍 โต๊ะ 03</div>
                  </div>
                </div>
                <div class="flex gap-1 text-[9px] font-bold bg-card px-2 py-0.5 rounded-md border shadow-2xs">
                  <span>🇹🇭</span>
                  <span>🇺🇸</span>
                  <span>🇨🇳</span>
                </div>
              </div>

              <!-- Menu Item Cards -->
              <div class="space-y-2.5 mt-1">
                <div class="p-2.5 bg-card border rounded-2xl flex items-center gap-3 shadow-xs">
                  <div class="w-14 h-14 rounded-xl bg-amber-500/20 flex items-center justify-center text-xl shrink-0">🍲</div>
                  <div class="flex-1 min-w-0">
                    <div class="text-xs font-bold text-foreground truncate">ต้มยำกุ้งน้ำข้น</div>
                    <div class="text-[10px] text-muted-foreground truncate">Tom Yum Kung • 冬阴功</div>
                    <div class="text-xs font-black text-primary mt-0.5">฿250</div>
                  </div>
                </div>
                <div class="p-2.5 bg-card border rounded-2xl flex items-center gap-3 shadow-xs">
                  <div class="w-14 h-14 rounded-xl bg-rose-500/20 flex items-center justify-center text-xl shrink-0">🍛</div>
                  <div class="flex-1 min-w-0">
                    <div class="text-xs font-bold text-foreground truncate">ข้าวผัดปูจัมโบ้</div>
                    <div class="text-[10px] text-muted-foreground truncate">Crab Fried Rice • 蟹肉炒饭</div>
                    <div class="text-xs font-black text-primary mt-0.5">฿160</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          <!-- Mockup Element 2: Dashboard Widget (Foreground Layer) -->
          <div :style="foregroundStyle" class="absolute z-30 right-0 lg:right-[2%] bottom-[12%] w-72 sm:w-80 bg-card/95 backdrop-blur-xl rounded-3xl border border-white/20 dark:border-white/10 shadow-2xl shadow-primary/20 p-5">
            <div class="flex items-center gap-3 mb-4 border-b border-border pb-3">
              <div class="w-10 h-10 bg-emerald-500/10 rounded-2xl flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <MessageSquare class="w-5 h-5" />
              </div>
              <div>
                <div class="text-sm font-bold text-foreground">ออเดอร์ใหม่เข้า LINE! 🔔</div>
                <div class="text-xs text-muted-foreground">โต๊ะ 04 • 1 นาทีที่แล้ว</div>
              </div>
            </div>
            <div class="space-y-2 text-xs">
              <div class="flex justify-between items-center">
                <span class="text-foreground font-medium">ต้มยำกุ้งน้ำข้น x1 (เผ็ดกลาง)</span>
                <span class="text-muted-foreground font-bold">฿250</span>
              </div>
              <div class="flex justify-between items-center">
                <span class="text-foreground font-medium">ข้าวผัดปูจัมโบ้ x2</span>
                <span class="text-muted-foreground font-bold">฿320</span>
              </div>
              <div class="pt-2 border-t border-border/60 flex justify-between items-center font-bold text-primary">
                <span>ยอดรวมทั้งหมด</span>
                <span>฿570</span>
              </div>
            </div>
          </div>
          
          <!-- Floating Badge -->
          <div :style="badgeStyle" class="absolute z-40 right-[12%] top-[4%] bg-card px-4 py-3 rounded-2xl border shadow-xl flex items-center gap-2.5 animate-bounce" style="animation-duration: 4s;">
            <LayoutDashboard class="w-5 h-5 text-primary" />
            <div class="text-xs font-bold">จัดการง่ายผ่านมือถือ</div>
          </div>
          
        </div>
      </div>
      
    </main>

    <!-- SECTION 1: LIVE DEMO SHOWCASE (ทดลองใช้งานจริง) -->
    <section id="demo" class="relative z-10 w-full bg-card/60 border-y border-border/60 py-20 px-6 lg:px-12">
      <div class="max-w-7xl mx-auto">
        <div class="text-center max-w-3xl mx-auto mb-14">
          <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-bold mb-3 border border-amber-500/20">
            <Sparkles class="w-3.5 h-3.5" />
            <span>Interactive Live Demo</span>
          </div>
          <h2 class="text-3xl sm:text-4xl font-black text-foreground tracking-tight">
            ลองสัมผัสประสบการณ์จริงของลูกค้า
          </h2>
          <p class="text-sm sm:text-base text-muted-foreground mt-3 font-normal leading-relaxed">
            ไม่ต้องจินตนาการเอง! ลองเปิดเมนูตัวอย่างของร้านค้าในระบบ ChiiMenu สลับภาษา ฟังเสียงอ่านชื่ออาหาร และทดลองสั่งได้ทันที
          </p>
        </div>

        <div class="bg-background rounded-3xl border border-border shadow-xl p-6 sm:p-10 flex flex-col lg:flex-row items-center justify-between gap-10">
          
          <!-- Left: Feature Explanations -->
          <div class="flex-1 space-y-6 text-left">
            <div class="flex items-start gap-4">
              <div class="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0 font-bold text-base mt-1">1</div>
              <div>
                <h3 class="text-base font-bold text-foreground">สแกน QR Code แล้วเปิดได้ทันที</h3>
                <p class="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">ลูกค้าไม่ต้องดาวน์โหลดแอปให้เสียเวลา ไม่ต้องสมัครสมาชิก สแกนปุ๊บ เมนูพร้อมสั่งทันที</p>
              </div>
            </div>

            <div class="flex items-start gap-4">
              <div class="w-10 h-10 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 font-bold text-base mt-1">2</div>
              <div>
                <h3 class="text-base font-bold text-foreground">สลับ 3 ภาษาได้ในเสี้ยววินาที</h3>
                <p class="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">รองรับภาษาไทย 🇹🇭 ภาษาอังกฤษ 🇺🇸 และภาษาจีน 🇨🇳 พร้อมคำอธิบายอาหารและข้อมูลสารก่อภูมิแพ้</p>
              </div>
            </div>

            <div class="flex items-start gap-4">
              <div class="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 font-bold text-base mt-1">3</div>
              <div>
                <h3 class="text-base font-bold text-foreground">มีเสียงอ่านภาษาไทย (TTS) + ปุ่มเรียกพนักงาน</h3>
                <p class="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">นักท่องเที่ยวสามารถกดฟังเสียงอ่านชื่ออาหารเพื่อสั่งกับพนักงาน หรือกดปุ่ม "เรียกพนักงาน / ขอน้ำแข็ง / เช็คบิล" ส่งตรงเข้า LINE ร้านได้</p>
              </div>
            </div>

            <div class="pt-2 flex flex-wrap gap-4">
              <a 
                href="/m/chiimenu-cr" 
                target="_blank" 
                rel="noopener noreferrer"
                class="inline-flex items-center gap-2 px-6 py-3.5 bg-primary text-primary-foreground font-bold rounded-xl shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all text-sm"
              >
                <span>เปิดดูเมนูตัวอย่างบนเบราว์เซอร์</span>
                <ExternalLink class="w-4 h-4" />
              </a>
            </div>
          </div>

          <!-- Right: Interactive QR Code Box -->
          <div class="w-full lg:w-80 bg-card rounded-3xl border border-border p-6 text-center shadow-md flex flex-col items-center">
            <p class="text-xs font-bold text-muted-foreground mb-4">หยิบมือถือมาสแกนเพื่อทดลองจริง</p>
            <div class="w-48 h-48 bg-white p-3 rounded-2xl border-2 border-border/80 shadow-inner flex items-center justify-center">
              <img 
                src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=https://chiimenu.pages.dev/m/chiimenu-cr" 
                alt="ChiiMenu Demo QR Code" 
                class="w-full h-full object-contain"
              />
            </div>
            <p class="text-[11px] text-muted-foreground mt-3 font-medium">
              หรือกดลิงก์ด้านซ้ายเพื่อทดลองบนหน้านี้
            </p>
            <div class="mt-4 pt-4 border-t border-border w-full flex items-center justify-center gap-2 text-xs font-bold text-primary">
              <span>ร้านค้าทดลอง: ChiiMenu</span>
            </div>
          </div>

        </div>
      </div>
    </section>

    <!-- SECTION 2: CORE FEATURES (จุดเด่นแก้ปัญหาตรงจุด) -->
    <section id="features" class="relative z-10 w-full py-20 px-6 lg:px-12 max-w-7xl mx-auto">
      <div class="text-center max-w-3xl mx-auto mb-16">
        <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold mb-3 border border-primary/20">
          <Zap class="w-3.5 h-3.5" />
          <span>Features Matrix</span>
        </div>
        <h2 class="text-3xl sm:text-4xl font-black text-foreground tracking-tight">
          แก้ปัญหาคาใจร้านอาหาร ครบทุกมิติ
        </h2>
        <p class="text-sm sm:text-base text-muted-foreground mt-3 font-normal leading-relaxed">
          ออกแบบจากปัญหาจริงของร้านอาหารในแหล่งท่องเที่ยว ใช้งานง่าย ไม่ซับซ้อน ได้ผลลัพธ์ทันที
        </p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        
        <!-- Feature 1 -->
        <div class="bg-card border border-border/80 rounded-3xl p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between group">
          <div>
            <div class="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center text-2xl font-black mb-5 group-hover:scale-110 transition-transform">
              🌏
            </div>
            <h3 class="text-lg font-bold text-foreground">AI แปลเมนู 3 ภาษาใน 1 คลิก</h3>
            <p class="text-xs sm:text-sm text-muted-foreground mt-2 leading-relaxed font-normal">
              ไม่ต้องเสียเงินจ้างแปลภาษาเล่มละ 5,000 บาท ระบบ AI แปลงชื่ออาหารและคำอธิบายเป็นอังกฤษและจีนให้อัตโนมัติในเสี้ยววินาที
            </p>
          </div>
          <div class="mt-5 pt-4 border-t border-border/50 text-[11px] font-bold text-primary flex items-center gap-1">
            <span>ประหยัดค่าแปลเมนู</span>
          </div>
        </div>

        <!-- Feature 2 -->
        <div class="bg-card border border-border/80 rounded-3xl p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between group">
          <div>
            <div class="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-2xl font-black mb-5 group-hover:scale-110 transition-transform">
              🔔
            </div>
            <h3 class="text-lg font-bold text-foreground">ออเดอร์เด้งเข้า LINE ทันที</h3>
            <p class="text-xs sm:text-sm text-muted-foreground mt-2 leading-relaxed font-normal">
              ไม่ต้องซื้อเครื่อง POS ให้เปลืองเงิน ใช้มือถือเครื่องเดียวรับออเดอร์ แจ้งเตือนเข้าแชท LINE พร้อมยอดเงิน รายการโต๊ะ และโน้ตลูกค้า
            </p>
          </div>
          <div class="mt-5 pt-4 border-t border-border/50 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
            <span>ไม่พลาดทุกออเดอร์</span>
          </div>
        </div>

        <!-- Feature 3 -->
        <div class="bg-card border border-border/80 rounded-3xl p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between group">
          <div>
            <div class="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center text-2xl font-black mb-5 group-hover:scale-110 transition-transform">
              💰
            </div>
            <h3 class="text-lg font-bold text-foreground">0% GP ทั้งทานร้าน & กลับบ้าน</h3>
            <p class="text-xs sm:text-sm text-muted-foreground mt-2 leading-relaxed font-normal">
              รองรับทั้งนั่งทานที่โต๊ะและสั่งกลับบ้าน (Takeaway) ปลดแอกค่า GP 30% เงินโอนผ่าน PromptPay เข้าบัญชีร้านโดยตรง 100% เต็ม
            </p>
          </div>
          <div class="mt-5 pt-4 border-t border-border/50 text-[11px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
            <span>กำไรอยู่กับร้านเต็มๆ</span>
          </div>
        </div>

        <!-- Feature 4 -->
        <div class="bg-card border border-border/80 rounded-3xl p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between group">
          <div>
            <div class="w-12 h-12 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center text-2xl font-black mb-5 group-hover:scale-110 transition-transform">
              📊
            </div>
            <h3 class="text-lg font-bold text-foreground">สถิติยอดขาย & คิวครัวครบชุด</h3>
            <p class="text-xs sm:text-sm text-muted-foreground mt-2 leading-relaxed font-normal">
              หน้าจอครัวจัดการออเดอร์พร้อมเสียงกระดิ่ง, พิมพ์ใบเสร็จ Thermal 58/80mm, และรายงานยอดขายรายวัน/ชั่วโมงเร่งด่วนแบบ BI ครบครัน
            </p>
          </div>
          <div class="mt-5 pt-4 border-t border-border/50 text-[11px] font-bold text-purple-600 dark:text-purple-400 flex items-center gap-1">
            <span>บริหารร้านแบบมืออาชีพ</span>
          </div>
        </div>

      </div>
    </section>

    <!-- SECTION 3: PRICING PACKAGES (ราคาแพ็กเกจ) -->
    <section id="pricing" class="relative z-10 w-full bg-card/40 border-y border-border/60 py-20 px-6 lg:px-12">
      <div class="max-w-7xl mx-auto">
        <div class="text-center max-w-3xl mx-auto mb-16">
          <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold mb-3 border border-emerald-500/20">
            <Wallet class="w-3.5 h-3.5" />
            <span>Transparent Pricing</span>
          </div>
          <h2 class="text-3xl sm:text-4xl font-black text-foreground tracking-tight">
            ราคาโปร่งใส คุ้มค่า จ่ายเมื่อพร้อม
          </h2>
          <p class="text-sm sm:text-base text-muted-foreground mt-3 font-normal leading-relaxed">
            ไม่มีค่าแรกเข้า ไม่มีสัญญาผูกมัด • <strong class="text-foreground">ทดลองใช้งานฟรี 7 วันเต็ม</strong> ก่อนตัดสินใจ
          </p>
          <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
            <div class="bg-primary/10 border border-primary/20 text-primary px-4 py-1.5 rounded-full text-xs font-bold">
              🎉 สิทธิ์พิเศษ: ลด 50% ทันทีสำหรับการชำระเงินครั้งแรกทุกแพ็กเกจ!
            </div>
            <div class="bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 px-4 py-1.5 rounded-full text-xs font-bold">
              ⚡ รอบทดลองพิเศษ: เปิดรับจำกัดเพียง 30 ร้านแรกเท่านั้น
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-5xl mx-auto">
          
          <!-- Package 1: 14 Days -->
          <div class="bg-background border border-border rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-xs hover:shadow-lg transition-all relative">
            <div>
              <div class="text-xs font-bold text-muted-foreground uppercase tracking-wider">ทดลองระยะสั้น</div>
              <h3 class="text-xl font-black text-foreground mt-1">{{ SUBSCRIPTION_PACKAGES['14d'].name }}</h3>
              
              <div class="mt-5 pb-6 border-b border-border/60">
                <div class="flex items-baseline gap-2">
                  <span class="text-3xl sm:text-4xl font-black text-foreground">฿{{ SUBSCRIPTION_PACKAGES['14d'].firstTime }}</span>
                  <span class="text-sm line-through text-muted-foreground">฿{{ SUBSCRIPTION_PACKAGES['14d'].standard }}</span>
                </div>
                <div class="text-xs text-primary font-bold mt-1">สำหรับการต่ออายุครั้งแรก (14 วัน)</div>
              </div>

              <ul class="space-y-3 mt-6 text-xs text-muted-foreground font-medium">
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> เมนู 3 ภาษาแปลด้วย AI ไม่จำกัด</li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> แจ้งเตือนออเดอร์เข้า LINE ทันที</li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> สร้าง QR Code โต๊ะไม่จำกัด</li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> 0% GP รับเงินเต็ม 100%</li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> พิมพ์ใบเสร็จ Thermal 58/80mm</li>
              </ul>
            </div>

            <div class="mt-8">
              <NuxtLink to="/register" class="w-full py-3.5 px-4 bg-muted hover:bg-muted/80 text-foreground font-bold rounded-xl text-center block text-sm transition-all">
                ทดลองใช้ฟรี 7 วัน
              </NuxtLink>
            </div>
          </div>

          <!-- Package 2: 1 Month (POPULAR) -->
          <div class="bg-background border-2 border-primary rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-xl relative scale-105 z-20">
            <div class="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-[11px] font-black px-3.5 py-1 rounded-full shadow-md uppercase tracking-wider">
              ⭐ แนะนำ / ยอดนิยม
            </div>

            <div>
              <div class="text-xs font-bold text-primary uppercase tracking-wider">แพ็กเกจมาตรฐาน</div>
              <h3 class="text-xl font-black text-foreground mt-1">{{ SUBSCRIPTION_PACKAGES['monthly'].name }}</h3>
              
              <div class="mt-5 pb-6 border-b border-border/60">
                <div class="flex items-baseline gap-2">
                  <span class="text-3xl sm:text-4xl font-black text-primary">฿{{ SUBSCRIPTION_PACKAGES['monthly'].firstTime }}</span>
                  <span class="text-sm line-through text-muted-foreground">฿{{ SUBSCRIPTION_PACKAGES['monthly'].standard }}</span>
                </div>
                <div class="text-xs text-emerald-600 dark:text-emerald-400 font-bold mt-1">เฉลี่ยเพียงวันละ ฿4.3 เท่านั้น!</div>
              </div>

              <ul class="space-y-3 mt-6 text-xs text-muted-foreground font-medium">
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> <strong>ครบทุกฟีเจอร์ของระบบ ChiiMenu</strong></li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> เมนู 3 ภาษาแปลด้วย AI ไม่จำกัด</li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> แจ้งเตือนออเดอร์เข้า LINE ทันที</li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> หน้าจอครัว KDS + เสียงกระดิ่ง</li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> แดชบอร์ดสรุปยอดขายและชั่วโมงพีค</li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> ปริ้น QR Batch ZIP ครบทุกโต๊ะในคลิกเดียว</li>
              </ul>
            </div>

            <div class="mt-8">
              <NuxtLink to="/register" class="w-full py-3.5 px-4 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl text-center block text-sm transition-all shadow-md shadow-primary/25">
                เริ่มทดลองใช้ฟรี 7 วัน
              </NuxtLink>
            </div>
          </div>

          <!-- Package 3: 1 Year -->
          <div class="bg-background border border-border rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-xs hover:shadow-lg transition-all relative">
            <div>
              <div class="text-xs font-bold text-muted-foreground uppercase tracking-wider">สุดคุ้มระยะยาว</div>
              <h3 class="text-xl font-black text-foreground mt-1">{{ SUBSCRIPTION_PACKAGES['yearly'].name }}</h3>
              
              <div class="mt-5 pb-6 border-b border-border/60">
                <div class="flex items-baseline gap-2">
                  <span class="text-3xl sm:text-4xl font-black text-foreground">฿{{ SUBSCRIPTION_PACKAGES['yearly'].firstTime }}</span>
                  <span class="text-sm line-through text-muted-foreground">฿{{ SUBSCRIPTION_PACKAGES['yearly'].standard }}</span>
                </div>
                <div class="text-xs text-primary font-bold mt-1">ประหยัดทันที ฿1,295 (คุ้มค่าที่สุด)</div>
              </div>

              <ul class="space-y-3 mt-6 text-xs text-muted-foreground font-medium">
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> ใช้งานยาวนาน 365 วันเต็ม</li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> ครบทุกฟีเจอร์ระดับพรีเมียม</li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> บริการ Support ดูแลพิเศษทาง LINE</li>
                <li class="flex items-center gap-2 text-foreground"><Check class="w-4 h-4 text-emerald-500 shrink-0" /> ออกใบเสร็จรับเงินทางภาษีถูกต้อง</li>
              </ul>
            </div>

            <div class="mt-8">
              <NuxtLink to="/register" class="w-full py-3.5 px-4 bg-muted hover:bg-muted/80 text-foreground font-bold rounded-xl text-center block text-sm transition-all">
                ทดลองใช้ฟรี 7 วัน
              </NuxtLink>
            </div>
          </div>

        </div>
      </div>
    </section>

    <!-- SECTION 4: FAQ (คำถามที่พบบ่อย) -->
    <section id="faq" class="relative z-10 w-full py-20 px-6 lg:px-12 max-w-4xl mx-auto">
      <div class="text-center mb-14">
        <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold mb-3 border border-primary/20">
          <HelpCircle class="w-3.5 h-3.5" />
          <span>Frequently Asked Questions</span>
        </div>
        <h2 class="text-3xl sm:text-4xl font-black text-foreground tracking-tight">
          คำถามที่พบบ่อย
        </h2>
        <p class="text-sm text-muted-foreground mt-2">
          มีข้อสงสัยเกี่ยวกับการใช้งาน ChiiMenu? เรามีคำตอบให้คุณ
        </p>
      </div>

      <div class="space-y-3">
        <div 
          v-for="(faq, idx) in faqs" 
          :key="idx"
          class="bg-card border border-border/80 rounded-2xl overflow-hidden transition-all"
        >
          <button 
            type="button"
            @click="toggleFaq(idx)"
            class="w-full p-5 text-left flex items-center justify-between gap-4 font-bold text-sm sm:text-base text-foreground hover:text-primary transition-colors cursor-pointer"
          >
            <span>{{ faq.q }}</span>
            <ChevronDown 
              class="w-4 h-4 text-muted-foreground transition-transform duration-200 shrink-0" 
              :class="{ 'rotate-180 text-primary': activeFaq === idx }" 
            />
          </button>
          
          <div 
            v-if="activeFaq === idx" 
            class="px-5 pb-5 text-xs sm:text-sm text-muted-foreground leading-relaxed border-t border-border/40 pt-3 animate-in fade-in duration-200"
          >
            {{ faq.a }}
          </div>
        </div>
      </div>
    </section>

    <!-- SECTION 5: FINAL CTA BANNER -->
    <section class="relative z-10 w-full px-6 lg:px-12 pb-20 max-w-7xl mx-auto">
      <div class="bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-3xl p-8 sm:p-14 text-center border border-slate-800 shadow-2xl relative overflow-hidden">
        <div class="absolute -top-24 -right-24 w-72 h-72 bg-primary/20 rounded-full blur-3xl pointer-events-none"></div>
        <div class="absolute -bottom-24 -left-24 w-72 h-72 bg-rose-500/20 rounded-full blur-3xl pointer-events-none"></div>

        <h2 class="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight mb-4 text-white">
          พร้อมยกระดับร้านอาหารของคุณแล้วหรือยัง?
        </h2>
        <p class="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto mb-8 leading-relaxed font-normal">
          เริ่มสร้างเมนู QR 3 ภาษาของร้านคุณวันนี้ ไม่ต้องลงแอป ไม่ต้องซื้อเครื่องใหม่ เริ่มต้นใช้งานได้ภายใน 5 นาที
        </p>

        <div class="flex flex-col sm:flex-row items-center justify-center gap-4">
          <NuxtLink to="/register" class="w-full sm:w-auto px-8 py-4 bg-primary text-white font-bold rounded-2xl hover:bg-primary/90 transition-all shadow-xl shadow-primary/25 hover:-translate-y-0.5 text-base flex justify-center items-center gap-2">
            <span>สมัครทดลองใช้งานฟรี 7 วัน</span>
            <ArrowRight class="w-4 h-4" />
          </NuxtLink>
          <a href="https://line.me/R/ti/p/@819wgrsj" target="_blank" rel="noopener noreferrer" class="w-full sm:w-auto px-6 py-4 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-2xl border border-slate-700 transition-all text-base flex justify-center items-center gap-2">
            <span>สอบถามทีมงานผ่าน LINE</span>
          </a>
        </div>
      </div>
    </section>

    <!-- Footer -->
    <footer class="relative z-10 bg-slate-950 dark:bg-black text-slate-300 py-16 lg:py-20 border-t border-slate-900">
      <div class="w-full max-w-7xl mx-auto px-6 lg:px-12">
        <div class="grid grid-cols-1 md:grid-cols-4 gap-12 lg:gap-8">
          
          <!-- Brand -->
          <div class="md:col-span-2">
            <div class="flex items-center gap-3 mb-6">
              <img src="/logo-icon.png" alt="ChiiMenu" class="w-10 h-10 rounded-2xl object-contain shadow-md shadow-primary/20">
              <span class="text-2xl font-black tracking-tight text-white">ChiiMenu</span>
            </div>
            <p class="text-slate-400 max-w-sm mb-8 leading-relaxed text-sm">
              แพลตฟอร์มจัดการร้านอาหารเพื่อยุคดิจิทัล ลดข้อผิดพลาด เพิ่มยอดขาย ด้วยเมนูอัจฉริยะ 3 ภาษาที่เข้าถึงลูกค้าได้ทุกชาติทุกภาษา
            </p>
            <div class="flex gap-4 text-slate-400">
              <a href="#" class="w-10 h-10 rounded-full bg-slate-900 flex items-center justify-center hover:bg-primary hover:text-white transition-all hover:-translate-y-1">
                <Globe class="w-5 h-5" />
              </a>
              <a href="https://line.me/R/ti/p/@819wgrsj" target="_blank" rel="noopener noreferrer" class="w-10 h-10 rounded-full bg-slate-900 flex items-center justify-center hover:bg-primary hover:text-white transition-all hover:-translate-y-1">
                <MessageSquare class="w-5 h-5" />
              </a>
            </div>
          </div>

          <!-- Links -->
          <div>
            <h4 class="text-white font-bold mb-6 text-sm">บริการของเรา</h4>
            <ul class="space-y-3.5 text-sm font-medium">
              <li><NuxtLink to="/login" class="hover:text-primary transition-colors">เข้าสู่ระบบร้านค้า</NuxtLink></li>
              <li><NuxtLink to="/register" class="hover:text-primary transition-colors">ทดลองใช้งานฟรี 7 วัน</NuxtLink></li>
              <li><a href="#demo" class="hover:text-primary transition-colors">เมนูตัวอย่าง (Live Demo)</a></li>
              <li><a href="#pricing" class="hover:text-primary transition-colors">ราคาแพ็กเกจ</a></li>
              <li><a href="#faq" class="hover:text-primary transition-colors">คำถามที่พบบ่อย (FAQ)</a></li>
            </ul>
          </div>
          
          <div>
            <h4 class="text-white font-bold mb-6 text-sm">ช่วยเหลือ & ข้อมูล</h4>
            <ul class="space-y-3.5 text-sm font-medium">
              <li><a href="https://line.me/R/ti/p/@819wgrsj" target="_blank" rel="noopener noreferrer" class="hover:text-primary transition-colors flex items-center gap-2">
                <span>💬 LINE Support</span>
                <span class="text-xs bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-md font-mono">@819wgrsj</span>
              </a></li>
              <li><NuxtLink to="/privacy" class="hover:text-primary transition-colors">นโยบายความเป็นส่วนตัว (Privacy Policy)</NuxtLink></li>
              <li>
                <button
                  type="button"
                  @click="openCookieSettings"
                  class="hover:text-primary transition-colors cursor-pointer text-left inline-flex items-center gap-1.5"
                >
                  <span>ตั้งค่าคุกกี้ (Cookie settings)</span>
                </button>
              </li>
            </ul>
          </div>

        </div>

        <div class="mt-16 pt-8 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-medium text-slate-500">
          <div>&copy; {{ new Date().getFullYear() }} ChiiMenu. All rights reserved.</div>
          <div class="flex items-center gap-2">
            <span>Made with</span>
            <span class="text-rose-500 animate-pulse">❤️</span>
            <span>for Restaurants in Thailand</span>
          </div>
        </div>
      </div>
    </footer>
  </div>
</template>

<style scoped>
@keyframes fade-in-up {
  0% {
    opacity: 0;
    transform: translateY(20px);
  }
  100% {
    opacity: 1;
    transform: translateY(0);
  }
}
.animate-fade-in-up {
  animation: fade-in-up 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  opacity: 0;
}
</style>
