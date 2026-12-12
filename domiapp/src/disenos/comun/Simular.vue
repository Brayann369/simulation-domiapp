<script setup lang="ts">
// Solo desarrollo: adjuntos de ejemplo, para probar sin cámara ni micrófono.
import { Sparkles } from 'lucide-vue-next'

type Medio = 'foto' | 'video' | 'audio'
defineProps<{ medios: Medio[]; ocupado: boolean }>()
defineEmits<{ usar: [medio: Medio] }>()
const esDev = import.meta.env.DEV
</script>

<template>
  <div v-if="esDev && medios.length" class="flex flex-wrap items-center gap-x-1 text-xs font-medium text-sky-700">
    <Sparkles class="size-3.5" aria-hidden="true" /> Simular:
    <button v-for="m in medios" :key="m" type="button" class="min-h-9 px-2 underline" :aria-label="`Simular ${m}`" :disabled="ocupado" @click="$emit('usar', m)">{{ m }}</button>
  </div>
</template>
