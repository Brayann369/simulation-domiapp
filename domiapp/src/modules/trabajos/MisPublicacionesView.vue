<script setup lang="ts">
// CU-83: las publicaciones de quien tiene la sesión, primero las activas. Desde cada una ve los
// interesados, renueva o la cierra.
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Megaphone } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useDatos } from '@/composables/useDatos'
import TarjetaPublicacion from './TarjetaPublicacion.vue'

const router = useRouter()
const { datos, cargando, error, reintentar } = useDatos(() => api.trabajos.misPublicaciones())
const activas = computed(() => (datos.value ?? []).filter((p) => p.estado === 'activa'))
const anteriores = computed(() => (datos.value ?? []).filter((p) => p.estado !== 'activa'))
</script>

<template>
  <UiTopBar atras="/c/trabajos?seccion=ofertas" titulo="Mis publicaciones" />
  <main class="pb-seguro flex flex-col gap-3 px-4 pt-2">
    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargando" class="flex flex-col gap-2"><UiSkeleton alto="6rem" /><UiSkeleton alto="6rem" /></div>
    <UiEmptyState v-else-if="!datos?.length" :icono="Megaphone" titulo="Todavía no has publicado" texto="Cuenta lo que necesitas y te escriben los trabajadores del pueblo." />
    <template v-else>
      <ul v-if="activas.length" class="flex flex-col gap-2" aria-label="Activas">
        <li v-for="p in activas" :key="p.id"><TarjetaPublicacion :p="p" /></li>
      </ul>
      <template v-if="anteriores.length">
        <h2 class="mt-3 text-sm font-semibold text-stone-500">Anteriores</h2>
        <ul class="flex flex-col gap-2 opacity-80" aria-label="Anteriores">
          <li v-for="p in anteriores" :key="p.id"><TarjetaPublicacion :p="p" /></li>
        </ul>
      </template>
    </template>
    <UiButton bloque class="mt-2" @click="router.push({ name: 'c-publicar' })"><Megaphone class="size-5" aria-hidden="true" />Publicar otra</UiButton>
  </main>
</template>
