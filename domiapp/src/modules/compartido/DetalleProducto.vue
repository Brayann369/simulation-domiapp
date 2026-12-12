<script setup lang="ts">
// Lo que el cliente agregó a un producto de la lista de compras: dónde comprarlo, foto y audio.
// Las compras del Diseño 1 no traen nada de esto y aquí no se ve nada.
import { Store } from 'lucide-vue-next'
import type { ItemCompra } from '@/domain/types'
import Reproductor from './Reproductor.vue'

defineProps<{ producto: ItemCompra; /** La cantidad, donde la pantalla no la muestra aparte. */ conCantidad?: boolean }>()
defineEmits<{ foto: [src: string] }>()
</script>

<template>
  <div v-if="producto.lugar || producto.foto || producto.audio || (conCantidad && producto.cantidad)" class="flex flex-col gap-2">
    <p v-if="producto.lugar || (conCantidad && producto.cantidad)" class="flex flex-wrap items-center gap-x-2 text-sm text-stone-600">
      <span v-if="conCantidad && producto.cantidad">{{ producto.cantidad }}</span>
      <span v-if="producto.lugar" class="inline-flex min-w-0 items-center gap-1 font-semibold break-words"><Store class="size-4 shrink-0" aria-hidden="true" /><span class="sr-only">Comprar en </span>{{ producto.lugar }}</span>
    </p>
    <button v-if="producto.foto" type="button" class="self-start overflow-hidden rounded-xl ring-1 ring-stone-200" :aria-label="`Ver foto: ${producto.texto}`" @click="$emit('foto', producto.foto)">
      <img :src="producto.foto" alt="" class="h-20 w-28 object-cover" />
    </button>
    <Reproductor v-if="producto.audio" tipo="audio" :archivo="producto.audio" :etiqueta="`Audio: ${producto.texto}`" />
  </div>
</template>
