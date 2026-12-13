<script setup lang="ts">
// V10 (P13, CU-89): inicio de La Plaza en las dos apps. Pestañas Noticias, Comunidad y Mercado,
// selector de municipio, filtro de categoría, fijadas arriba y Publicar según los permisos (RN-68).
// La sección, el municipio y la categoría van en la URL para volver al mismo lugar. Lo que aprueba un
// moderador aparece sin recargar (evento `cambio`).
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Ban, ChevronDown, FileText, MapPin, Megaphone, MessagesSquare, Newspaper, PenLine, Store } from 'lucide-vue-next'
import { api } from '@/api'
import type { PublicacionPlazaVista } from '@/api'
import { CONFIG } from '@/domain/config'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useDatos } from '@/composables/useDatos'
import { useAhora } from '@/composables/useAhora'
import { useSesion } from '@/stores/sesion'
import HojaMunicipio from './HojaMunicipio.vue'
import TarjetaPublicacionPlaza from './TarjetaPublicacionPlaza.vue'
import { NOMBRE_SECCION, SECCIONES, seccionDeSlug, slugDe, textoSancion } from './textos'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const ahora = useAhora(60_000)

const seccion = computed(() => seccionDeSlug(route.query.seccion))
const propio = computed(() => sesion.usuario?.municipioId ?? CONFIG.municipios.inicial)
const municipioId = computed(() => (typeof route.query.municipio === 'string' && route.query.municipio) || propio.value)
const categoria = computed(() => (typeof route.query.categoria === 'string' && route.query.categoria) || undefined)
const categorias = computed(() => CONFIG.plaza.categorias[seccion.value])

function cambiar(q: { seccion?: string; municipio?: string; categoria?: string | null }) {
  const query: Record<string, string> = {}
  const s = q.seccion ?? slugDe(seccion.value)
  if (s !== 'noticias') query.seccion = s
  const m = q.municipio ?? municipioId.value
  if (m !== propio.value) query.municipio = m
  const c = q.categoria === null ? undefined : (q.categoria ?? (q.seccion ? undefined : categoria.value))
  if (c) query.categoria = c
  void router.replace({ query })
}

const { datos: municipios } = useDatos(() => api.geo.municipios())
const nombreMunicipio = computed(() => municipios.value?.find((m) => m.id === municipioId.value)?.nombre ?? '')
const hojaMunicipio = ref(false)

const { datos: perfil } = useDatos(() => api.plaza.miPerfil())
// Fase 5 (CU-101): conversaciones del Mercado, con los mensajes sin leer.
const { datos: chats } = useDatos(() => api.plaza.chats())
const sinLeer = computed(() => (chats.value ?? []).reduce((n, c) => n + c.noLeidos, 0))
// RN-85: con una sanción vigente se lee, pero no se publica.
const puedePublicar = computed(() => (perfil.value?.secciones.includes(seccion.value) ?? false) && !perfil.value?.sancion)

// Feed con "Cargar más": se vuelven a pedir las páginas ya abiertas en cada `cambio`, para que lo
// nuevo aparezca arriba sin perder lo que ya se veía.
const paginas = ref(1)
const clave = computed(() => `${municipioId.value}|${seccion.value}|${categoria.value ?? ''}`)
const { datos: feed, cargando, error, reintentar, cargar } = useDatos(async () => {
  const k = clave.value
  const filtro = { municipioId: municipioId.value, seccion: seccion.value, categoria: categoria.value }
  const items: PublicacionPlazaVista[] = []
  let cursor: string | undefined
  for (let i = 0; i < paginas.value; i++) {
    const pagina = await api.plaza.feed({ ...filtro, cursor })
    items.push(...pagina.items)
    cursor = pagina.siguiente
    if (!cursor) break
  }
  return { clave: k, items, siguiente: cursor }
})
watch(clave, () => {
  paginas.value = 1
  void cargar()
})
const vigente = computed(() => (feed.value?.clave === clave.value ? feed.value : null))
const cargandoMas = ref(false)
async function cargarMas() {
  cargandoMas.value = true
  paginas.value++
  await cargar()
  cargandoMas.value = false
}

const VACIO: Record<string, string> = {
  noticia: 'Aquí salen los avisos de la alcaldía, tránsito y los reporteros del pueblo.',
  comunidad: 'Perdidos y encontrados, eventos, preguntas y ayudas entre vecinos.',
  mercado: 'Lo que venden los vecinos: ropa, productos del campo, animales y más.',
}
</script>

