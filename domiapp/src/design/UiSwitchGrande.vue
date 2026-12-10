<script setup lang="ts">
// Interruptor grande tipo píldora para acciones de estado (iniciar/terminar turno, activo/inactivo).
// No cambia solo: emite `cambiar` y el padre decide (la acción suele ser asíncrona).
import { Power, LoaderCircle } from 'lucide-vue-next'

withDefaults(
  defineProps<{
    encendido: boolean
    cargando?: boolean
    deshabilitado?: boolean
    /** Texto cuando está apagado (la acción de encender). */
    textoApagado: string
    /** Texto cuando está encendido (la acción de apagar). */
    textoEncendido: string
    /** Línea pequeña bajo el texto. */
    detalle?: string
  }>(),
  {},
)
defineEmits<{ cambiar: [] }>()
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="encendido"
    :aria-busy="cargando"
    :disabled="deshabilitado || cargando"
    class="relative flex min-h-18 w-full items-center gap-4 rounded-full p-2 pr-6 text-left transition active:scale-[0.98] disabled:opacity-60 disabled:active:scale-100"
    :class="encendido ? 'bg-exito text-white shadow-lg shadow-emerald-600/30' : 'bg-tinta text-white shadow-lg shadow-black/20'"
    @click="$emit('cambiar')"
  >
    <span
      class="flex size-14 shrink-0 items-center justify-center rounded-full transition"
      :class="encendido ? 'bg-white text-exito' : 'bg-white/15 text-white'"
      aria-hidden="true"
    >
      <LoaderCircle v-if="cargando" class="size-7 animate-spin motion-reduce:animate-none" />
      <Power v-else class="size-7" />
    </span>
    <span class="min-w-0 flex-1">
      <span class="block text-lg leading-tight font-extrabold">{{ encendido ? textoEncendido : textoApagado }}</span>
      <span v-if="detalle" class="block truncate text-sm opacity-80">{{ detalle }}</span>
    </span>
    <span
      class="h-7 w-12 shrink-0 rounded-full p-1 transition"
      :class="encendido ? 'bg-white/30' : 'bg-white/15'"
      aria-hidden="true"
    >
      <span class="block size-5 rounded-full bg-white transition" :class="encendido && 'translate-x-5'" />
    </span>
  </button>
</template>
