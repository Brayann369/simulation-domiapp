<script setup lang="ts">
// Diseño 3: parada de una línea de recorrido. El mapa es el de arriba de la pantalla, así que
// "En el mapa" se lo pide al padre.
import { computed, ref, useId, watch } from 'vue'
import { Bookmark, BookmarkPlus, ChevronRight, LocateFixed, MapPinned, MessageSquarePlus, PencilLine, X } from 'lucide-vue-next'
import { referenciaVacia } from '@/domain/rules/llevarme'
import type { DireccionGuardada, Lugar, Municipio } from '@/domain/types'
import HojaGuardar from './HojaGuardar.vue'
import Referencia3 from './Referencia3.vue'
import { AVISO_SIN_PUNTO, useDireccion } from './useDireccion'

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
defineEmits<{ marcar: [] }>()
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
const hojaGuardar = ref(false)
const ATAJO = 'flex w-19 shrink-0 flex-col items-center gap-1 text-center text-xs font-semibold text-noche disabled:opacity-50'
const CIRCULO = 'flex size-12 items-center justify-center rounded-2xl bg-marca-100 text-marca-700'
const ACCION = 'flex min-h-12 w-full items-center gap-3 rounded-2xl bg-fondo px-3 text-left text-sm font-semibold text-noche disabled:opacity-50'
</script>

<template>
  <section class="relative flex flex-col gap-3 pl-9" :aria-label="etiqueta">
    <span
      class="absolute top-1 left-0 flex size-6 items-center justify-center text-xs font-extrabold"
      :class="marca === 'origen' ? 'rounded-full bg-turquesa text-noche' : 'rounded-md bg-noche text-white'"
      aria-hidden="true"
    >{{ marca === 'origen' ? 'A' : 'B' }}</span>
    <label :for="id" class="text-lg leading-8 font-extrabold text-noche">{{ etiqueta }}</label>

    <template v-if="lugar">
      <div class="flex items-start gap-2 rounded-2xl bg-marca-50 py-2 pr-1 pl-3 ring-1 ring-marca-200">
        <p class="min-w-0 flex-1 self-center py-1.5 font-semibold break-words text-noche">
          {{ lugar.texto }}
          <span v-if="lugar.sinPunto || fuera" class="block text-sm font-medium text-alerta">{{ lugar.sinPunto ? 'No está en el mapa' : 'Fuera del pueblo' }}</span>
        </p>
        <button :id="id" type="button" class="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-500 active:bg-white" :aria-label="`Cambiar ${etiqueta.toLowerCase()}`" @click="lugar = null"><X class="size-5" aria-hidden="true" /></button>
      </div>
      <p v-if="lugar.sinPunto && (!aviso || referenciaVacia(lugar.referencia))" class="text-sm" :class="aviso ? 'rounded-2xl border-l-4 border-amber-500 bg-amber-50 p-3 text-amber-900' : 'text-stone-600'">{{ aviso ?? AVISO_SIN_PUNTO }}</p>
      <Referencia3 v-if="conReferencia" v-model="referencia" :titulo="marca === 'origen' ? 'Punto de recogida' : 'Destino'" :con-video="conVideo" />
      <div class="flex flex-col gap-2">
        <button v-if="!conReferencia" type="button" :class="ACCION" @click="abierta = true">
          <MessageSquarePlus class="size-5 text-marca-500" aria-hidden="true" /> <span class="flex-1">Agregar referencia<span class="block text-xs font-normal text-stone-500">{{ conVideo ? 'Nota, foto, video o audio' : 'Nota, foto o audio' }}</span></span> <ChevronRight class="size-4" aria-hidden="true" />
        </button>
        <button v-if="!guardada" type="button" :class="ACCION" @click="hojaGuardar = true"><BookmarkPlus class="size-5 text-marca-500" aria-hidden="true" /> <span class="flex-1">Guardar esta dirección</span> <ChevronRight class="size-4" aria-hidden="true" /></button>
        <button v-else-if="referenciaCambio" type="button" :class="ACCION" :disabled="actualizando" @click="actualizarGuardada"><BookmarkPlus class="size-5 text-marca-500" aria-hidden="true" /> Actualizar "{{ guardada.etiqueta }}"</button>
      </div>
    </template>

    <template v-else>
      <input
        :id="id"
        v-model="busqueda"
        type="search"
        autocomplete="off"
        maxlength="120"
        placeholder="Busca o escribe la dirección"
        class="min-h-13 w-full border-b-2 border-marca-200 bg-transparent px-1 text-base font-medium outline-none placeholder:font-normal placeholder:text-stone-400 focus:border-marca-500"
        @keydown.enter.prevent="!buscando && !resultados.length && usarEscrita()"
      />
      <div v-if="busqueda.trim().length >= 2 && !buscando" class="-mt-1 flex flex-col divide-y divide-stone-100">
        <button v-for="r in resultados" :key="r.id" type="button" class="min-h-12 py-2.5 text-left" @click="elegir(r)">
          <span class="block text-sm font-semibold text-noche">{{ r.texto }}</span>
          <span v-if="r.referencia || r.rural" class="block text-xs text-stone-500">{{ r.referencia }}<template v-if="r.rural"> · Zona rural</template></span>
        </button>
        <p v-if="aviso && !resultados.length" class="py-2.5 text-sm font-medium text-alerta" role="status">No encontramos esta dirección en el mapa.</p>
        <button type="button" class="flex min-h-13 items-center gap-3 py-2 text-left" @click="usarEscrita">
          <PencilLine class="size-5 shrink-0 text-marca-500" aria-hidden="true" />
          <span class="min-w-0 flex-1"><span class="block text-sm font-semibold text-marca-700">Usar lo que escribí</span><span class="block truncate text-xs text-stone-500">{{ busqueda.trim() }}</span></span>
        </button>
      </div>
      <div v-else class="-ml-9 flex gap-1 overflow-x-auto pb-1 pl-9">
        <button type="button" :class="ATAJO" aria-label="Usar mi ubicación" :disabled="ubicando" @click="usarMiUbicacion"><span :class="CIRCULO"><LocateFixed class="size-5" aria-hidden="true" /></span>Mi ubicación</button>
        <button type="button" :class="ATAJO" aria-label="Marcar en el mapa" @click="$emit('marcar')"><span :class="CIRCULO"><MapPinned class="size-5" aria-hidden="true" /></span>En el mapa</button>
        <button v-for="g in guardadas" :key="g.id" type="button" :class="ATAJO" @click="elegirGuardada(g)"><span class="flex size-12 items-center justify-center rounded-2xl bg-noche text-turquesa"><Bookmark class="size-5" aria-hidden="true" /></span><span class="line-clamp-2 w-full break-words">{{ g.etiqueta }}</span></button>
      </div>
    </template>
    <p v-if="error" class="text-sm font-medium text-peligro" role="alert">{{ error }}</p>
    <HojaGuardar v-model="hojaGuardar" v-model:lugar="lugar" tema="tema-noche" />
  </section>
</template>
