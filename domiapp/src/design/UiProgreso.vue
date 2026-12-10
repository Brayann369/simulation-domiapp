<script setup lang="ts">
// Barra de progreso continua (0 a 1). Para pasos discretos usa UiStepper.
import { computed } from 'vue'

const props = withDefaults(defineProps<{ valor: number; tono?: 'marca' | 'exito' | 'alerta'; etiqueta?: string }>(), {
  tono: 'marca',
})
const pct = computed(() => Math.round(Math.min(1, Math.max(0, props.valor)) * 100))
</script>

<template>
  <div
    class="h-2.5 w-full overflow-hidden rounded-full bg-stone-200"
    role="progressbar"
    :aria-label="etiqueta"
    :aria-valuenow="pct"
    aria-valuemin="0"
    aria-valuemax="100"
  >
    <div
      class="h-full rounded-full transition-[width] duration-500"
      :class="{ marca: 'bg-marca-500', exito: 'bg-exito', alerta: 'bg-alerta' }[tono]"
      :style="{ width: `${pct}%` }"
    />
  </div>
</template>
