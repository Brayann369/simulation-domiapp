<script setup lang="ts">
// Fila de un negocio en la lista (CU-35 / CU-71) y en Favoritos (CU-56).
import { ChevronRight, Heart, Route } from 'lucide-vue-next'
import type { ResumenNegocio } from '@/api'
import UiBadge from '@/design/UiBadge.vue'
import UiRating from '@/design/UiRating.vue'
import { cuando } from './textos'

defineProps<{ r: ResumenNegocio; ahora: number }>()
</script>

<template>
  <RouterLink :to="`/c/negocios/${r.negocio.id}`" class="tarjeta flex items-center gap-3 p-3 active:scale-[0.99]">
    <div
      class="flex size-16 shrink-0 items-center justify-center rounded-2xl text-4xl"
      :style="{ backgroundColor: r.negocio.color }"
      aria-hidden="true"
    >
      {{ r.negocio.emoji }}
    </div>
    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-1.5">
        <p class="min-w-0 flex-1 truncate font-bold">{{ r.negocio.nombre }}</p>
        <Heart v-if="r.favorito" class="size-4 shrink-0 fill-rose-500 text-rose-500" aria-label="Favorito" />
      </div>
      <p class="truncate text-sm text-stone-500">
        {{ r.negocio.categorias.join(' · ') }}<template v-if="r.distanciaKm != null"> · {{ Math.round(r.distanciaKm) }} km</template>
      </p>
      <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        <UiRating :valor="r.negocio.calificacion" :total="r.negocio.totalResenas" />
        <UiBadge :tono="r.abierto ? 'exito' : 'neutro'">{{ r.abierto ? 'Abierto' : 'Cerrado' }}</UiBadge>
      </div>
      <p v-if="r.rutaAbierta" class="mt-1.5 flex items-start gap-1 text-xs font-semibold text-sky-700">
        <Route class="mt-px size-3.5 shrink-0" aria-hidden="true" />
        <span class="min-w-0">Ruta desde {{ r.municipio }} · {{ cuando(r.rutaAbierta.saleEn, ahora) }}</span>
      </p>
    </div>
    <ChevronRight class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
  </RouterLink>
</template>
