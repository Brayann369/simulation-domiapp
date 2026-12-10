<script setup lang="ts">
import { Star } from 'lucide-vue-next'
defineProps<{ valor: number; total?: number }>()
</script>

<template>
  <span class="inline-flex items-center gap-1 text-sm font-semibold" :aria-label="`${valor.toFixed(1)} de 5 estrellas`">
    <Star class="size-4 fill-amber-400 text-amber-400" aria-hidden="true" />
    {{ valor ? valor.toFixed(1).replace('.', ',') : 'Nuevo' }}
    <span v-if="total" class="font-normal text-stone-500">({{ total }})</span>
  </span>
</template>
