<script setup lang="ts">
// V10 (P13, sección 15): una publicación en el feed o en "Mis publicaciones". Autor con insignia,
// tiempo, texto recortado, primera foto, precio en el Mercado, contadores y etiquetas Urgente y Fijada.
import { computed } from 'vue'
import { Heart, MessageCircle, Pin, TriangleAlert } from 'lucide-vue-next'
import type { PublicacionPlazaVista } from '@/api'
import UiBadge from '@/design/UiBadge.vue'
import UiImagen from '@/design/UiImagen.vue'
import AutorPlaza from './AutorPlaza.vue'
import { ESTADO_PLAZA, textoPrecio } from './textos'

const props = defineProps<{ p: PublicacionPlazaVista; ahora: number; mostrarEstado?: boolean }>()
const foto = computed(() => props.p.medios[0])
const precio = computed(() => textoPrecio(props.p.precio))
</script>

<template>
  <RouterLink :to="{ name: 'plaza-publicacion', params: { id: p.id } }" class="tarjeta flex flex-col gap-2.5 p-3 active:bg-stone-50" :class="p.urgente ? 'ring-2 ring-peligro' : ''">
    <div class="flex items-start justify-between gap-2">
      <AutorPlaza :autor="p.autor" :en="p.publicadaEn ?? p.creadaEn" :ahora="ahora" />
      <div class="flex shrink-0 flex-col items-end gap-1">
        <UiBadge v-if="p.urgente" tono="peligro"><TriangleAlert class="mr-0.5 inline size-3.5 -translate-y-px" aria-hidden="true" />Urgente</UiBadge>
        <UiBadge v-if="p.fijada" tono="info"><Pin class="mr-0.5 inline size-3.5 -translate-y-px" aria-hidden="true" />Fijada</UiBadge>
        <UiBadge v-if="mostrarEstado" :tono="ESTADO_PLAZA[p.estado].tono">{{ ESTADO_PLAZA[p.estado].texto }}</UiBadge>
      </div>
    </div>
    <div v-if="p.seccion === 'mercado'" class="flex items-baseline justify-between gap-2">
      <p class="min-w-0 font-bold">{{ p.titulo }}</p>
      <p v-if="precio" class="shrink-0 font-extrabold text-marca-700">{{ precio }}</p>
    </div>
    <p class="line-clamp-3 text-sm whitespace-pre-line text-stone-800">{{ p.texto }}</p>
    <div v-if="foto" class="aspect-[4/3] overflow-hidden rounded-xl">
      <UiImagen :src="foto.refMiniatura" :alt="p.titulo ?? `Foto de la publicación de ${p.autor.nombre}`" />
    </div>
    <p v-if="mostrarEstado && p.motivoEstado" class="text-sm text-peligro">Motivo: {{ p.motivoEstado }}</p>
    <div class="flex items-center gap-4 text-xs text-stone-500">
      <span class="flex items-center gap-1"><Heart class="size-4" :class="p.meGusta && 'text-rose-600'" :fill="p.meGusta ? 'currentColor' : 'none'" aria-hidden="true" />{{ p.totalMeGusta }}<span class="sr-only"> Me gusta</span></span>
      <span class="flex items-center gap-1"><MessageCircle class="size-4" aria-hidden="true" />{{ p.totalComentarios }}<span class="sr-only"> comentarios</span></span>
      <span class="ml-auto truncate">{{ p.categoria.nombre }}</span>
    </div>
  </RouterLink>
</template>
