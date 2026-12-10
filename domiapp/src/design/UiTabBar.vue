<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{ items: { to: string; etiqueta: string; icono: Component; insignia?: number }[] }>()
</script>

<template>
  <nav class="pb-seguro fixed inset-x-0 bottom-0 z-30" aria-label="Navegación principal">
    <div class="contenedor-movil flex border-t border-stone-200 bg-white/95 backdrop-blur">
      <RouterLink
        v-for="it in items"
        :key="it.to"
        :to="it.to"
        class="relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-stone-500"
        active-class="!text-marca-600"
      >
        <component :is="it.icono" class="size-6" aria-hidden="true" />
        {{ it.etiqueta }}
        <span v-if="it.insignia" class="absolute top-1.5 right-[calc(50%-18px)] rounded-full bg-peligro px-1.5 text-[10px] text-white" aria-hidden="true">
          {{ it.insignia }}
        </span>
        <span v-if="it.insignia" class="sr-only">({{ it.insignia }} pendientes)</span>
      </RouterLink>
    </div>
  </nav>
</template>
