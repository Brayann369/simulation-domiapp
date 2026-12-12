<script setup lang="ts">
// Selector de una dirección del servicio (CU-17): búsqueda con geocodificación simulada,
// "Usar mi ubicación", direcciones guardadas y "Marcar en el mapa". Marca "Fuera del pueblo" (RN-34).
import { computed, ref, useId, watch } from 'vue'
import { Bookmark, LocateFixed, MapPinned, Search, X } from 'lucide-vue-next'
import { api, type LugarServicio } from '@/api'
import type { Direccion, DireccionGuardada, Punto } from '@/domain/types'
import UiBadge from './UiBadge.vue'
import UiButton from './UiButton.vue'
import UiBottomSheet from './UiBottomSheet.vue'
import UiMap from './UiMap.vue'

const props = withDefaults(
  defineProps<{
    etiqueta: string
    /** Punto de "Usar mi ubicación" y centro del mapa. */
    centro: Punto
    municipioId?: string
    guardadas?: DireccionGuardada[]
    /** Marcador del mapa: origen (A) o destino (B). */
    marca?: 'origen' | 'destino'
    placeholder?: string
  }>(),
  { guardadas: () => [], marca: 'origen', placeholder: 'Busca una dirección o lugar' },
)
const lugar = defineModel<LugarServicio | null>({ default: null })

const id = useId()
const busqueda = ref('')
const resultados = ref<Direccion[]>([])
const buscando = ref(false)
const fuera = ref(false)
const ubicando = ref(false)

let espera: ReturnType<typeof setTimeout> | undefined
watch(busqueda, (q) => {
  clearTimeout(espera)
  if (q.trim().length < 2) {
    resultados.value = []
    return
  }
  espera = setTimeout(async () => {
    buscando.value = true
    try {
      resultados.value = await api.geo.buscarDirecciones(q, props.municipioId)
    } catch {
      resultados.value = []
    } finally {
      buscando.value = false
    }
  }, 250)
})

// Cada vez que cambia el punto elegido, pregunta si queda fuera del casco urbano.
watch(
  () => lugar.value?.punto,
  async (p) => {
    fuera.value = false
    if (!p) return
    try {
      const r = await api.geo.describirPunto(p)
      if (lugar.value?.punto === p) fuera.value = r.fueraDelPueblo
    } catch {
      // sin dato: no se muestra la insignia
    }
  },
  { immediate: true },
)

function elegir(texto: string, punto: Punto) {
  lugar.value = { texto, punto }
  busqueda.value = ''
  resultados.value = []
}

async function usarMiUbicacion() {
  ubicando.value = true
  try {
    const r = await api.geo.describirPunto(props.centro)
    elegir(`Mi ubicación · ${r.texto}`, props.centro)
  } catch {
    elegir('Mi ubicación', props.centro)
  } finally {
    ubicando.value = false
  }
}

// ---------- marcar en el mapa ----------
const hojaMapa = ref(false)
const puntoMapa = ref<Punto>(props.centro)
const textoMapa = ref('')
const fueraMapa = ref(false)
const describiendo = ref(false)

function abrirMapa() {
  puntoMapa.value = lugar.value?.punto ?? props.centro
  textoMapa.value = ''
  fueraMapa.value = false
  hojaMapa.value = true
}

async function alTocarMapa(p: Punto) {
  puntoMapa.value = p
  describiendo.value = true
  try {
    const r = await api.geo.describirPunto(p)
    if (puntoMapa.value === p) {
      textoMapa.value = r.texto
      fueraMapa.value = r.fueraDelPueblo
    }
  } finally {
    describiendo.value = false
  }
}

function usarPuntoMapa() {
  elegir(textoMapa.value || 'Punto en el mapa', puntoMapa.value)
  hojaMapa.value = false
}

const CHIP =
  'inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-medium text-stone-700 ring-1 ring-stone-200 active:bg-stone-100 disabled:opacity-50'
const marcadorMapa = computed(() => [{ id: 'pin', punto: puntoMapa.value, tipo: props.marca }])
</script>

