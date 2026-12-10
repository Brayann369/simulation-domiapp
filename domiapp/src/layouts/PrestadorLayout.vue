<script setup lang="ts">
import { Bike, ClipboardList, User, Wallet } from 'lucide-vue-next'
import UiTabBar from '@/design/UiTabBar.vue'
import OfertaEntrante from '@/modules/prestador/OfertaEntrante.vue'

const items = [
  { to: '/p/inicio', etiqueta: 'Inicio', icono: Bike },
  { to: '/p/servicios', etiqueta: 'Servicios', icono: ClipboardList },
  { to: '/p/ganancias', etiqueta: 'Ganancias', icono: Wallet },
  { to: '/p/perfil', etiqueta: 'Perfil', icono: User },
]
</script>

<template>
  <div class="min-h-dvh pb-24">
    <RouterView />
    <UiTabBar :items="items" />
    <!-- CU-21: la oferta entrante aparece encima de cualquier pestaña -->
    <OfertaEntrante />
  </div>
</template>
