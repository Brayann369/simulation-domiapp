<script setup lang="ts">
// CU-58 / CU-59: una queja con su estado y la respuesta del administrador.
import type { QuejaVista } from '@/api'
import UiBadge from '@/design/UiBadge.vue'
import { fechaHora } from '@/domain/formato'
import { CATEGORIA_QUEJA, ESTADO_QUEJA } from './moderacion'

defineProps<{ queja: QuejaVista; mostrarAutor?: boolean }>()
</script>

<template>
  <article class="tarjeta flex flex-col gap-2 p-4">
    <div class="flex items-start gap-3">
      <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-xl" aria-hidden="true">
        {{ CATEGORIA_QUEJA[queja.categoria]?.emoji ?? '💬' }}
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <p class="font-bold">{{ CATEGORIA_QUEJA[queja.categoria]?.texto ?? 'Queja' }}</p>
          <UiBadge :tono="ESTADO_QUEJA[queja.estado].tono">{{ ESTADO_QUEJA[queja.estado].texto }}</UiBadge>
        </div>
        <p class="text-sm break-words text-stone-600">{{ queja.contra.etiqueta }}</p>
        <p class="text-xs text-stone-500">{{ fechaHora(queja.en) }}</p>
        <div v-if="mostrarAutor && queja.automatica" class="mt-1">
          <UiBadge tono="peligro">Automática</UiBadge>
        </div>
      </div>
    </div>
    <p v-if="queja.descripcion" class="text-sm break-words whitespace-pre-line text-stone-700">{{ queja.descripcion }}</p>
    <img v-if="queja.foto" :src="queja.foto" alt="Foto adjunta a la queja" class="max-h-48 w-full rounded-2xl object-cover" />
    <div v-if="queja.respuesta" class="rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">
      <p class="font-semibold">Respuesta de DomiApp</p>
      <p class="break-words whitespace-pre-line">{{ queja.respuesta }}</p>
    </div>
  </article>
</template>
