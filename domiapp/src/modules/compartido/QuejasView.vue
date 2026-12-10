<script setup lang="ts">
// CU-58: las quejas que presentó quien tiene la sesión (cliente o prestador) y su estado.
import { computed } from 'vue'
import { AlertTriangle, MessageSquareWarning } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import { useDatos } from '@/composables/useDatos'
import { useSesion } from '@/stores/sesion'
import TarjetaQueja from './TarjetaQueja.vue'

const sesion = useSesion()
const { datos, cargando, error, reintentar } = useDatos(() => api.moderacion.misQuejas())
const lista = computed(() => [...(datos.value ?? [])].sort((a, b) => b.en - a.en))
const abiertas = computed(() => lista.value.filter((q) => q.estado !== 'resuelta').length)
const actividad = computed(() => (sesion.prestador ? '/p/servicios' : '/c/actividad'))
</script>

<template>
  <UiTopBar titulo="Mis quejas" :atras="true" />
  <main class="flex min-w-0 flex-col gap-3 p-4 pb-10">
    <template v-if="cargando">
      <UiSkeleton v-for="i in 3" :key="i" alto="7rem" />
    </template>

    <UiEmptyState v-else-if="error && !datos" :icono="AlertTriangle" titulo="No pudimos cargar tus quejas" :texto="error">
      <UiButton @click="reintentar">Reintentar</UiButton>
    </UiEmptyState>

    <UiEmptyState
      v-else-if="!lista.length"
      :icono="MessageSquareWarning"
      titulo="No has presentado quejas"
      :texto="`Si algo salió mal, abre el servicio en ${sesion.prestador ? 'Servicios' : 'Actividad'} y toca «Presentar queja».`"
    >
      <RouterLink :to="actividad" class="inline-flex min-h-11 items-center rounded-2xl bg-marca-50 px-5 font-semibold text-marca-700 ring-1 ring-marca-200">
        Ver mis servicios
      </RouterLink>
    </UiEmptyState>

    <template v-else>
      <p class="text-sm text-stone-500">
        {{ abiertas ? `${abiertas} ${abiertas === 1 ? 'queja abierta' : 'quejas abiertas'}: te avisamos cuando haya respuesta.` : 'Todas tus quejas están resueltas.' }}
      </p>
      <TarjetaQueja v-for="q in lista" :key="q.id" :queja="q" />
    </template>
  </main>
</template>
