<script setup lang="ts">
import type { Component } from 'vue'
defineProps<{ icono: Component; titulo: string; texto?: string }>()
</script>

<template>
  <div class="flex flex-col items-center px-8 py-14 text-center">
    <div class="mb-4 flex size-20 items-center justify-center rounded-full bg-marca-50 text-marca-500">
      <component :is="icono" class="size-9" aria-hidden="true" />
    </div>
    <h2 class="text-lg font-bold">{{ titulo }}</h2>
    <p v-if="texto" class="mt-1 text-stone-500">{{ texto }}</p>
    <div class="mt-5"><slot /></div>
  </div>
</template>
