<script setup lang="ts">
// Diseño 3: la dirección, escrita en el renglón de la libreta.
import { computed, ref, useId, watch } from 'vue'
import { Bookmark, BookmarkPlus, LocateFixed, MapPinned, MessageSquarePlus, PencilLine, X } from 'lucide-vue-next'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiMap from '@/design/UiMap.vue'
import { referenciaVacia } from '@/domain/rules/llevarme'
import type { DireccionGuardada, Lugar, Municipio } from '@/domain/types'
import HojaGuardar from '../comun/HojaGuardar.vue'
import Referencia2 from '../comun/Referencia2.vue'
import { useDireccion, usePuntoMapa } from '../comun/useDireccion'

const props = defineProps<{ municipio: Municipio; guardadas: DireccionGuardada[]; error: string | null; aviso: string }>()
const lugar = defineModel<Lugar | null>({ default: null })
const busqueda = defineModel<string>('texto', { default: '' })
const id = useId()

const { resultados, buscando, fuera, ubicando, elegir, elegirGuardada, usarEscrita, usarMiUbicacion, guardada, referenciaCambio, actualizando, actualizarGuardada } =
  useDireccion(lugar, busqueda, () => props.municipio.centro, () => props.municipio.id, () => props.guardadas)

const abierta = ref(false)
const conReferencia = computed(() => abierta.value || !!lugar.value?.sinPunto || !referenciaVacia(lugar.value?.referencia))
watch(() => lugar.value?.texto, () => (abierta.value = false))
const referencia = computed({
  get: () => lugar.value?.referencia,
  set: (r) => {
    if (lugar.value) lugar.value = { ...lugar.value, referencia: r }
  },
})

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
const ENLACE = 'libreta-renglon flex min-h-12 w-full items-center gap-3 text-left text-sm font-semibold text-marca-700 disabled:opacity-50'
</script>

<template>
  <section aria-label="Dirección de entrega">
    <label :for="id" class="block text-lg font-extrabold">Llevar a:</label>

    <template v-if="lugar">
      <div class="libreta-renglon flex items-center gap-1 py-1">
        <p class="libreta-escrito min-w-0 flex-1 text-lg break-words">{{ lugar.texto }}</p>
        <button :id="id" type="button" class="flex size-11 shrink-0 items-center justify-center rounded-full active:bg-stone-100" aria-label="Cambiar dirección de entrega" @click="lugar = null"><X class="size-5" aria-hidden="true" /></button>
      </div>
      <p v-if="lugar.sinPunto" class="mt-2 text-sm font-semibold text-alerta">No está en el mapa</p>
      <p v-else-if="fuera" class="mt-2 text-sm font-semibold text-alerta">Fuera del pueblo</p>
      <p v-if="lugar.sinPunto && referenciaVacia(lugar.referencia)" class="mt-2 border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900">{{ aviso }}</p>
      <Referencia2 v-if="conReferencia" v-model="referencia" titulo="Dirección de entrega" :con-video="false" class="my-3" />
      <button v-if="!conReferencia" type="button" :class="ENLACE" @click="abierta = true"><MessageSquarePlus class="size-5" aria-hidden="true" /> Agregar referencia para llegar</button>
      <button v-if="!guardada" type="button" :class="ENLACE" @click="hojaGuardar = true"><BookmarkPlus class="size-5" aria-hidden="true" /> Guardar esta dirección</button>
      <button v-else-if="referenciaCambio" type="button" :class="ENLACE" :disabled="actualizando" @click="actualizarGuardada"><BookmarkPlus class="size-5" aria-hidden="true" /> Actualizar "{{ guardada.etiqueta }}"</button>
    </template>

    <template v-else>
      <input
        :id="id"
        v-model="busqueda"
        type="search"
        autocomplete="off"
        maxlength="120"
        placeholder="Escribe la dirección"
        class="libreta-campo text-lg"
        @keydown.enter.prevent="!buscando && !resultados.length && usarEscrita()"
      />
      <div v-if="busqueda.trim().length >= 2 && !buscando">
        <button v-for="r in resultados" :key="r.id" type="button" class="libreta-renglon min-h-12 w-full py-2 text-left active:bg-marca-50" @click="elegir(r)">
          <span class="block text-sm font-semibold">{{ r.texto }}</span>
          <span v-if="r.referencia || r.rural" class="block text-xs text-stone-500">{{ r.referencia }}<template v-if="r.rural"> · Zona rural</template></span>
        </button>
        <p v-if="!resultados.length" class="mt-2 border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900" role="status">No encontramos esta dirección en el mapa.</p>
        <button type="button" :class="ENLACE" @click="usarEscrita"><PencilLine class="size-5 shrink-0" aria-hidden="true" /> Usar lo que escribí</button>
      </div>
      <template v-else>
        <button v-for="g in guardadas" :key="g.id" type="button" :class="ENLACE" @click="elegirGuardada(g)"><Bookmark class="size-5 shrink-0" aria-hidden="true" /> <span class="min-w-0 flex-1 truncate">{{ g.etiqueta }}<span class="font-normal text-stone-500"> · {{ g.texto }}</span></span></button>
        <div class="grid grid-cols-2">
          <button type="button" :class="ENLACE" :disabled="ubicando" @click="usarMiUbicacion"><LocateFixed class="size-5 shrink-0" aria-hidden="true" /> Mi ubicación</button>
          <button type="button" :class="ENLACE" @click="abrirMapa"><MapPinned class="size-5 shrink-0" aria-hidden="true" /> En el mapa</button>
        </div>
      </template>
    </template>
    <p v-if="error" class="mt-2 text-sm text-peligro" role="alert">{{ error }}</p>

    <UiBottomSheet v-model="hojaMapa" titulo="¿Dónde entregamos?">
      <div class="libreta">
        <div class="overflow-hidden ring-1 ring-stone-200">
          <UiMap :centro="puntoMapa ?? municipio.centro" :marcadores="puntoMapa ? [{ id: 'pin', punto: puntoMapa, tipo: 'destino' }] : []" seleccionable alto="300px" @elegir="mapa.tocar" />
        </div>
        <p class="mt-3 min-h-6 text-sm" :class="textoMapa ? 'font-medium' : 'text-stone-500'">{{ describiendo ? 'Buscando la dirección…' : textoMapa || 'Toca el mapa para marcar el punto exacto.' }}</p>
        <p v-if="fueraMapa" class="text-sm font-semibold text-alerta">Fuera del pueblo</p>
        <UiButton bloque class="mt-4" :deshabilitado="!textoMapa || describiendo" @click="usarPuntoMapa">Usar este punto</UiButton>
      </div>
    </UiBottomSheet>
    <HojaGuardar v-model="hojaGuardar" v-model:lugar="lugar" tema="libreta" />
  </section>
</template>
