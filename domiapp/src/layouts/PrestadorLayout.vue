<script setup lang="ts">
import { computed } from 'vue'
import { Bike, ClipboardList, Hammer, Newspaper, User, Wallet } from 'lucide-vue-next'
import { api } from '@/api'
import UiTabBar from '@/design/UiTabBar.vue'
import { useDatos } from '@/composables/useDatos'
import OfertaEntrante from '@/modules/prestador/OfertaEntrante.vue'
import HojaAprobarAsistido from '@/modules/trabajos/HojaAprobarAsistido.vue'

// V9 (RN-65): la pestaña Trabajos solo aparece si tiene perfil de trabajador, con los mensajes sin leer.
const { datos: trabajos } = useDatos(async () => {
  const perfil = await api.trabajos.miPerfil().catch(() => null)
  if (!perfil) return null
  const chats = await api.trabajos.chats().catch(() => [])
  return { sinLeer: chats.reduce((s, c) => s + c.noLeidos, 0) }
})

const items = computed(() => [
  { to: '/p/inicio', etiqueta: 'Inicio', icono: Bike },
  { to: '/p/servicios', etiqueta: 'Servicios', icono: ClipboardList },
  { to: '/p/ganancias', etiqueta: 'Ganancias', icono: Wallet },
  ...(trabajos.value ? [{ to: '/p/trabajos', etiqueta: 'Trabajos', icono: Hammer, insignia: trabajos.value.sinLeer }] : []),
  // V10 (P13): La Plaza
  { to: '/p/plaza', etiqueta: 'Plaza', icono: Newspaper },
  { to: '/p/perfil', etiqueta: 'Perfil', icono: User },
])
</script>

<template>
  <div class="min-h-dvh pb-24">
    <RouterView />
    <UiTabBar :items="items" />
    <!-- CU-21: la oferta entrante aparece encima de cualquier pestaña -->
    <OfertaEntrante />
    <!-- V9, RN-64 -->
    <HojaAprobarAsistido />
  </div>
</template>
