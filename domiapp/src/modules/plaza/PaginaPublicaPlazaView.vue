<script setup lang="ts">
// V10 (P13, CU-100): página pública `/pl/:id`, la que abre el enlace compartido por WhatsApp. Se ve
// sin sesión y solo muestra publicaciones que están en La Plaza; lo demás dice que no está disponible.
// Invita a descargar DomiApp (o a abrir la publicación en la app si ya hay sesión).
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Download, FileX, Heart, MapPin, MessageCircle, Tag, TriangleAlert } from 'lucide-vue-next'
import { api } from '@/api'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import UiCarrusel from '@/design/UiCarrusel.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useDatos } from '@/composables/useDatos'
import { useAhora } from '@/composables/useAhora'
import { useSesion } from '@/stores/sesion'
import Logo from '@/modules/comun/Logo.vue'
import AutorPlaza from './AutorPlaza.vue'
import { NOMBRE_SECCION, textoPrecio } from './textos'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const ahora = useAhora(60_000)
const id = String(route.params.id)

const { datos: p, cargando } = useDatos(() => api.plaza.vistaPublica(id))
const fotos = computed(() => (p.value?.medios ?? []).map((m, i) => ({ src: m.ref, alt: `Foto ${i + 1}` })))
const precio = computed(() => textoPrecio(p.value?.precio))

function abrir() {
  if (sesion.usuario) void router.push({ name: 'plaza-publicacion', params: { id } })
  else void router.push({ name: 'bienvenida' })
}
</script>

<template>
  <header class="pt-seguro flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3">
    <div class="flex items-center gap-2">
      <Logo :tamano="28" />
      <span class="text-sm font-semibold text-stone-500">La Plaza</span>
    </div>
    <UiButton tamano="sm" @click="abrir">{{ sesion.usuario ? 'Abrir en la app' : 'Descarga DomiApp' }}</UiButton>
  </header>

  <main class="pb-seguro flex min-w-0 flex-col gap-4 px-4 pt-4">
    <div v-if="cargando" class="flex flex-col gap-3"><UiSkeleton alto="3rem" /><UiSkeleton alto="16rem" /></div>
    <template v-else-if="!p">
      <UiEmptyState :icono="FileX" titulo="Esta publicación ya no está disponible" texto="Puede que la hayan quitado o que todavía no esté publicada. En DomiApp encuentras lo que pasa hoy en tu pueblo." />
      <UiButton bloque @click="abrir"><Download class="size-5" aria-hidden="true" />{{ sesion.usuario ? 'Ir a La Plaza' : 'Descarga DomiApp' }}</UiButton>
    </template>
    <template v-else>
      <p class="text-sm font-semibold text-stone-500">{{ NOMBRE_SECCION[p.seccion] }} · {{ p.municipio.nombre }}</p>
      <div class="flex items-start justify-between gap-2">
        <AutorPlaza :autor="p.autor" :en="p.publicadaEn" :ahora="ahora" :tamano="44" />
        <UiBadge v-if="p.urgente" tono="peligro"><TriangleAlert class="mr-0.5 inline size-3.5 -translate-y-px" aria-hidden="true" />Urgente</UiBadge>
      </div>

      <div v-if="p.seccion === 'mercado'">
        <h1 class="text-2xl font-extrabold">{{ p.titulo }}</h1>
        <p v-if="precio" class="text-xl font-extrabold text-marca-700">{{ precio }}</p>
      </div>

      <UiCarrusel v-if="fotos.length" :fotos="fotos" />
      <p class="text-base whitespace-pre-line text-stone-800">{{ p.texto }}</p>

      <p class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-500">
        <span class="flex items-center gap-1"><Tag class="size-4" aria-hidden="true" />{{ p.categoria.nombre }}</span>
        <span class="flex items-center gap-1"><MapPin class="size-4" aria-hidden="true" />{{ p.municipio.nombre }}</span>
        <span class="flex items-center gap-1"><Heart class="size-4" aria-hidden="true" />{{ p.totalMeGusta }} Me gusta</span>
        <span class="flex items-center gap-1"><MessageCircle class="size-4" aria-hidden="true" />{{ p.totalComentarios }} comentarios</span>
      </p>

      <section class="rounded-2xl bg-marca-50 p-4 text-center" aria-label="Descargar DomiApp">
        <p class="font-bold">Comenta, dale Me gusta y entérate de lo que pasa en {{ p.municipio.nombre }}</p>
        <p class="mt-1 text-sm text-stone-600">Noticias, comunidad y mercado de tu pueblo, en DomiApp.</p>
        <UiButton class="mt-3" bloque @click="abrir"><Download class="size-5" aria-hidden="true" />{{ sesion.usuario ? 'Abrir en la app' : 'Descarga DomiApp' }}</UiButton>
      </section>
    </template>
  </main>
</template>
