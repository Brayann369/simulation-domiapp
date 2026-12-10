<script setup lang="ts">
// CU-56: negocios favoritos del cliente.
import { AlertTriangle, Heart } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import { useDatos } from '@/composables/useDatos'
import { useAhora } from '@/composables/useAhora'
import TarjetaNegocio from './TarjetaNegocio.vue'

const ahora = useAhora(30_000)
const { datos, cargando, error, reintentar } = useDatos(() => api.negocios.favoritos())
</script>

<template>
  <UiTopBar titulo="Favoritos" :atras="true" />

  <main class="flex min-w-0 flex-col gap-3 p-4">
    <template v-if="cargando">
      <UiSkeleton v-for="i in 3" :key="i" alto="6rem" />
    </template>

    <UiEmptyState v-else-if="error && !datos" :icono="AlertTriangle" titulo="No pudimos cargar tus favoritos" :texto="error">
      <UiButton @click="reintentar">Reintentar</UiButton>
    </UiEmptyState>

    <UiEmptyState v-else-if="!datos?.length" :icono="Heart" titulo="Aún no tienes favoritos" texto="Toca el corazón en un negocio para tenerlo a la mano.">
      <RouterLink to="/c/negocios" class="inline-flex min-h-11 items-center rounded-2xl bg-marca-500 px-5 font-semibold text-white">Ver negocios</RouterLink>
    </UiEmptyState>

    <TarjetaNegocio v-for="r in datos ?? []" v-else :key="r.negocio.id" :r="r" :ahora="ahora" />
  </main>
</template>
