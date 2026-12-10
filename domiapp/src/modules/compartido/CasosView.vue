<script setup lang="ts">
// CU-61: casos en atención al cliente (servicios archivados, reclamos, mandados cancelados con compras).
import { computed } from 'vue'
import { AlertTriangle, Headset } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import { useDatos } from '@/composables/useDatos'
import { useSesion } from '@/stores/sesion'
import TarjetaCaso from './TarjetaCaso.vue'

const sesion = useSesion()
const { datos, cargando, error, reintentar } = useDatos(() => api.moderacion.casos())
const abiertos = computed(() => (datos.value ?? []).filter((c) => c.estado === 'abierto').sort((a, b) => b.abiertoEn - a.abiertoEn))
const resueltos = computed(() =>
  (datos.value ?? []).filter((c) => c.estado === 'resuelto').sort((a, b) => (b.resueltoEn ?? b.abiertoEn) - (a.resueltoEn ?? a.abiertoEn)),
)
const rutaServicio = (id: string) => (sesion.prestador ? `/p/servicio/${id}` : `/c/servicio/${id}`)
</script>

<template>
  <UiTopBar titulo="Atención al cliente" :atras="true" />
  <main class="flex min-w-0 flex-col gap-3 p-4 pb-10">
    <template v-if="cargando">
      <UiSkeleton v-for="i in 2" :key="i" alto="8rem" />
    </template>

    <UiEmptyState v-else-if="error && !datos" :icono="AlertTriangle" titulo="No pudimos cargar tus casos" :texto="error">
      <UiButton @click="reintentar">Reintentar</UiButton>
    </UiEmptyState>

    <UiEmptyState
      v-else-if="!abiertos.length && !resueltos.length"
      :icono="Headset"
      titulo="No tienes casos abiertos"
      texto="Si un servicio necesita revisión (por ejemplo, faltó un código), aquí verás cómo va."
    />

    <template v-else>
      <template v-if="abiertos.length">
        <h2 class="text-lg font-extrabold">En atención</h2>
        <div v-for="c in abiertos" :key="c.id" class="flex flex-col gap-1">
          <TarjetaCaso :caso="c" />
          <RouterLink :to="rutaServicio(c.servicioId)" class="flex min-h-11 items-center self-start px-1 text-sm font-semibold text-marca-700">
            Ver el servicio
          </RouterLink>
        </div>
      </template>
      <template v-if="resueltos.length">
        <h2 class="mt-2 text-lg font-extrabold">Resueltos</h2>
        <div v-for="c in resueltos" :key="c.id" class="flex flex-col gap-1">
          <TarjetaCaso :caso="c" />
          <RouterLink :to="rutaServicio(c.servicioId)" class="flex min-h-11 items-center self-start px-1 text-sm font-semibold text-marca-700">
            Ver el servicio
          </RouterLink>
        </div>
      </template>
    </template>
  </main>
</template>
