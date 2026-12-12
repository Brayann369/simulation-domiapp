<script setup lang="ts">
// Diseño 2: la dirección como hoy, más escribirla tal cual, agregar referencia y guardarla.
import { computed, ref, useId, watch } from 'vue'
import { Bookmark, BookmarkPlus, LocateFixed, MapPinned, MessageSquarePlus, PencilLine, Search, X } from 'lucide-vue-next'
import UiBadge from '@/design/UiBadge.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiMap from '@/design/UiMap.vue'
import { referenciaVacia } from '@/domain/rules/llevarme'
import type { DireccionGuardada, Lugar, Municipio } from '@/domain/types'
import HojaGuardar from './HojaGuardar.vue'
import Referencia2 from './Referencia2.vue'
import { AVISO_SIN_PUNTO, useDireccion, usePuntoMapa } from './useDireccion'

const props = withDefaults(
  defineProps<{
    etiqueta: string
    marca: 'origen' | 'destino'
    municipio: Municipio
    guardadas: DireccionGuardada[]
    error?: string | null
    /** Advertencia propia del servicio si la dirección no está en el mapa. También avisa mientras escribe. */
    aviso?: string
    conVideo?: boolean
  }>(),
  { conVideo: true },
)
const lugar = defineModel<Lugar | null>({ default: null })
const busqueda = defineModel<string>('texto', { default: '' })
const id = useId()

const { resultados, buscando, fuera, ubicando, elegir, elegirGuardada, usarEscrita, usarMiUbicacion, guardada, referenciaCambio, actualizando, actualizarGuardada } =
  useDireccion(lugar, busqueda, () => props.municipio.centro, () => props.municipio.id, () => props.guardadas)

// ---------- referencia ----------
const abierta = ref(false)
const conReferencia = computed(() => abierta.value || !!lugar.value?.sinPunto || !referenciaVacia(lugar.value?.referencia))
watch(() => lugar.value?.texto, () => (abierta.value = false))
const referencia = computed({
  get: () => lugar.value?.referencia,
  set: (r) => {
    if (lugar.value) lugar.value = { ...lugar.value, referencia: r }
  },
})

// ---------- mapa ----------
const hojaMapa = ref(false)
const mapa = usePuntoMapa()
const { punto: puntoMapa, texto: textoMapa, fuera: fueraMapa, describiendo } = mapa
function abrirMapa() {
  mapa.limpiar()
  hojaMapa.value = true
}
function usarPuntoMapa() {
  if (!puntoMapa.value) return
  elegir({ id: 'mapa', municipioId: props.municipio.id, texto: textoMapa.value, punto: puntoMapa.value })
  hojaMapa.value = false
}

const hojaGuardar = ref(false)
const CHIP =
  'inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-medium text-stone-700 ring-1 ring-stone-200 active:bg-stone-100 disabled:opacity-50'
</script>

