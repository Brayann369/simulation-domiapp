<script setup lang="ts">
// Diseño 2: un producto de la lista. Abierto se llena; cerrado queda en un renglón que se toca para cambiarlo.
import { computed } from 'vue'
import { Camera, Mic, Pencil, Store, Trash2 } from 'lucide-vue-next'
import UiInput from '@/design/UiInput.vue'
import { filaVacia, nombreDeFila } from '@/domain/rules/compras'
import type { Referencia } from '@/domain/types'
import Referencia2 from '../comun/Referencia2.vue'
import type { Fila } from './usePedirCompras'

const props = defineProps<{ numero: number; abierta: boolean; error: string | null; lugares: string[]; fotosLlenas: boolean; unica: boolean }>()
defineEmits<{ abrir: []; quitar: [] }>()
const fila = defineModel<Fila>({ required: true })

const adjuntos = computed<Referencia | undefined>({
  get: () => ({ foto: fila.value.foto, audio: fila.value.audio }),
  set: (r) => Object.assign(fila.value, { foto: r?.foto, audio: r?.audio }),
})
const otrosLugares = computed(() => props.lugares.filter((l) => l.toLowerCase() !== fila.value.lugar.trim().toLowerCase()))
const nombre = computed(() => (filaVacia(fila.value) ? 'Producto sin llenar' : nombreDeFila(fila.value, props.numero)))
</script>

<template>
  <li class="tarjeta" :class="error && 'ring-2 ring-rose-300'" :data-con-error="error ? '' : undefined">
    <button v-if="!abierta" type="button" class="flex min-h-16 w-full items-center gap-3 p-3 text-left active:bg-stone-50" :aria-label="`Cambiar ${nombre}`" @click="$emit('abrir')">
      <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-marca-50 text-sm font-bold text-marca-700">{{ numero }}</span>
      <span class="min-w-0 flex-1">
        <span class="block font-semibold break-words">{{ nombre }}</span>
        <span class="flex flex-wrap items-center gap-x-2 text-sm text-stone-500">
          <span v-if="fila.cantidad.trim()">{{ fila.cantidad }}</span>
          <span v-if="fila.lugar.trim()" class="inline-flex items-center gap-1"><Store class="size-3.5" aria-hidden="true" />{{ fila.lugar }}</span>
          <span v-if="fila.audio" class="inline-flex items-center gap-1"><Mic class="size-3.5" aria-hidden="true" />{{ fila.audio.segundos }} s</span>
          <Camera v-if="fila.foto" class="size-4" aria-label="Con foto" />
        </span>
      </span>
      <Pencil class="size-4 shrink-0 text-stone-400" aria-hidden="true" />
    </button>

    <div v-else class="flex flex-col gap-3 p-3">
      <div class="flex items-center justify-between">
        <p class="font-bold">Producto {{ numero }}</p>
        <button v-if="!unica || !filaVacia(fila)" type="button" class="-my-1 flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-peligro" :aria-label="`Quitar producto ${numero}`" @click="$emit('quitar')">
          <Trash2 class="size-4" aria-hidden="true" /> Quitar
        </button>
      </div>
      <UiInput v-model="fila.texto" etiqueta="Producto" placeholder="Ej. Jabón de polvo" :maxlength="120" autocomplete="off" />
      <div class="grid grid-cols-2 gap-2">
        <UiInput v-model="fila.cantidad" etiqueta="Cantidad" placeholder="Ej. 2 kg" :maxlength="40" autocomplete="off" />
        <UiInput v-model="fila.lugar" etiqueta="Lugar (opcional)" placeholder="Ej. Ara" :maxlength="60" autocomplete="off" />
      </div>
      <div v-if="otrosLugares.length && !fila.lugar.trim()" class="flex flex-wrap gap-2" role="group" aria-label="Lugares que ya usaste">
        <button v-for="l in otrosLugares" :key="l" type="button" class="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-medium text-stone-700 ring-1 ring-stone-200 active:bg-stone-100" @click="fila.lugar = l">
          <Store class="size-4 shrink-0" aria-hidden="true" /><span class="truncate">{{ l }}</span>
        </button>
      </div>
      <Referencia2 v-model="adjuntos" :titulo="fila.texto.trim() || `Producto ${numero}`" :con-texto="false" :con-video="false" :con-foto="!!fila.foto || !fotosLlenas" />
      <p class="text-sm text-stone-500">Un audio por producto. Vale con solo el audio, o con una foto y la cantidad.<template v-if="fotosLlenas && !fila.foto"> Ya llegaste al máximo de fotos.</template></p>
    </div>
    <p v-if="error" class="px-3 pb-3 text-sm text-peligro" role="alert">{{ error }}</p>
  </li>
</template>
