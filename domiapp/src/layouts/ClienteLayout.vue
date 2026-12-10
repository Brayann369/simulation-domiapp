<script setup lang="ts">
import { Home, ReceiptText, Store, User } from 'lucide-vue-next'
import UiTabBar from '@/design/UiTabBar.vue'

const items = [
  { to: '/c/inicio', etiqueta: 'Inicio', icono: Home },
  { to: '/c/actividad', etiqueta: 'Actividad', icono: ReceiptText },
  { to: '/c/negocios', etiqueta: 'Negocios', icono: Store },
  { to: '/c/perfil', etiqueta: 'Perfil', icono: User },
]
</script>

<template>
  <div class="min-h-dvh pb-24">
    <RouterView />
    <UiTabBar :items="items" />
  </div>
</template>
