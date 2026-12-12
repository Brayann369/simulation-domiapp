<script setup lang="ts">
// Muestra una referencia (texto, foto, video y audio) solo para leer.
import { referenciaVacia } from '@/domain/rules/llevarme'
import type { Referencia } from '@/domain/types'
import Reproductor from './Reproductor.vue'

defineProps<{ referencia?: Referencia; titulo: string }>()
</script>

<template>
  <div v-if="referencia && !referenciaVacia(referencia)" class="flex flex-col gap-2">
    <p v-if="referencia.texto" class="text-sm break-words whitespace-pre-line text-stone-600">{{ referencia.texto }}</p>
    <img v-if="referencia.foto" :src="referencia.foto" :alt="`Foto: ${titulo}`" class="max-h-48 w-full rounded-xl object-cover" />
    <Reproductor v-if="referencia.video" tipo="video" :archivo="referencia.video" :etiqueta="`Video: ${titulo}`" />
    <Reproductor v-if="referencia.audio" tipo="audio" :archivo="referencia.audio" :etiqueta="`Audio: ${titulo}`" />
  </div>
</template>
