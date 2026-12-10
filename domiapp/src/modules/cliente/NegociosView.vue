<script setup lang="ts">
// CU-35 / CU-71: negocios por alcance (mi municipio, otro municipio, pueblos cercanos), categorías
// (varias a la vez), búsqueda e insignia de ruta compartida. Los de otros municipios solo aparecen si
// tienen ruta abierta hacia el del cliente (lo filtra el servidor, RN-38 / RN-43).
import { computed, onMounted, ref, watch } from 'vue'
import { AlertTriangle, ChevronRight, Heart, Route, Search, Store, X } from 'lucide-vue-next'
import { api, type FiltroNegocios } from '@/api'
import type { Municipio } from '@/domain/types'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import { useDatos } from '@/composables/useDatos'
import { useAhora } from '@/composables/useAhora'
import { useSesion } from '@/stores/sesion'
import TarjetaNegocio from './negocios/TarjetaNegocio.vue'
import { filtroNegocios as filtro } from './negocios/filtro'
import { ALCANCES, cuando, plural } from './negocios/textos'

const sesion = useSesion()
const ahora = useAhora(30_000)

// ---------- municipios (para "Otro municipio") ----------
const municipios = ref<Municipio[]>([])
const otrosMunicipios = computed(() => municipios.value.filter((m) => m.id !== sesion.cliente?.municipioId))
const miMunicipio = computed(() => municipios.value.find((m) => m.id === sesion.cliente?.municipioId)?.nombre)
onMounted(async () => {
  try {
    municipios.value = await api.geo.municipios()
    if (!filtro.municipioId) filtro.municipioId = otrosMunicipios.value[0]?.id ?? ''
  } catch {
    // sin la lista, "Otro municipio" muestra todos los que tienen ruta
  }
})

// ---------- datos ----------
const textoBusqueda = ref(filtro.texto)
let espera: ReturnType<typeof setTimeout> | undefined
watch(textoBusqueda, (t) => {
  clearTimeout(espera)
  espera = setTimeout(() => (filtro.texto = t.trim()), 300)
})

function consulta(): FiltroNegocios {
  return {
    alcance: filtro.alcance,
    municipioId: filtro.alcance === 'otro_municipio' ? filtro.municipioId || undefined : undefined,
    categorias: [...filtro.categorias],
    texto: filtro.texto || undefined,
  }
}
const { datos, cargando, error, cargar, reintentar } = useDatos(() => api.negocios.listar(consulta()))
watch(
  () => [filtro.alcance, filtro.municipioId, filtro.texto, filtro.categorias.join('|')],
  () => void cargar(),
)

const { datos: categorias } = useDatos(() => api.negocios.categorias())
const { datos: rutas } = useDatos(() => api.negocios.rutas())
const rutasAbiertas = computed(() => (rutas.value ?? []).filter((r) => r.ruta.estado === 'abierta'))
const proximaRuta = computed(() => [...rutasAbiertas.value].sort((a, b) => a.ruta.saleEn - b.ruta.saleEn)[0])

const tiene = (c: string) => filtro.categorias.includes(c)
function alternarCategoria(c: string) {
  filtro.categorias = tiene(c) ? filtro.categorias.filter((x) => x !== c) : [...filtro.categorias, c]
}

const lista = computed(() => {
  const todos = datos.value ?? []
  return [...todos.filter((r) => r.abierto), ...todos.filter((r) => !r.abierto)]
})

const vacio = computed(() => {
  if (filtro.texto || filtro.categorias.length)
    return { titulo: 'No encontramos negocios', texto: 'Prueba con otra búsqueda o quita algunas categorías.' }
  if (filtro.alcance === 'mi_municipio')
    return { titulo: 'Aún no hay negocios aquí', texto: `Pronto verás los negocios de ${miMunicipio.value ?? 'tu municipio'}.` }
  return {
    titulo: 'Ningún negocio tiene ruta hacia ti',
    texto: 'Solo ves negocios de otros pueblos cuando abren una ruta compartida hacia tu municipio.',
  }
})

function limpiar() {
  textoBusqueda.value = ''
  filtro.texto = ''
  filtro.categorias = []
}

const CHIP = 'inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-4 text-sm font-medium ring-1 transition'
</script>

