<script setup lang="ts">
import { computed } from 'vue'
import { LoaderCircle } from 'lucide-vue-next'

const props = withDefaults(
  defineProps<{
    variante?: 'primario' | 'secundario' | 'fantasma' | 'peligro' | 'oscuro'
    tamano?: 'md' | 'lg' | 'sm'
    cargando?: boolean
    deshabilitado?: boolean
    bloque?: boolean
    tipo?: 'button' | 'submit'
  }>(),
  { variante: 'primario', tamano: 'lg', tipo: 'button' },
)

const clases = computed(() => [
  'inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100',
  props.bloque && 'w-full',
  {
    sm: 'min-h-9 px-3 text-sm',
    md: 'min-h-11 px-4 text-[15px]',
    lg: 'min-h-13 px-5 text-base',
  }[props.tamano],
  {
    primario: 'bg-marca-500 text-white shadow-sm shadow-marca-500/30 hover:bg-marca-600',
    secundario: 'bg-marca-50 text-marca-700 ring-1 ring-marca-200 ring-inset',
    fantasma: 'text-tinta hover:bg-stone-100',
    peligro: 'bg-rose-50 text-peligro ring-1 ring-rose-200 ring-inset',
    oscuro: 'bg-tinta text-white',
  }[props.variante],
])
</script>

<template>
  <button :type="tipo" :class="clases" :disabled="deshabilitado || cargando" :aria-busy="cargando">
    <LoaderCircle v-if="cargando" class="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
    <slot />
  </button>
</template>
