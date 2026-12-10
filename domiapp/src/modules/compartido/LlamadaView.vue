<script setup lang="ts">
// CU-29: llamada simulada a través de DomiApp, sin mostrar números (RN-22).
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Mic, MicOff, PhoneOff, Volume2 } from 'lucide-vue-next'
import { api, mensajeDe, type VistaServicio } from '@/api'
import UiAvatar from '@/design/UiAvatar.vue'
import { useAhora } from '@/composables/useAhora'
import { nombreCorto } from '@/domain/formato'

const route = useRoute()
const router = useRouter()
const id = String(route.params.id)
const ahora = useAhora()

type Fase = 'llamando' | 'conectada' | 'sin_respuesta' | 'error'
const fase = ref<Fase>('llamando')
const vista = ref<VistaServicio | null>(null)
const conectadaEn = ref<number | null>(null)
const detalle = ref('')
const silencio = ref(false)
const altavoz = ref(false)

const otro = computed(() => (vista.value ? (vista.value.soy === 'cliente' ? vista.value.prestador : vista.value.cliente) : undefined))
const nombre = computed(() => (otro.value ? nombreCorto(otro.value.nombre) : vista.value?.soy === 'prestador' ? 'Cliente' : 'Domiciliario'))

onMounted(async () => {
  try {
    vista.value = await api.servicios.obtener(id)
    if (!vista.value.puede.llamar) {
      fase.value = 'error'
      detalle.value = 'La llamada ya no está disponible para este servicio.'
      return
    }
    const r = await api.servicios.llamar(id)
    if (r.conectada) {
      fase.value = 'conectada'
      conectadaEn.value = api.reloj.ahora()
    } else fase.value = 'sin_respuesta'
  } catch (e) {
    fase.value = 'error'
    detalle.value = mensajeDe(e)
  }
})

const dos = (n: number) => String(n).padStart(2, '0')
const duracion = computed(() => {
  if (!conectadaEn.value) return '00:00'
  const s = Math.max(0, Math.floor((ahora.value - conectadaEn.value) / 1000))
  return `${dos(Math.floor(s / 60))}:${dos(s % 60)}`
})
const estadoTexto = computed(
  () =>
    ({
      llamando: 'Llamando…',
      conectada: duracion.value,
      sin_respuesta: 'No contestó. Intenta por el chat.',
      error: detalle.value,
    })[fase.value],
)

function colgar() {
  if (window.history.state?.back) router.back()
  else void router.replace(vista.value?.soy === 'prestador' ? `/p/servicio/${id}` : `/c/servicio/${id}`)
}
</script>

<template>
  <main class="pt-seguro pb-seguro contenedor-movil fixed inset-0 z-50 flex flex-col items-center bg-gradient-to-b from-tinta to-black px-6 text-white">
    <p class="mt-10 text-sm text-white/70">Llamando a través de DomiApp</p>
    <div class="mt-10 flex flex-col items-center gap-4">
      <div class="relative">
        <span v-if="fase === 'llamando'" class="absolute inset-0 animate-ping rounded-full bg-white/20" aria-hidden="true" />
        <UiAvatar :nombre="nombre" :foto="otro?.foto" :tamano="120" />
      </div>
      <h1 class="text-center text-2xl font-bold">{{ nombre }}</h1>
      <p class="min-h-6 text-center text-white/80 tabular-nums" role="status" aria-live="polite">{{ estadoTexto }}</p>
      <p class="text-center text-xs text-white/50">Ninguno ve el número del otro</p>
    </div>

    <div class="mt-auto mb-12 flex w-full max-w-xs flex-col items-center gap-10">
      <div class="flex w-full justify-around">
        <button
          type="button"
          class="flex flex-col items-center gap-2 text-sm disabled:opacity-40"
          :aria-pressed="silencio"
          :disabled="fase !== 'conectada'"
          @click="silencio = !silencio"
        >
          <span class="flex size-16 items-center justify-center rounded-full" :class="silencio ? 'bg-white text-tinta' : 'bg-white/15'">
            <MicOff v-if="silencio" class="size-7" /><Mic v-else class="size-7" />
          </span>
          Silenciar
        </button>
        <button
          type="button"
          class="flex flex-col items-center gap-2 text-sm disabled:opacity-40"
          :aria-pressed="altavoz"
          :disabled="fase !== 'conectada'"
          @click="altavoz = !altavoz"
        >
          <span class="flex size-16 items-center justify-center rounded-full" :class="altavoz ? 'bg-white text-tinta' : 'bg-white/15'">
            <Volume2 class="size-7" />
          </span>
          Altavoz
        </button>
      </div>
      <button type="button" class="flex flex-col items-center gap-2 text-sm" aria-label="Colgar" @click="colgar">
        <span class="flex size-18 items-center justify-center rounded-full bg-rose-600 shadow-lg shadow-rose-900/40 active:scale-95">
          <PhoneOff class="size-8" />
        </span>
        Colgar
      </button>
    </div>
  </main>
</template>
