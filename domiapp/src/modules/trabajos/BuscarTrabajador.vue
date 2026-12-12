<script setup lang="ts">
// CU-75 Buscar trabajadores: se escribe un oficio o una palabra ("maestro", "pañete"; RN-49) o se
// toca en la lista. Salen primero los del municipio y después los "Cercanos" (RN-53), con los
// disponibles hoy arriba (RN-54, RN-55). Filtros, sugerencias de parecidos (2a), opciones cuando no
// hay nadie (2b) y "Avísame" (CU-85). La búsqueda vive en la URL para volver al mismo resultado.
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { watchDebounced } from '@vueuse/core'
import { BellRing, Check, MapPinned, Megaphone, Search, SearchX, Store, X } from 'lucide-vue-next'
import { api, type BusquedaTrabajadores, type ResultadoBusquedaTrabajadores } from '@/api'
import UiButton from '@/design/UiButton.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import { fecha } from '@/domain/formato'
import TarjetaTrabajador from './TarjetaTrabajador.vue'
import HojaAvisame from './HojaAvisame.vue'

const route = useRoute()
const router = useRouter()

/** Los más buscados en un pueblo, para empezar con un toque. */
const POPULARES = ['albanil', 'aseo-casas', 'plomero', 'electricista', 'pintor', 'jornalero', 'cargue-descargue', 'mecanico-motos']

const q = (k: string) => (typeof route.query[k] === 'string' ? (route.query[k] as string) : '')
const consulta = computed<BusquedaTrabajadores | null>(() => {
  const texto = q('q').trim()
  const oficioId = q('oficio')
  if (!texto && !oficioId) return null
  return { texto, oficioId: oficioId || undefined, cercanos: q('cerca') !== '0', disponiblesHoy: q('hoy') === '1', verificados: q('verif') === '1', ampliado: q('amplio') === '1' }
})

function cambiarQuery(cambios: Record<string, string | undefined>) {
  const query = { ...route.query, ...cambios }
  for (const k of Object.keys(query)) if (query[k] === undefined || query[k] === '') delete query[k]
  void router.replace({ query })
}

// Lo que se escribe se busca solo, sin tocar nada (y borra el oficio elegido de la lista).
const texto = ref(q('q'))
watch(() => route.query.q, (v) => {
  if ((v ?? '') !== texto.value) texto.value = typeof v === 'string' ? v : ''
})
watchDebounced(texto, (v) => {
  if (v !== q('q')) cambiarQuery({ q: v, oficio: undefined, amplio: undefined })
}, { debounce: 350 })

function elegirOficio(o: { id: string; nombre: string }) {
  texto.value = o.nombre
  cambiarQuery({ q: o.nombre, oficio: o.id, amplio: undefined })
}
function limpiar() {
  texto.value = ''
  cambiarQuery({ q: undefined, oficio: undefined, amplio: undefined, hoy: undefined, verif: undefined, cerca: undefined })
}

// Resultados
const buscando = ref(false)
const { datos: r, error, cargar } = useDatos<ResultadoBusquedaTrabajadores | null>(() => (consulta.value ? api.trabajos.buscar(consulta.value) : Promise.resolve(null)))
watch(consulta, async () => {
  buscando.value = true
  await cargar()
  buscando.value = false
}, { deep: true })

const total = computed(() => (r.value ? r.value.propios.length + r.value.cercanos.length : 0))
const hayFiltros = computed(() => !!consulta.value && (consulta.value.disponiblesHoy || consulta.value.verificados || consulta.value.cercanos === false))
const FILTROS = [
  { k: 'cerca', texto: 'Cercanos', activo: () => q('cerca') !== '0', valor: (on: boolean) => (on ? '0' : undefined) },
  { k: 'hoy', texto: 'Disponibles hoy', activo: () => q('hoy') === '1', valor: (on: boolean) => (on ? undefined : '1') },
  { k: 'verif', texto: 'Verificados', activo: () => q('verif') === '1', valor: (on: boolean) => (on ? undefined : '1') },
]

// Sin búsqueda: lista de oficios y alertas.
const { datos: categorias } = useDatos(() => api.trabajos.oficios())
const populares = computed(() => {
  const todos = (categorias.value ?? []).flatMap((c) => c.oficios)
  return POPULARES.flatMap((id) => todos.filter((o) => o.id === id))
})
const { datos: alertas, cargar: cargarAlertas } = useDatos(() => api.trabajos.alertas())
const { ejecutar } = useAccion()
async function cancelarAlerta(id: string) {
  await ejecutar(() => api.trabajos.cancelarAlerta(id), { exito: 'Alerta cancelada', toastError: true })
  await Promise.all([cargar(), cargarAlertas()])
}

