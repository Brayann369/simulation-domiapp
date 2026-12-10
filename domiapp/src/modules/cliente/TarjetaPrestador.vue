<script setup lang="ts">
// CU-17 paso 7: lo que el cliente ve del prestador asignado (sin celular, RN-22).
import type { PrestadorPublico } from '@/api'
import UiAvatar from '@/design/UiAvatar.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiRating from '@/design/UiRating.vue'
import { NOMBRE_VEHICULO } from '@/domain/config'
import { antiguedad } from '@/domain/formato'

defineProps<{ prestador: PrestadorPublico; ahora: number }>()
</script>

<template>
  <div class="tarjeta flex items-center gap-3 p-4">
    <UiAvatar :nombre="prestador.nombre" :foto="prestador.foto" :tamano="56" />
    <div class="min-w-0 flex-1">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p class="truncate font-bold">{{ prestador.nombre }}</p>
        <UiBadge v-if="prestador.responsable" tono="exito">Responsable</UiBadge>
      </div>
      <p class="truncate text-sm text-stone-600">
        {{ NOMBRE_VEHICULO[prestador.vehiculo.tipo] ?? prestador.vehiculo.tipo }} {{ prestador.vehiculo.marca }} ·
        {{ prestador.vehiculo.color }}
      </p>
      <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-500">
        <UiRating :valor="prestador.calificacion" />
        <span>{{ prestador.totalServicios }} servicios</span>
        <span>{{ antiguedad(prestador.desde, ahora) }} en DomiApp</span>
      </div>
    </div>
    <span class="shrink-0 rounded-lg bg-amber-300 px-2 py-1 font-mono text-sm font-bold tracking-wider text-tinta ring-1 ring-black/20">
      {{ prestador.vehiculo.placa }}
    </span>
  </div>
</template>
