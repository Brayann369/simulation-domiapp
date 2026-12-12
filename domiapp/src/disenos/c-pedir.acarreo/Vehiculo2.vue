<script setup lang="ts">
// Acarreo, Diseño 2: íconos de los vehículos de carga, de lado y en línea (toman el color del texto).
import type { VehiculoCarga } from '@/domain/types'

defineProps<{ tipo: VehiculoCarga }>()
</script>

<template>
  <svg viewBox="0 0 64 40" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <!-- Motocarguero: moto adelante y cajón atrás -->
    <template v-if="tipo === 'motocarro_carga'">
      <path d="M12 32 18 15M14 15h8M18 22h12M30 28H17" />
      <rect x="30" y="12" width="28" height="16" rx="1.5" fill="currentColor" fill-opacity=".15" />
      <circle cx="12" cy="32" r="5" />
      <circle cx="48" cy="32" r="5" />
    </template>
    <!-- Camioneta de estacas (como una LUV 2300) -->
    <template v-else-if="tipo === 'camioneta'">
      <path d="M4 28V21l6-8h13v15" />
      <path d="M10 14.5 7 20h9v-5.5z" fill="currentColor" fill-opacity=".15" />
      <path d="M23 28V12M60 28V12M23 12h37M32 12v8M41 12v8M50 12v8M23 20h37M4 28h56" />
      <circle cx="14" cy="32" r="5" />
      <circle cx="49" cy="32" r="5" />
    </template>
    <!-- Turbo sencilla: cabina y furgón mediano -->
    <template v-else-if="tipo === 'camion'">
      <path d="M4 28v-9l5-8h11v17" />
      <path d="M9 12.5 6.5 18H16v-5.5z" fill="currentColor" fill-opacity=".15" />
      <rect x="20" y="7" width="39" height="21" rx="1.5" fill="currentColor" fill-opacity=".15" />
      <path d="M4 28h55" />
      <circle cx="12" cy="32" r="5" />
      <circle cx="48" cy="32" r="5" />
    </template>
    <!-- Camión: cabina y furgón largo, doble eje atrás -->
    <template v-else>
      <path d="M2 28V17l4-8h10v19" />
      <path d="M6 10.5 4 16h8v-5.5z" fill="currentColor" fill-opacity=".15" />
      <rect x="16" y="3" width="46" height="25" rx="1.5" fill="currentColor" fill-opacity=".15" />
      <path d="M2 28h60" />
      <circle cx="9" cy="32" r="5" />
      <circle cx="43" cy="32" r="5" />
      <circle cx="55" cy="32" r="5" />
    </template>
  </svg>
</template>