<template>
  <section class="flex flex-col gap-2" :aria-label="etiqueta">
    <label :for="id" class="text-sm font-medium text-stone-700">{{ etiqueta }}</label>

    <!-- Elegida -->
    <div v-if="lugar" class="tarjeta flex flex-col gap-3 p-3">
      <div class="flex items-start gap-3">
        <span class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" :class="marca === 'origen' ? 'bg-green-700' : 'bg-red-600'" aria-hidden="true">{{ marca === 'origen' ? 'A' : 'B' }}</span>
        <div class="min-w-0 flex-1">
          <p class="font-medium break-words">{{ lugar.texto }}</p>
          <UiBadge v-if="lugar.sinPunto" tono="alerta" class="mt-1">No está en el mapa</UiBadge>
          <UiBadge v-else-if="fuera" tono="alerta" class="mt-1">Fuera del pueblo</UiBadge>
        </div>
        <button :id="id" type="button" class="-m-1 flex size-11 shrink-0 items-center justify-center rounded-full text-stone-500 active:bg-stone-100" :aria-label="`Cambiar ${etiqueta.toLowerCase()}`" @click="lugar = null">
          <X class="size-5" aria-hidden="true" />
        </button>
      </div>

      <p v-if="lugar.sinPunto && (!aviso || referenciaVacia(lugar.referencia))" class="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">{{ aviso ?? AVISO_SIN_PUNTO }}</p>
      <Referencia2 v-if="conReferencia" v-model="referencia" :titulo="marca === 'origen' ? 'Punto de recogida' : 'Destino'" :con-video="conVideo" />

      <div class="flex flex-wrap gap-2">
        <button v-if="!conReferencia" type="button" :class="CHIP" @click="abierta = true"><MessageSquarePlus class="size-4" aria-hidden="true" /> Agregar referencia</button>
        <button v-if="!guardada" type="button" :class="CHIP" @click="hojaGuardar = true"><BookmarkPlus class="size-4" aria-hidden="true" /> Guardar esta dirección</button>
        <button v-else-if="referenciaCambio" type="button" :class="CHIP" :disabled="actualizando" @click="actualizarGuardada"><BookmarkPlus class="size-4" aria-hidden="true" /> Actualizar "{{ guardada.etiqueta }}"</button>
      </div>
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
            autocomplete="off"
            maxlength="120"
            placeholder="Busca o escribe la dirección"
            class="min-h-13 w-full min-w-0 bg-transparent px-3 text-base outline-none placeholder:text-stone-400"
            @keydown.enter.prevent="!buscando && !resultados.length && usarEscrita()"
          />
        </div>
        <div v-if="busqueda.trim().length >= 2 && !buscando" class="tarjeta mt-1 max-h-72 overflow-y-auto">
          <ul>
            <li v-for="r in resultados" :key="r.id">
              <button type="button" class="min-h-11 w-full px-4 py-3 text-left active:bg-stone-50" @click="elegir(r)">
                <span class="block text-sm font-medium">{{ r.texto }}</span>
                <span v-if="r.referencia || r.rural" class="block text-xs text-stone-500">{{ r.referencia }}<template v-if="r.rural"> · Zona rural</template></span>
              </button>
            </li>
          </ul>
          <p v-if="aviso && !resultados.length" class="bg-amber-50 px-4 py-2.5 text-sm text-amber-800" role="status">No encontramos esta dirección en el mapa.</p>
          <button type="button" class="flex min-h-13 w-full items-center gap-3 border-t border-stone-100 px-4 py-2 text-left active:bg-stone-50" @click="usarEscrita">
            <PencilLine class="size-5 shrink-0 text-marca-500" aria-hidden="true" />
            <span class="min-w-0 flex-1">
              <span class="block text-sm font-semibold text-marca-700">Usar lo que escribí</span>
              <span class="block truncate text-xs text-stone-500">{{ busqueda.trim() }}</span>
            </span>
          </button>
        </div>
      </div>

      <div class="flex flex-wrap gap-2">
        <button type="button" :class="CHIP" :disabled="ubicando" @click="usarMiUbicacion"><LocateFixed class="size-4" aria-hidden="true" /> Usar mi ubicación</button>
        <button type="button" :class="CHIP" @click="abrirMapa"><MapPinned class="size-4" aria-hidden="true" /> Marcar en el mapa</button>
        <button v-for="g in guardadas" :key="g.id" type="button" :class="CHIP" class="max-w-full" @click="elegirGuardada(g)"><Bookmark class="size-4 shrink-0" aria-hidden="true" /> <span class="truncate">{{ g.etiqueta }}</span></button>
      </div>
    </template>
    <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>

    <UiBottomSheet v-model="hojaMapa" :titulo="etiqueta">
      <div class="overflow-hidden rounded-2xl ring-1 ring-stone-200">
        <UiMap :centro="puntoMapa ?? municipio.centro" :marcadores="puntoMapa ? [{ id: 'pin', punto: puntoMapa, tipo: marca }] : []" seleccionable alto="300px" @elegir="mapa.tocar" />
      </div>
      <p class="mt-3 min-h-6 text-sm" :class="textoMapa ? 'font-medium' : 'text-stone-500'">{{ describiendo ? 'Buscando la dirección…' : textoMapa || 'Toca el mapa para marcar el punto exacto.' }}</p>
      <UiBadge v-if="fueraMapa" tono="alerta" class="mt-1">Fuera del pueblo</UiBadge>
      <UiButton bloque class="mt-4" :deshabilitado="!textoMapa || describiendo" @click="usarPuntoMapa">Usar este punto</UiButton>
    </UiBottomSheet>
    <HojaGuardar v-model="hojaGuardar" v-model:lugar="lugar" />
  </section>
</template>