<template>
  <UiTopBar titulo="Negocios">
    <template #derecha>
      <RouterLink to="/c/favoritos" class="flex size-11 items-center justify-center rounded-full text-rose-500 active:bg-rose-50" aria-label="Negocios favoritos">
        <Heart class="size-6" />
      </RouterLink>
    </template>
  </UiTopBar>

  <main class="flex min-w-0 flex-col gap-3 px-4 pt-3 pb-4">
    <!-- Alcance -->
    <div role="radiogroup" aria-label="Dónde buscar" class="grid grid-cols-3 gap-1 rounded-2xl bg-stone-200/70 p-1">
      <button
        v-for="a in ALCANCES"
        :key="a.id"
        type="button"
        role="radio"
        :aria-checked="filtro.alcance === a.id"
        class="min-h-11 rounded-xl px-1 text-[13px] leading-tight font-semibold transition"
        :class="filtro.alcance === a.id ? 'bg-white text-tinta shadow-sm' : 'text-stone-600'"
        @click="filtro.alcance = a.id"
      >
        {{ a.texto }}
      </button>
    </div>

    <label v-if="filtro.alcance === 'otro_municipio'" class="flex min-w-0 flex-col gap-1.5">
      <span class="text-sm font-medium text-stone-700">¿Cuál municipio?</span>
      <select
        v-model="filtro.municipioId"
        class="min-h-12 w-full min-w-0 rounded-2xl bg-white px-4 ring-1 ring-stone-200 outline-none focus:ring-marca-400"
      >
        <option value="">Todos los que tienen ruta</option>
        <option v-for="m in otrosMunicipios" :key="m.id" :value="m.id">{{ m.nombre }}</option>
      </select>
    </label>
    <p v-else-if="filtro.alcance === 'cercanos'" class="text-sm text-stone-500">Negocios de pueblos vecinos con ruta compartida hacia {{ miMunicipio ?? 'tu municipio' }}.</p>

    <!-- Búsqueda -->
    <div class="flex min-w-0 items-center rounded-2xl bg-white ring-1 ring-stone-200 focus-within:ring-marca-400">
      <Search class="ml-4 size-5 shrink-0 text-stone-400" aria-hidden="true" />
      <input
        v-model="textoBusqueda"
        type="search"
        inputmode="search"
        enterkeyhint="search"
        placeholder="Busca un negocio o producto"
        aria-label="Buscar negocios"
        class="min-h-12 w-full min-w-0 bg-transparent px-3 outline-none placeholder:text-stone-400"
      />
      <button v-if="textoBusqueda" type="button" class="flex size-11 shrink-0 items-center justify-center text-stone-500" aria-label="Borrar búsqueda" @click="textoBusqueda = ''">
        <X class="size-5" />
      </button>
    </div>

    <!-- Categorías (varias) -->
    <div v-if="categorias?.length" class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Categorías">
      <button
        type="button"
        :class="[CHIP, !filtro.categorias.length ? 'bg-tinta text-white ring-tinta' : 'bg-white text-stone-700 ring-stone-200']"
        :aria-pressed="!filtro.categorias.length"
        @click="filtro.categorias = []"
      >
        Todas
      </button>
      <button
        v-for="c in categorias"
        :key="c"
        type="button"
        :class="[CHIP, tiene(c) ? 'bg-marca-500 text-white ring-marca-500' : 'bg-white text-stone-700 ring-stone-200']"
        :aria-pressed="tiene(c)"
        @click="alternarCategoria(c)"
      >
        {{ c }}
      </button>
    </div>

    <!-- Rutas compartidas -->
    <RouterLink to="/c/rutas" class="tarjeta flex min-h-16 items-center gap-3 bg-sky-50 p-3 ring-1 ring-sky-200">
      <div class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
        <Route class="size-6" aria-hidden="true" />
      </div>
      <div class="min-w-0 flex-1">
        <p class="font-bold">Rutas compartidas</p>
        <p class="text-sm text-stone-600">
          <template v-if="proximaRuta">
            {{ plural(rutasAbiertas.length, 'ruta abierta', 'rutas abiertas') }} · la próxima {{ cuando(proximaRuta.ruta.saleEn, ahora) }}
          </template>
          <template v-else>Pide de otros pueblos con domicilio a precio fijo</template>
        </p>
      </div>
      <ChevronRight class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
    </RouterLink>

    <!-- Lista -->
    <template v-if="cargando">
      <UiSkeleton v-for="i in 4" :key="i" alto="6rem" />
    </template>

    <UiEmptyState v-else-if="error && !datos" :icono="AlertTriangle" titulo="No pudimos cargar los negocios" :texto="error">
      <UiButton @click="reintentar">Reintentar</UiButton>
    </UiEmptyState>

    <UiEmptyState v-else-if="!lista.length" :icono="Store" :titulo="vacio.titulo" :texto="vacio.texto">
      <UiButton v-if="filtro.texto || filtro.categorias.length" variante="secundario" @click="limpiar">Quitar filtros</UiButton>
    </UiEmptyState>

    <template v-else>
      <p class="text-sm text-stone-500" aria-live="polite">{{ plural(lista.length, 'negocio', 'negocios') }}</p>
      <TarjetaNegocio v-for="r in lista" :key="r.negocio.id" :r="r" :ahora="ahora" />
    </template>
  </main>
</template>
