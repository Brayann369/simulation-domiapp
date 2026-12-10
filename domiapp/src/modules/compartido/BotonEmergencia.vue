<script setup lang="ts">
// CU-64 / RN-37: botón de emergencia en traslados, para cliente y domiciliario.
// Se activa manteniendo presionado 2 s (con el dedo, el mouse o Enter/Espacio); un toque corto solo
// explica cómo usarlo. Llama a api.servicios.emergencia(servicioId), vibra y muestra la hoja
// "Alerta enviada" con el botón para llamar al 123.
// La espera de 2 s es del gesto (tiempo real de la mano), no del reloj simulado del negocio.
import { computed, onBeforeUnmount, ref, useId } from 'vue'
import { LoaderCircle, Phone, Siren } from 'lucide-vue-next'
import { api, mensajeDe } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { vibrar } from '@/platform/notifier'

const props = defineProps<{ servicioId: string }>()

const MANTENER_MS = 2000
const sesion = useSesion()
const toasts = useToasts()
const idAyuda = useId()

const presionando = ref(false)
const pista = ref(false)
const enviando = ref(false)
const hoja = ref(false)
const contactoAvisado = ref(false)

let temporizador: ReturnType<typeof setTimeout> | undefined
let temporizadorPista: ReturnType<typeof setTimeout> | undefined

function empezar() {
  if (enviando.value || presionando.value) return
  pista.value = false
  presionando.value = true
  vibrar(30)
  temporizador = setTimeout(() => {
    temporizador = undefined
    presionando.value = false
    void activar()
  }, MANTENER_MS)
}

function soltar() {
  if (!presionando.value) return
  presionando.value = false
  if (temporizador) {
    clearTimeout(temporizador)
    temporizador = undefined
    // Lo soltó antes de tiempo: explica cómo se usa.
    pista.value = true
    clearTimeout(temporizadorPista)
    temporizadorPista = setTimeout(() => (pista.value = false), 3000)
  }
}

function alTeclear(e: KeyboardEvent) {
  if (e.key !== 'Enter' && e.key !== ' ') return
  e.preventDefault()
  if (!e.repeat) empezar()
}
function alSoltarTecla(e: KeyboardEvent) {
  if (e.key !== 'Enter' && e.key !== ' ') return
  e.preventDefault()
  soltar()
}

async function activar() {
  enviando.value = true
  vibrar([300, 100, 300, 100, 300], { forzar: true })
  try {
    const r = await api.servicios.emergencia(props.servicioId)
    contactoAvisado.value = r.contactoAvisado
    hoja.value = true
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    enviando.value = false
  }
}

const textoAviso = computed(() => {
  if (!contactoAvisado.value) return 'Avisamos a DomiApp con tu ubicación.'
  const contacto = sesion.cliente?.contactoConfianza?.nombre
  return contacto
    ? `Avisamos a DomiApp con tu ubicación y a ${contacto}, tu contacto de confianza.`
    : 'Avisamos a DomiApp con tu ubicación y al contacto de confianza del cliente.'
})

onBeforeUnmount(() => {
  clearTimeout(temporizador)
  clearTimeout(temporizadorPista)
})

// Anillo que se llena en 2 s mientras se mantiene presionado.
const R = 17
const LARGO = 2 * Math.PI * R
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <button
      type="button"
      class="relative flex min-h-16 w-full touch-none items-center justify-center gap-3 rounded-2xl bg-red-600 px-5 text-lg font-extrabold text-white shadow-lg shadow-red-600/30 transition select-none [-webkit-touch-callout:none] focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-red-300 disabled:opacity-70"
      :class="presionando && 'scale-[0.98] bg-red-700'"
      :aria-describedby="idAyuda"
      :aria-busy="enviando"
      :disabled="enviando"
      @pointerdown.prevent="empezar"
      @pointerup="soltar"
      @pointerleave="soltar"
      @pointercancel="soltar"
      @keydown="alTeclear"
      @keyup="alSoltarTecla"
      @blur="soltar"
      @contextmenu.prevent
    >
      <span class="relative flex size-10 shrink-0 items-center justify-center" aria-hidden="true">
        <svg viewBox="0 0 40 40" class="absolute inset-0 size-10 -rotate-90">
          <circle cx="20" cy="20" :r="R" fill="none" stroke="rgb(255 255 255 / 0.3)" stroke-width="4" />
          <circle
            cx="20"
            cy="20"
            :r="R"
            fill="none"
            stroke="white"
            stroke-width="4"
            stroke-linecap="round"
            :stroke-dasharray="LARGO"
            :stroke-dashoffset="presionando ? 0 : LARGO"
            :style="{ transition: presionando ? `stroke-dashoffset ${MANTENER_MS}ms linear` : 'stroke-dashoffset 150ms ease-out' }"
          />
        </svg>
        <LoaderCircle v-if="enviando" class="size-5 animate-spin" />
        <Siren v-else class="size-5" />
      </span>
      {{ enviando ? 'Enviando alerta…' : 'Emergencia' }}
    </button>
    <p :id="idAyuda" class="text-center text-sm" :class="pista ? 'font-semibold text-red-700' : 'text-stone-500'" aria-live="polite">
      {{ pista ? 'Mantén presionado 2 s' : 'Mantén presionado 2 s para pedir ayuda' }}
    </p>
  </div>

  <UiBottomSheet v-model="hoja" titulo="Alerta enviada">
    <div class="flex flex-col items-center gap-3 text-center">
      <span class="flex size-16 items-center justify-center rounded-full bg-red-50 text-red-600" aria-hidden="true">
        <Siren class="size-8" />
      </span>
      <p class="text-stone-700" role="status">{{ textoAviso }}</p>
      <p class="text-sm text-stone-500">Si estás en peligro, llama ya a la línea de emergencias.</p>
    </div>
    <div class="mt-5 flex flex-col gap-2">
      <a
        href="tel:123"
        class="flex min-h-16 items-center justify-center gap-2 rounded-2xl bg-red-600 text-lg font-extrabold text-white shadow-lg shadow-red-600/30 active:scale-[0.98]"
      >
        <Phone class="size-6" aria-hidden="true" /> Llamar al 123
      </a>
      <UiButton bloque variante="fantasma" @click="hoja = false">Cerrar</UiButton>
    </div>
  </UiBottomSheet>
</template>
