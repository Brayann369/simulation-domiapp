<script setup lang="ts">
// CU-48: la carga de un acarreo (qué es, cuánto, tamaño y foto opcional). Se usa en la oferta y
// en el servicio en curso del conductor de carga.
import { Package } from 'lucide-vue-next'
import type { CargaAcarreo } from '@/domain/types'
import { NOMBRE_TAMANO } from './textos'

defineProps<{ carga: CargaAcarreo }>()
</script>

<template>
  <div class="tarjeta flex items-stretch gap-3 overflow-hidden p-3">
    <img v-if="carga.foto" :src="carga.foto" alt="Foto de la carga" class="size-24 shrink-0 rounded-xl object-cover" />
    <div v-else class="flex size-24 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-400">
      <Package class="size-10" aria-hidden="true" />
    </div>
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <p class="text-xs text-stone-500">Carga</p>
      <p class="font-bold break-words">{{ carga.descripcion }}</p>
      <p class="text-sm text-stone-600 break-words">Cantidad: {{ carga.cantidad }}</p>
      <p class="text-sm">
        Tamaño: <b>{{ NOMBRE_TAMANO[carga.tamano] }}</b>
      </p>
    </div>
  </div>
</template>
