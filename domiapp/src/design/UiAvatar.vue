<script setup lang="ts">
import { computed } from 'vue'
import { iniciales } from '@/domain/formato'

const props = withDefaults(defineProps<{ nombre: string; foto?: string; tamano?: number }>(), { tamano: 48 })
const COLORES = ['#c94a0e', '#0e7490', '#6d28d9', '#047857', '#be185d', '#a16207', '#1d4ed8'] // todos >= 4.5:1 con blanco
const color = computed(() => COLORES[[...props.nombre].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORES.length])
</script>

<template>
  <img
    v-if="foto"
    :src="foto"
    :alt="`Foto de ${nombre}`"
    class="shrink-0 rounded-full object-cover"
    :style="{ width: `${tamano}px`, height: `${tamano}px` }"
  />
  <div
    v-else
    class="flex shrink-0 items-center justify-center rounded-full font-bold text-white"
    :style="{ width: `${tamano}px`, height: `${tamano}px`, background: color, fontSize: `${tamano * 0.38}px` }"
    role="img"
    :aria-label="nombre"
  >
    {{ iniciales(nombre) }}
  </div>
</template>