const hojaAvisame = ref(false)
async function alertaCreada() {
  await Promise.all([cargar(), cargarAlertas()])
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3">
    <div class="flex min-w-0 items-center gap-2 rounded-2xl bg-white px-3 ring-1 ring-stone-200 focus-within:ring-2 focus-within:ring-marca-400">
      <Search class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
      <input
        v-model="texto"
        type="search"
        enterkeyhint="search"
        autocomplete="off"
        aria-label="¿Qué trabajador necesitas?"
        placeholder="Ej. maestro, plomero, aseo"
        class="min-h-12 min-w-0 flex-1 bg-transparent text-base outline-none focus-visible:shadow-none [&::-webkit-search-cancel-button]:hidden"
      />
      <button v-if="texto" type="button" class="-mr-1 grid size-11 shrink-0 place-items-center rounded-full text-stone-500" aria-label="Borrar búsqueda" @click="limpiar">
        <X class="size-5" aria-hidden="true" />
      </button>
    </div>

    <!-- Sin búsqueda -->
    <template v-if="!consulta">
      <section v-if="alertas?.length" aria-labelledby="mis-alertas" class="tarjeta p-4">
        <h2 id="mis-alertas" class="flex items-center gap-2 font-bold"><BellRing class="size-4 text-marca-600" aria-hidden="true" />Te vamos a avisar</h2>
        <ul class="mt-1 divide-y divide-stone-100">
          <li v-for="a in alertas" :key="a.id" class="flex items-center justify-between gap-2 py-2">
            <span class="min-w-0">
              <span class="block font-medium">{{ a.oficio }} en {{ a.municipio }}</span>
              <span class="text-xs text-stone-500">Hasta el {{ fecha(a.venceEn) }}</span>
            </span>
            <button type="button" class="min-h-11 shrink-0 px-2 text-sm font-semibold text-stone-500" @click="cancelarAlerta(a.id)">Cancelar</button>
          </li>
        </ul>
      </section>

      <section aria-labelledby="populares">
        <h2 id="populares" class="text-sm font-semibold text-stone-700">Los más buscados</h2>
        <div class="mt-2 flex flex-wrap gap-2">
          <button v-for="o in populares" :key="o.id" type="button" class="min-h-11 rounded-full bg-white px-4 text-sm font-medium ring-1 ring-stone-200 active:bg-stone-50" @click="elegirOficio(o)">
            {{ o.nombre }}
          </button>
        </div>
      </section>

      <section aria-labelledby="todos-oficios">
        <h2 id="todos-oficios" class="text-sm font-semibold text-stone-700">Todos los oficios</h2>
        <details v-for="c in categorias ?? []" :key="c.categoria" class="tarjeta mt-2 overflow-hidden">
          <summary class="flex min-h-12 cursor-pointer items-center px-4 font-semibold">{{ c.categoria }}</summary>
          <div class="flex flex-wrap gap-2 px-4 pb-4">
            <button v-for="o in c.oficios" :key="o.id" type="button" class="min-h-11 rounded-full bg-stone-100 px-4 text-sm active:bg-stone-200" @click="elegirOficio(o)">{{ o.nombre }}</button>
          </div>
        </details>
      </section>
    </template>

    <UiErrorReintentar v-else-if="error" :mensaje="error" @reintentar="cargar" />
    <div v-else-if="!r || buscando" class="flex flex-col gap-2" aria-busy="true"><UiSkeleton alto="5rem" /><UiSkeleton alto="5rem" /></div>

    <!-- RN-66: busca un vendedor o un negocio -->
    <section v-else-if="!r.oficio && r.esNegocio" class="tarjeta flex flex-col items-start gap-3 p-4">
      <p class="flex items-start gap-2"><Store class="mt-0.5 size-5 shrink-0 text-marca-600" aria-hidden="true" /><span>Parece que buscas un negocio o un vendedor. Esos están en <strong>Negocios</strong>, con sus productos.</span></p>
      <UiButton tamano="md" variante="secundario" @click="router.push('/c/negocios')">Ir a Negocios</UiButton>
    </section>

    <!-- CU-75 2a: no es un oficio -->
    <section v-else-if="!r.oficio" class="flex flex-col gap-3" aria-live="polite">
      <template v-if="r.parecidos.length">
        <p class="text-stone-700">No encontramos «{{ q('q') }}». ¿Quisiste decir…?</p>
        <div class="flex flex-wrap gap-2">
          <button v-for="o in r.parecidos" :key="o.id" type="button" class="min-h-11 rounded-full bg-marca-50 px-4 text-sm font-semibold text-marca-700 ring-1 ring-marca-200" @click="elegirOficio(o)">{{ o.nombre }}</button>
        </div>
      </template>
      <div v-else class="flex flex-col items-center px-4 py-8 text-center">
        <SearchX class="size-10 text-stone-400" aria-hidden="true" />
        <p class="mt-2 font-semibold">No reconocemos ese oficio</p>
        <p class="text-sm text-stone-500">Prueba con otra palabra o búscalo en la lista.</p>
        <UiButton tamano="md" variante="secundario" class="mt-3" @click="limpiar">Ver la lista de oficios</UiButton>
      </div>
    </section>

    <!-- Resultados -->
    <template v-else>
      <div class="flex gap-2 overflow-x-auto" role="group" aria-label="Filtros">
        <button
          v-for="f in FILTROS"
          :key="f.k"
          type="button"
          class="flex min-h-11 shrink-0 items-center gap-1 rounded-full px-4 text-sm font-semibold ring-1"
          :class="f.activo() ? 'bg-marca-500 text-white ring-marca-500' : 'bg-white text-stone-700 ring-stone-200'"
          :aria-pressed="f.activo()"
          @click="cambiarQuery({ [f.k]: f.valor(f.activo()) })"
        >
          <Check v-if="f.activo()" class="size-4" aria-hidden="true" />{{ f.texto }}
        </button>
      </div>

      <p class="text-sm text-stone-600" aria-live="polite">
        <strong class="text-tinta">{{ r.oficio.nombre }}</strong> para {{ r.municipio.nombre }} · {{ total === 1 ? '1 trabajador' : `${total} trabajadores` }}
      </p>

      <ul v-if="r.propios.length" class="flex flex-col gap-2" :aria-label="`De ${r.municipio.nombre}`">
        <li v-for="t in r.propios" :key="t.usuarioId"><TarjetaTrabajador :t="t" :to="`/c/trabajos/trabajador/${t.usuarioId}`" /></li>
      </ul>
      <template v-if="r.cercanos.length">
        <h2 class="mt-2 font-bold">Cercanos</h2>
        <p class="-mt-2 text-sm text-stone-500">Viven en otro municipio y van a {{ r.municipio.nombre }}.</p>
        <ul class="flex flex-col gap-2" aria-label="Cercanos">
          <li v-for="t in r.cercanos" :key="t.usuarioId"><TarjetaTrabajador :t="t" :to="`/c/trabajos/trabajador/${t.usuarioId}`" /></li>
        </ul>
      </template>

      <!-- CU-75 2b: nadie (o nadie con esos filtros) -->
      <section v-if="!total" class="tarjeta flex flex-col gap-3 p-4">
        <template v-if="hayFiltros && r.ocultosPorFiltros">
          <p class="font-semibold">Nadie cumple esos filtros</p>
          <p class="-mt-2 text-sm text-stone-500">{{ r.ocultosPorFiltros === 1 ? 'Hay 1 trabajador' : `Hay ${r.ocultosPorFiltros} trabajadores` }} si los quitas.</p>
          <UiButton tamano="md" variante="secundario" @click="cambiarQuery({ hoy: undefined, verif: undefined, cerca: undefined })">Quitar los filtros</UiButton>
        </template>
        <template v-else>
          <p class="font-semibold">Todavía no hay {{ r.oficio.nombre.toLowerCase() }} en {{ r.municipio.nombre }}</p>
          <UiButton v-if="!consulta?.ampliado" tamano="md" variante="secundario" @click="cambiarQuery({ amplio: '1' })">
            <MapPinned class="size-5" aria-hidden="true" />Buscar en municipios cercanos{{ r.enVecinos ? ` (${r.enVecinos})` : '' }}
          </UiButton>
          <UiButton tamano="md" variante="secundario" @click="router.push({ name: 'c-publicar', query: { oficio: r.oficio.id } })"><Megaphone class="size-5" aria-hidden="true" />Publicar lo que necesito</UiButton>
          <div v-if="r.alerta" class="flex items-start gap-2 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-900" role="status">
            <BellRing class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span class="flex-1">Te avisamos cuando haya alguien (hasta el {{ fecha(r.alerta.venceEn) }}).</span>
            <button type="button" class="min-h-11 -my-3 font-semibold" @click="cancelarAlerta(r.alerta.id)">Cancelar</button>
          </div>
          <UiButton v-else tamano="md" @click="hojaAvisame = true"><BellRing class="size-5" aria-hidden="true" />Avísame cuando haya</UiButton>
        </template>
      </section>
      <HojaAvisame v-if="r.oficio" v-model="hojaAvisame" :oficio="r.oficio" :municipio="r.municipio.nombre" @creada="alertaCreada" />
    </template>
  </div>
</template>
