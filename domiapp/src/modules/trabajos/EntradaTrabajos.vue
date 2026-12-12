<script setup lang="ts">
// V9: entrada a Trabajos desde el Perfil del cliente y del prestador (CU-72, CU-73 y RN-64).
import { computed } from 'vue'
import { Hammer, UserPlus } from 'lucide-vue-next'
import { api } from '@/api'
import UiListItem from '@/design/UiListItem.vue'
import { useDatos } from '@/composables/useDatos'

const { datos: perfil, cargando } = useDatos(() => api.trabajos.miPerfil())

const subtitulo = computed(() => {
  const p = perfil.value
  if (!p) return ''
  if (p.perfil.estado === 'pendiente_asistido') return 'Falta que lo apruebes'
  const nombres = p.oficios.map((o) => o.nombre).join(', ')
  return p.visible ? `${nombres} · ${p.disponibleHoy ? 'Disponible hoy' : 'Apareces en búsquedas'}` : `${nombres} · No apareces todavía`
})
</script>

<template>
  <div class="tarjeta mx-4 mt-4 divide-y divide-stone-100 overflow-hidden">
    <template v-if="!cargando">
      <UiListItem v-if="perfil" :icono="Hammer" titulo="Mi perfil de trabajador" :subtitulo="subtitulo" to="/trabajos/perfil" />
      <UiListItem v-else :icono="Hammer" titulo="Además tengo un oficio" subtitulo="Ofrece tu trabajo en el pueblo" to="/trabajos/oficios" />
    </template>
    <div v-else class="min-h-16" aria-hidden="true" />
    <UiListItem :icono="UserPlus" titulo="Crear el perfil de otra persona" subtitulo="Para quien no maneja el celular" to="/trabajos/asistido" />
  </div>
</template>
