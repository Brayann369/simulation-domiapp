<script setup lang="ts">
// Anillo de cuenta regresiva (oferta de 30 s, búsqueda de 5 min, espera de 3 min). El contenido
// del centro va en el slot; `progreso` va de 1 (lleno) a 0 (vacío).
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{ progreso: number; tamano?: number; grosor?: number; tono?: 'marca' | 'exito' | 'alerta' | 'peligro' }>(),
  { tamano: 120, grosor: 10, tono: 'marca' },
)
const COLOR = { marca: 'var(--color-marca-500)', exito: 'var(--color-exito)', alerta: 'var(--color-alerta)', peligro: 'var(--color-peligro)' }
const r = computed(() => (props.tamano - props.grosor) / 2)
const largo = computed(() => 2 * Math.PI * r.value)
const p = computed(() => Math.min(1, Math.max(0, props.progreso)))
</script>

<template>
  <div class="relative inline-flex items-center justify-center" :style="{ width: `${tamano}px`, height: `${tamano}px` }">
    <svg :width="tamano" :height="tamano" class="-rotate-90" aria-hidden="true">
      <circle :cx="tamano / 2" :cy="tamano / 2" :r="r" fill="none" stroke="#e7e5e4" :stroke-width="grosor" />
      <circle
        :cx="tamano / 2"
        :cy="tamano / 2"
        :r="r"
        fill="none"
        :stroke="COLOR[tono]"
        :stroke-width="grosor"
        stroke-linecap="round"
        :stroke-dasharray="largo"
        :stroke-dashoffset="largo * (1 - p)"
        class="transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
      />
    </svg>
    <div class="absolute inset-0 flex flex-col items-center justify-center text-center"><slot /></div>
  </div>
</template>
