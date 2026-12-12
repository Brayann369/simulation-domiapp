<script setup lang="ts">
// RN-65: pestaña Trabajos de la app de clientes, con "Buscar trabajador" (CU-75) y "Ofertas"
// (CU-78 a CU-81). La sección va en la URL (?seccion=) para volver al mismo lugar.
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { MessagesSquare } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import { useDatos } from '@/composables/useDatos'
import BotonMisTrabajos from './BotonMisTrabajos.vue'
import BuscarTrabajador from './BuscarTrabajador.vue'
import OfertasSeccion from './OfertasSeccion.vue'

const route = useRoute()
const router = useRouter()
const SECCIONES = [
  { id: 'buscar', texto: 'Buscar trabajador' },
  { id: 'ofertas', texto: 'Ofertas' },
] as const
const seccion = computed(() => (route.query.seccion === 'ofertas' ? 'ofertas' : 'buscar'))
function elegir(id: 'buscar' | 'ofertas') {
  void router.replace({ query: id === 'buscar' ? {} : { seccion: id } })
}

const { datos: chats } = useDatos(() => api.trabajos.chats())
const sinLeer = computed(() => (chats.value ?? []).reduce((s, c) => s + c.noLeidos, 0))
</script>

<template>
  <UiTopBar titulo="Trabajos">
    <template #derecha>
      <BotonMisTrabajos />
      <RouterLink to="/trabajos/chats" class="relative flex size-11 items-center justify-center rounded-full text-stone-700 active:bg-stone-100" :aria-label="sinLeer ? `Mis chats, ${sinLeer} sin leer` : 'Mis chats'">
        <MessagesSquare class="size-6" aria-hidden="true" />
        <span v-if="sinLeer" class="absolute top-1 right-1 grid min-w-5 place-items-center rounded-full bg-peligro px-1 text-[10px] font-bold text-white" aria-hidden="true">{{ sinLeer }}</span>
      </RouterLink>
    </template>
  </UiTopBar>

  <main class="flex min-w-0 flex-col gap-3 px-4 pt-3 pb-4">
    <div role="tablist" aria-label="Secciones de Trabajos" class="grid grid-cols-2 gap-1 rounded-2xl bg-stone-200/70 p-1">
      <button
        v-for="s in SECCIONES"
        :key="s.id"
        type="button"
        role="tab"
        :aria-selected="seccion === s.id"
        class="min-h-11 rounded-xl px-1 text-sm font-semibold transition"
        :class="seccion === s.id ? 'bg-white text-tinta shadow-sm' : 'text-stone-600'"
        @click="elegir(s.id)"
      >
        {{ s.texto }}
      </button>
    </div>

    <BuscarTrabajador v-if="seccion === 'buscar'" />
    <OfertasSeccion v-else />
  </main>
</template>