<template>
  <div class="flex flex-col gap-2">
    <label :for="id" class="text-sm font-medium text-stone-700">{{ etiqueta }}</label>

    <!-- Elegida -->
    <div v-if="lugar" class="flex items-start gap-3 rounded-2xl bg-white p-3 ring-1 ring-stone-200">
      <span
        class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
        :class="marca === 'origen' ? 'bg-green-600' : 'bg-red-600'"
        aria-hidden="true"
      >{{ marca === 'origen' ? 'A' : 'B' }}</span>
      <div class="min-w-0 flex-1">
        <p class="font-medium break-words">{{ lugar.texto }}</p>
        <UiBadge v-if="fuera" tono="alerta" class="mt-1">Fuera del pueblo</UiBadge>
      </div>
      <button
        :id="id"
        type="button"
        class="-m-1 flex size-11 shrink-0 items-center justify-center rounded-full text-stone-500 active:bg-stone-100"
        :aria-label="`Cambiar ${etiqueta.toLowerCase()}`"
        @click="lugar = null"
      >
        <X class="size-5" aria-hidden="true" />
      </button>
    </div>

    <!-- Sin elegir -->
    <template v-else>
      <div class="relative">
        <div class="flex items-center rounded-2xl bg-stone-100 ring-1 ring-transparent transition focus-within:bg-white focus-within:ring-marca-400">
          <Search class="ml-4 size-5 shrink-0 text-stone-400" aria-hidden="true" />
          <input
            :id="id"
            v-model="busqueda"
            type="search"
            inputmode="search"
            autocomplete="off"
            :placeholder="placeholder"
            class="min-h-13 w-full bg-transparent px-3 text-base outline-none placeholder:text-stone-400"
          />
        </div>
        <ul v-if="resultados.length" class="tarjeta absolute inset-x-0 top-full z-[600] mt-1 max-h-64 overflow-y-auto">
          <li v-for="r in resultados" :key="r.id">
            <button type="button" class="min-h-11 w-full px-4 py-3 text-left active:bg-stone-50" @click="elegir(r.texto, r.punto)">
              <p class="text-sm font-medium">{{ r.texto }}</p>
              <p v-if="r.referencia || r.rural" class="text-xs text-stone-500">
                {{ r.referencia }}<template v-if="r.rural"> · Zona rural</template>
              </p>
            </button>
          </li>
        </ul>
        <p v-else-if="!buscando && busqueda.trim().length >= 2" class="mt-1 px-1 text-sm text-stone-500">
          No la encontramos. Prueba marcándola en el mapa.
        </p>
      </div>

      <div class="flex flex-wrap gap-2">
        <button type="button" :class="CHIP" :disabled="ubicando" @click="usarMiUbicacion">
          <LocateFixed class="size-4" aria-hidden="true" /> Usar mi ubicación
        </button>
        <button type="button" :class="CHIP" @click="abrirMapa">
          <MapPinned class="size-4" aria-hidden="true" /> Marcar en el mapa
        </button>
        <button v-for="g in guardadas.filter((x) => !x.sinPunto)" :key="g.id" type="button" :class="CHIP" @click="elegir(`${g.etiqueta} · ${g.texto}`, g.punto)">
          <Bookmark class="size-4" aria-hidden="true" /> {{ g.etiqueta }}
        </button>
      </div>
    </template>

    <UiBottomSheet v-model="hojaMapa" :titulo="etiqueta">
      <div class="overflow-hidden rounded-2xl ring-1 ring-stone-200">
        <UiMap :centro="puntoMapa" :marcadores="marcadorMapa" seleccionable alto="300px" @elegir="alTocarMapa" />
      </div>
      <p class="mt-3 min-h-6 text-sm" :class="textoMapa ? 'font-medium' : 'text-stone-500'">
        {{ describiendo ? 'Buscando la dirección…' : textoMapa || 'Toca el mapa para marcar el punto exacto.' }}
      </p>
      <UiBadge v-if="fueraMapa" tono="alerta" class="mt-1">Fuera del pueblo</UiBadge>
      <UiButton bloque class="mt-4" :deshabilitado="!textoMapa || describiendo" @click="usarPuntoMapa">Usar este punto</UiButton>
    </UiBottomSheet>
  </div>
</template>

