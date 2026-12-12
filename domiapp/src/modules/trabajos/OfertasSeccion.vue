<script setup lang="ts">
// RN-65: la sección Ofertas de la pestaña Trabajos: publicar lo que necesito (CU-78), mis
// publicaciones y las ofertas del municipio. Quien tiene oficio ve el filtro "Para mí" (decisión 12).
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronRight, ClipboardList, Megaphone, SearchX } from 'lucide-vue-next'
import { api } from '@/api'
import UiButton from '@/design/UiButton.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import { useDatos } from '@/composables/useDatos'
import TarjetaPublicacion from './TarjetaPublicacion.vue'

const route = useRoute()
const router = useRouter()
const paraMi = computed(() => route.query.para === 'mi')

const { datos: mias } = useDatos(() => api.trabajos.misPublicaciones())
const { datos: perfil } = useDatos(() => api.trabajos.miPerfil().catch(() => null))
const tieneOficio = computed(() => !!perfil.value?.visible)
const { datos: ofertas, cargando, error, cargar, reintentar } = useDatos(() => api.trabajos.ofertas({ paraMi: paraMi.value }))
watch(paraMi, () => void cargar())
const activas = computed(() => (mias.value ?? []).filter((p) => p.estado === 'activa'))
const interesadosNuevos = computed(() => activas.value.reduce((s, p) => s + p.interesados, 0))

function filtrar(mi: boolean) {
  void router.replace({ query: { ...route.query, para: mi ? 'mi' : undefined } })
}
</script>

<template>
  <section class="flex flex-col gap-3">
    <UiButton bloque @click="router.push({ name: 'c-publicar' })"><Megaphone class="size-5" aria-hidden="true" />Publicar lo que necesito</UiButton>

    <RouterLink v-if="mias?.length" :to="{ name: 'c-mis-publicaciones' }" class="tarjeta flex min-h-14 items-center gap-3 px-4 py-3 active:bg-stone-50">
      <ClipboardList class="size-5 shrink-0 text-marca-600" aria-hidden="true" />
      <span class="min-w-0 flex-1">
        <span class="block font-semibold">Mis publicaciones</span>
        <span class="block truncate text-sm text-stone-500">
          {{ activas.length === 1 ? '1 activa' : `${activas.length} activas` }}{{ interesadosNuevos ? ` · ${interesadosNuevos === 1 ? '1 interesado' : `${interesadosNuevos} interesados`}` : '' }}
        </span>
      </span>
      <ChevronRight class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
    </RouterLink>

    <div class="mt-2 flex items-center justify-between gap-2">
      <h2 class="font-bold">Ofertas del pueblo</h2>
      <div v-if="tieneOficio" class="flex gap-1 rounded-full bg-stone-200/70 p-1" role="group" aria-label="Filtrar ofertas">
        <button
          v-for="o in [{ mi: false, texto: 'Todas' }, { mi: true, texto: 'Para mí' }]"
          :key="o.texto"
          type="button"
          class="min-h-9 rounded-full px-3 text-sm font-semibold"
          :class="paraMi === o.mi ? 'bg-white text-tinta shadow-sm' : 'text-stone-600'"
          :aria-pressed="paraMi === o.mi"
          @click="filtrar(o.mi)"
        >
          {{ o.texto }}
        </button>
      </div>
    </div>

    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargando" class="flex flex-col gap-2"><UiSkeleton alto="6rem" /><UiSkeleton alto="6rem" /></div>
    <div v-else-if="!ofertas?.length" class="tarjeta flex flex-col items-center gap-2 p-6 text-center">
      <SearchX class="size-8 text-stone-400" aria-hidden="true" />
      <p class="font-semibold">{{ paraMi ? 'No hay ofertas de tus oficios por ahora' : 'Todavía no hay ofertas en tu municipio' }}</p>
      <p class="text-sm text-stone-500">{{ paraMi ? 'Te avisamos cuando alguien publique algo para ti.' : 'Sé el primero: publica lo que necesitas.' }}</p>
    </div>
    <ul v-else class="flex flex-col gap-2" aria-label="Ofertas">
      <li v-for="p in ofertas" :key="p.id"><TarjetaPublicacion :p="p" /></li>
    </ul>
  </section>
</template>
