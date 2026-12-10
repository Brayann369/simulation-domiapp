<script setup lang="ts">
defineProps<{ total: number; actual: number }>()
</script>

<template>
  <div class="flex gap-1.5" role="progressbar" :aria-label="`Paso ${actual + 1} de ${total}`" :aria-valuenow="actual + 1" :aria-valuemax="total" aria-valuemin="1">
    <div
      v-for="i in total"
      :key="i"
      class="h-1.5 flex-1 rounded-full transition-colors"
      :class="i - 1 <= actual ? 'bg-marca-500' : 'bg-stone-200'"
    />
  </div>
</template>
