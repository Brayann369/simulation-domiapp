<script setup lang="ts">
import type { Component } from 'vue'
import { ChevronRight } from 'lucide-vue-next'

defineProps<{ icono?: Component; titulo: string; subtitulo?: string; to?: string; peligro?: boolean }>()
defineEmits<{ click: [] }>()
</script>

<template>
  <component
    :is="to ? 'RouterLink' : 'button'"
    :to="to"
    class="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left transition active:bg-stone-50"
    @click="$emit('click')"
  >
    <div
      v-if="icono"
      class="flex size-10 shrink-0 items-center justify-center rounded-xl"
      :class="peligro ? 'bg-rose-50 text-peligro' : 'bg-stone-100 text-stone-700'"
    >
      <component :is="icono" class="size-5" aria-hidden="true" />
    </div>
    <div class="min-w-0 flex-1">
      <p class="font-medium" :class="peligro && 'text-peligro'">{{ titulo }}</p>
      <p v-if="subtitulo" class="truncate text-sm text-stone-500">{{ subtitulo }}</p>
    </div>
    <slot name="derecha" />
    <ChevronRight v-if="to" class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
  </component>
</template>
