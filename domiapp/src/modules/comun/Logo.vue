<script setup lang="ts">
withDefaults(defineProps<{ tamano?: number; claro?: boolean }>(), { tamano: 40 })
</script>

<template>
  <div class="flex items-center gap-2">
    <svg :width="tamano" :height="tamano" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" :class="claro ? 'fill-white' : 'fill-marca-400'" />
      <path d="M20 18h12a14 14 0 0 1 0 28H20z" fill="none" :class="claro ? 'stroke-marca-400' : 'stroke-white'" stroke-width="6" stroke-linejoin="round" />
      <circle cx="44" cy="46" r="4" :class="claro ? 'fill-marca-400' : 'fill-white'" />
    </svg>
    <span class="font-extrabold tracking-tight" :class="claro ? 'text-white' : 'text-tinta'" :style="{ fontSize: `${tamano * 0.6}px` }">
      Domi<span :class="claro ? 'text-marca-100' : 'text-marca-500'">App</span>
    </span>
  </div>
</template>