<template>
  <UiTopBar titulo="La Plaza">
    <template #derecha>
      <RouterLink :to="{ name: 'plaza-chats' }" class="relative flex size-11 items-center justify-center rounded-full text-stone-700 active:bg-stone-100" :aria-label="sinLeer ? `Mensajes del Mercado, ${sinLeer} sin leer` : 'Mensajes del Mercado'">
        <MessagesSquare class="size-6" aria-hidden="true" />
        <span v-if="sinLeer" class="absolute top-1 right-1 grid min-w-4.5 place-items-center rounded-full bg-marca-500 px-1 text-[11px] font-bold text-white" aria-hidden="true">{{ sinLeer }}</span>
      </RouterLink>
      <RouterLink :to="{ name: 'plaza-mias' }" class="flex size-11 items-center justify-center rounded-full text-stone-700 active:bg-stone-100" aria-label="Mis publicaciones">
        <FileText class="size-6" aria-hidden="true" />
      </RouterLink>
    </template>
  </UiTopBar>

  <main class="flex min-w-0 flex-col gap-3 px-4 pt-1 pb-4">
    <button type="button" class="flex min-h-11 items-center gap-1.5 self-start rounded-full bg-white px-3 text-sm font-semibold shadow-sm ring-1 ring-stone-200" :aria-label="`Municipio: ${nombreMunicipio}. Cambiar`" @click="hojaMunicipio = true">
      <MapPin class="size-4 text-marca-600" aria-hidden="true" />{{ nombreMunicipio || '…' }}<ChevronDown class="size-4 text-stone-500" aria-hidden="true" />
    </button>

    <div role="tablist" aria-label="Secciones de La Plaza" class="grid grid-cols-3 gap-1 rounded-2xl bg-stone-200/70 p-1">
      <button
        v-for="s in SECCIONES"
        :key="s.id"
        type="button"
        role="tab"
        :aria-selected="seccion === s.id"
        class="min-h-11 rounded-xl px-1 text-sm font-semibold transition"
        :class="seccion === s.id ? 'bg-white text-tinta shadow-sm' : 'text-stone-600'"
        @click="cambiar({ seccion: s.slug })"
      >
        {{ s.texto }}
      </button>
    </div>

    <div class="-mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="group" aria-label="Filtrar por categoría">
      <button
        type="button"
        class="min-h-9 shrink-0 rounded-full px-3 text-sm font-medium ring-1"
        :class="!categoria ? 'bg-tinta text-white ring-tinta' : 'bg-white text-stone-700 ring-stone-200'"
        :aria-pressed="!categoria"
        @click="cambiar({ categoria: null })"
      >
        Todas
      </button>
      <button
        v-for="c in categorias"
        :key="c.id"
        type="button"
        class="min-h-9 shrink-0 rounded-full px-3 text-sm font-medium whitespace-nowrap ring-1"
        :class="categoria === c.id ? 'bg-tinta text-white ring-tinta' : 'bg-white text-stone-700 ring-stone-200'"
        :aria-pressed="categoria === c.id"
        @click="cambiar({ categoria: c.id })"
      >
        {{ c.nombre }}
      </button>
    </div>

    <p v-if="perfil?.sancion" class="flex gap-2 rounded-2xl bg-rose-50 px-3 py-2.5 text-sm text-rose-900" role="status">
      <Ban class="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{{ textoSancion(perfil.sancion) }}</span>
    </p>
    <UiButton v-else-if="puedePublicar" bloque tamano="md" @click="router.push({ name: 'plaza-publicar', query: { seccion: slugDe(seccion) } })">
      <PenLine class="size-5" aria-hidden="true" />Publicar en {{ NOMBRE_SECCION[seccion] }}
    </UiButton>
    <p v-else-if="perfil && seccion === 'noticia'" class="rounded-2xl bg-sky-50 px-3 py-2 text-sm text-sky-900">
      En Noticias publican la alcaldía, las entidades oficiales y los reporteros verificados. Tú puedes publicar en Comunidad y Mercado{{ perfil.puedeReportar ? ', y enviarnos un reporte de lo que ves en la calle' : '' }}.
    </p>
    <!-- Fase 4 (CU-104): el domiciliario manda reportes desde la calle. -->
    <UiButton v-if="perfil?.puedeReportar && !perfil.sancion && seccion === 'noticia'" variante="secundario" bloque tamano="md" @click="router.push({ name: 'plaza-reporte' })">
      <Megaphone class="size-5" aria-hidden="true" />Enviar reporte
    </UiButton>

    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargando || !vigente" class="flex flex-col gap-3"><UiSkeleton alto="14rem" /><UiSkeleton alto="14rem" /></div>
    <UiEmptyState v-else-if="!vigente.items.length" :icono="Newspaper" :titulo="categoria ? 'Nada en esta categoría' : 'Todavía no hay publicaciones'" :texto="VACIO[seccion]" />
    <template v-else>
      <ul class="flex flex-col gap-3" :aria-label="`${NOMBRE_SECCION[seccion]} de ${nombreMunicipio}`">
        <li v-for="p in vigente.items" :key="p.id" class="flex flex-col gap-1.5">
          <TarjetaPublicacionPlaza :p="p" :ahora="ahora" />
          <!-- Fase 5 (RN-74): la promoción de un negocio lleva a su tienda -->
          <UiButton v-if="p.negocioId && p.categoria.id === 'promociones' && sesion.cliente" tamano="sm" bloque @click="router.push({ name: 'c-negocio', params: { id: p.negocioId } })">
            <Store class="size-4" aria-hidden="true" />Pedir en {{ p.autor.nombre }}
          </UiButton>
        </li>
      </ul>
      <UiButton v-if="vigente.siguiente" variante="secundario" tamano="md" bloque :cargando="cargandoMas" @click="cargarMas">Cargar más</UiButton>
    </template>
  </main>

  <HojaMunicipio v-model="hojaMunicipio" :municipios="municipios ?? []" :actual="municipioId" :propio="propio" @elegir="(id) => cambiar({ municipio: id })" />
</template>
