<script setup lang="ts">
// V10 (P13, sección 4 y 15): todas las publicaciones propias, en cualquier estado y con su motivo.
// Desde cada una se edita o se elimina. Fase 3: el aviso de sanción (RN-85) y el enlace a las reglas
// (sección 16). Fase 5: hasta cuándo sale, Marcar vendida y Renovar (AccionesMercadoPlaza).
import { useRouter } from 'vue-router'
import { Ban, FileText, PenLine, ScrollText } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiListItem from '@/design/UiListItem.vue'
import { useDatos } from '@/composables/useDatos'
import { useAhora } from '@/composables/useAhora'
import { useSesion } from '@/stores/sesion'
import TarjetaPublicacionPlaza from './TarjetaPublicacionPlaza.vue'
import AccionesMercadoPlaza from './AccionesMercadoPlaza.vue'
import { REGLAS_PLAZA, rutaPlaza, textoSancion } from './textos'

const router = useRouter()
const sesion = useSesion()
const ahora = useAhora(60_000)
const { datos, cargando, error, reintentar, cargar } = useDatos(() => api.plaza.misPublicaciones())
const { datos: perfil } = useDatos(() => api.plaza.miPerfil())
</script>

<template>
  <UiTopBar atras titulo="Mis publicaciones" />
  <main class="pb-seguro flex min-w-0 flex-col gap-3 px-4 pt-2">
    <p v-if="perfil?.sancion" class="flex gap-2 rounded-2xl bg-rose-50 px-3 py-2.5 text-sm text-rose-900" role="status">
      <Ban class="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{{ textoSancion(perfil.sancion) }}</span>
    </p>
    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargando" class="flex flex-col gap-3"><UiSkeleton alto="10rem" /><UiSkeleton alto="10rem" /></div>
    <UiEmptyState v-else-if="!datos?.length" :icono="FileText" titulo="Todavía no has publicado" texto="Cuéntales algo a tus vecinos o vende lo que ya no usas." />
    <ul v-else class="flex flex-col gap-3" aria-label="Mis publicaciones">
      <li v-for="p in datos" :key="p.id" class="flex flex-col gap-2">
        <TarjetaPublicacionPlaza :p="p" :ahora="ahora" mostrar-estado />
        <AccionesMercadoPlaza :p="p" :ahora="ahora" @cambio="cargar" />
      </li>
    </ul>
    <UiButton bloque class="mt-1" @click="router.push(rutaPlaza(sesion.usuario))"><PenLine class="size-5" aria-hidden="true" />Ir a La Plaza</UiButton>
    <UiListItem :icono="ScrollText" :titulo="REGLAS_PLAZA.titulo" subtitulo="Lo que se puede y no se puede publicar" @click="router.push({ name: 'plaza-reglas' })" />
  </main>
</template>
