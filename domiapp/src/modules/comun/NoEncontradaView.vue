<script setup lang="ts">
import { MapPinOff } from 'lucide-vue-next'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiButton from '@/design/UiButton.vue'
</script>

<template>
  <main class="pt-seguro flex min-h-dvh items-center justify-center">
    <UiEmptyState :icono="MapPinOff" titulo="Esta pantalla no existe" texto="Puede que el enlace esté mal escrito.">
      <RouterLink to="/"><UiButton tamano="md">Ir al inicio</UiButton></RouterLink>
    </UiEmptyState>
  </main>
</template>
