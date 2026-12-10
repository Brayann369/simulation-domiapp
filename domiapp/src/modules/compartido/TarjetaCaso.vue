<script setup lang="ts">
// CU-61: estado de un caso en atención al cliente.
import { Headset } from 'lucide-vue-next'
import type { CasoAtencion } from '@/api'
import UiBadge from '@/design/UiBadge.vue'
import { fechaHora } from '@/domain/formato'
import { ESTADO_CASO } from './moderacion'

defineProps<{ caso: CasoAtencion }>()
</script>

<template>
  <section class="tarjeta flex flex-col gap-2 p-4" :class="caso.estado === 'abierto' && 'ring-1 ring-amber-200'" :aria-label="`Caso: ${caso.titulo}`">
    <div class="flex items-start gap-3">
      <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
        <Headset class="size-5" aria-hidden="true" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <h3 class="min-w-0 font-bold break-words">{{ caso.titulo }}</h3>
          <UiBadge :tono="ESTADO_CASO[caso.estado].tono">{{ ESTADO_CASO[caso.estado].texto }}</UiBadge>
        </div>
        <p class="text-xs text-stone-500">Abierto el {{ fechaHora(caso.abiertoEn) }}</p>
      </div>
    </div>
    <p class="text-sm break-words text-stone-700">{{ caso.motivo }}</p>
    <div v-if="caso.estado === 'resuelto'" class="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-900">
      <p class="font-semibold">Resolución<template v-if="caso.resueltoEn"> · {{ fechaHora(caso.resueltoEn) }}</template></p>
      <p class="break-words">{{ caso.resolucion ?? 'El caso quedó resuelto.' }}</p>
    </div>
    <p v-else class="text-sm text-stone-500">Atención al cliente lo está revisando. Te avisaremos cuando haya una respuesta.</p>
  </section>
</template>
