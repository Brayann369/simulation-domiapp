<script setup lang="ts">
// RN-65 y CU-79: la pestaña Trabajos de la app de prestadores. El trabajador ve las publicaciones
// activas de sus oficios en los municipios a los que va, cuántas recomendaciones recibió hoy (RN-57)
// y entra a sus chats y a su perfil de trabajador. El domiciliario no publica (decisión 5).
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Hammer, MessagesSquare, SearchX, UserRound } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import UiListItem from '@/design/UiListItem.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useDatos } from '@/composables/useDatos'
import BotonMisTrabajos from './BotonMisTrabajos.vue'
import TarjetaPublicacion from './TarjetaPublicacion.vue'
import SilenciarOfertas from './SilenciarOfertas.vue'

const router = useRouter()
const { datos: perfil, cargando: cargandoPerfil } = useDatos(() => api.trabajos.miPerfil())
const { datos, cargando, error, reintentar } = useDatos(() => api.trabajos.ofertasParaMi().catch(() => null))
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

  <main class="flex flex-col gap-3 px-4 pt-2 pb-4">
    <div v-if="cargandoPerfil || cargando" class="flex flex-col gap-2"><UiSkeleton alto="4rem" /><UiSkeleton alto="6rem" /><UiSkeleton alto="6rem" /></div>
    <UiEmptyState v-else-if="!perfil" :icono="Hammer" titulo="Todavía no tienes oficios" texto="Ofrece tu trabajo en el pueblo y recibe ofertas aquí.">
      <UiButton class="mt-4" @click="router.push({ name: 'trabajos-oficios' })">Además tengo un oficio</UiButton>
    </UiEmptyState>
    <UiErrorReintentar v-else-if="error" :mensaje="error" @reintentar="reintentar" />

    <template v-else-if="datos">
      <p v-if="!perfil.visible" class="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">{{ perfil.motivoNoVisible }}</p>
      <div class="tarjeta divide-y divide-stone-100 overflow-hidden">
        <SilenciarOfertas :silenciado="datos.silenciado" :recibidas-hoy="datos.recibidasHoy" :maximo-dia="datos.maximoDia" />
        <UiListItem :icono="UserRound" titulo="Mi perfil de trabajador" subtitulo="Oficios, disponible hoy y verificación" to="/trabajos/perfil" />
      </div>

      <h2 class="mt-2 font-bold">Ofertas para ti</h2>
      <div v-if="!datos.publicaciones.length" class="tarjeta flex flex-col items-center gap-2 p-6 text-center">
        <SearchX class="size-8 text-stone-400" aria-hidden="true" />
        <p class="font-semibold">No hay ofertas de tus oficios por ahora</p>
        <p class="text-sm text-stone-500">Te avisamos cuando alguien publique algo para ti.</p>
      </div>
      <ul v-else class="flex flex-col gap-2" aria-label="Ofertas para ti">
        <li v-for="p in datos.publicaciones" :key="p.id"><TarjetaPublicacion :p="p" /></li>
      </ul>
    </template>
  </main>
</template>
