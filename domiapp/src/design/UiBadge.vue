<script setup lang="ts">
withDefaults(defineProps<{ tono?: 'neutro' | 'marca' | 'exito' | 'alerta' | 'peligro' | 'info' }>(), { tono: 'neutro' })
</script>

<template>
  <span
    class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
    :class="{
      neutro: 'bg-stone-100 text-stone-700',
      marca: 'bg-marca-100 text-marca-800',
      exito: 'bg-emerald-50 text-emerald-700',
      alerta: 'bg-amber-50 text-amber-700',
      peligro: 'bg-rose-50 text-rose-700',
      info: 'bg-sky-50 text-sky-700',
    }[tono]"
  >
    <slot />
  </span>
</template>
