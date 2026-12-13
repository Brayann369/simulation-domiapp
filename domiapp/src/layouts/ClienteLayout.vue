<script setup lang="ts">
import { computed } from 'vue'
import { Hammer, Home, Newspaper, ReceiptText, Store, User } from 'lucide-vue-next'
import { api } from '@/api'
import UiTabBar from '@/design/UiTabBar.vue'
import HojaAprobarAsistido from '@/modules/trabajos/HojaAprobarAsistido.vue'
import { useDatos } from '@/composables/useDatos'

// V9 (CU-77): mensajes de Trabajos sin leer, en la pestaña.
const { datos: chats } = useDatos(() => api.trabajos.chats().catch(() => []))
const sinLeer = computed(() => (chats.value ?? []).reduce((s, c) => s + c.noLeidos, 0))

const items = computed(() => [
  { to: '/c/inicio', etiqueta: 'Inicio', icono: Home },
  { to: '/c/actividad', etiqueta: 'Actividad', icono: ReceiptText },
  { to: '/c/negocios', etiqueta: 'Negocios', icono: Store },
  // V9 (RN-65)
  { to: '/c/trabajos', etiqueta: 'Trabajos', icono: Hammer, insignia: sinLeer.value },
  // V10 (P13): La Plaza
  { to: '/c/plaza', etiqueta: 'Plaza', icono: Newspaper },
  { to: '/c/perfil', etiqueta: 'Perfil', icono: User },
])
</script>

<template>
  <div class="min-h-dvh pb-24">
    <RouterView />
    <UiTabBar :items="items" />
    <!-- V9, RN-64 -->
    <HojaAprobarAsistido />
  </div>
</template>
