<script setup lang="ts">
// CU-72 paso 2 y CU-73: elegir hasta 3 oficios con sus años de experiencia. Se busca por lo que la
// gente dice ("maestro", "pañete", "cotero"; RN-49), se elige de la lista por categoría o se escribe
// en "Otro", que queda en revisión (CU-72 3a).
import { computed, ref } from 'vue'
import { Minus, Plus, Search, ShieldCheck, X } from 'lucide-vue-next'
import type { CategoriaOficios } from '@/api'
import type { Oficio } from '@/domain/types'
import UiBadge from '@/design/UiBadge.vue'
import { CONFIG } from '@/domain/config'
import { esBusquedaDeNegocio, normalizar, oficiosParecidos, reconocerOficio, terminosDe } from '@/domain/rules/oficios'
import { anios, type OficioEnFormulario } from './formulario'

const props = defineProps<{ categorias: CategoriaOficios[]; error?: string | null }>()
const elegidos = defineModel<OficioEnFormulario[]>({ required: true })

const MAXIMO = CONFIG.trabajos.maximoOficios
const catalogo = computed(() => props.categorias.flatMap((c) => c.oficios))
const lleno = computed(() => elegidos.value.length >= MAXIMO)
const texto = ref('')

const estaElegido = (id: string) => elegidos.value.some((e) => e.oficioId === id)

const busqueda = computed(() => {
  const q = normalizar(texto.value)
  if (q.length < 2) return null
  const reconocido = reconocerOficio(texto.value, catalogo.value)
  const contienen = catalogo.value.filter((o) => o !== reconocido && terminosDe(o).some((t) => t.includes(q)))
  const coincidencias = [...(reconocido ? [reconocido] : []), ...contienen].slice(0, 6)
  return {
    coincidencias,
    parecidos: coincidencias.length ? [] : oficiosParecidos(texto.value, catalogo.value),
    negocio: esBusquedaDeNegocio(texto.value),
  }
})

function agregar(o: Oficio) {
  if (lleno.value || estaElegido(o.id)) return
  elegidos.value = [...elegidos.value, { oficioId: o.id, nombre: o.nombre, exigeVerificado: o.exigeVerificado, anios: 1 }]
  texto.value = ''
}

function alternar(o: Oficio) {
  if (estaElegido(o.id)) elegidos.value = elegidos.value.filter((e) => e.oficioId !== o.id)
  else agregar(o)
}

function agregarOtro() {
  const t = texto.value.trim().replace(/\s+/g, ' ')
  if (!t || lleno.value) return
  const nombre = t.charAt(0).toUpperCase() + t.slice(1)
  elegidos.value = [...elegidos.value, { propuesto: nombre, nombre, exigeVerificado: false, anios: 1 }]
  texto.value = ''
}

function quitar(i: number) {
  elegidos.value = elegidos.value.filter((_, j) => j !== i)
}

function cambiarAnios(i: number, delta: number) {
  elegidos.value = elegidos.value.map((e, j) => (j === i ? { ...e, anios: Math.min(60, Math.max(0, e.anios + delta)) } : e))
}

const esOtro = (e: OficioEnFormulario) => !e.oficioId
</script>

<template>
  <div class="flex flex-col gap-5">
    <section aria-labelledby="tus-oficios">
      <h2 id="tus-oficios" class="text-sm font-semibold text-stone-700">Tus oficios ({{ elegidos.length }} de {{ MAXIMO }})</h2>
      <p v-if="!elegidos.length" class="mt-2 rounded-2xl bg-stone-100 p-4 text-sm text-stone-500">Todavía no eliges ninguno. Búscalo abajo o elígelo de la lista.</p>
      <ul v-else class="mt-2 flex flex-col gap-2">
        <li v-for="(e, i) in elegidos" :key="e.oficioId ?? e.propuestoId ?? e.propuesto" class="tarjeta p-3">
          <div class="flex items-start gap-2">
            <div class="min-w-0 flex-1">
              <p class="font-semibold">{{ e.nombre }}</p>
              <div class="mt-1 flex flex-wrap gap-1.5">
                <UiBadge v-if="e.exigeVerificado" tono="alerta"><ShieldCheck class="size-3.5" aria-hidden="true" />Pide verificar tu identidad</UiBadge>
                <UiBadge v-if="esOtro(e)" tono="info">Lo revisa DomiApp</UiBadge>
              </div>
            </div>
            <button type="button" class="-m-1 grid size-11 shrink-0 place-items-center rounded-full text-stone-500 active:bg-stone-100" :aria-label="`Quitar ${e.nombre}`" @click="quitar(i)">
              <X class="size-5" aria-hidden="true" />
            </button>
          </div>
          <div class="mt-2 flex items-center justify-between gap-2">
            <span class="text-sm text-stone-600">Experiencia</span>
            <div class="flex items-center gap-1" role="group" :aria-label="`Años de experiencia en ${e.nombre}`">
              <button type="button" class="grid size-11 place-items-center rounded-full bg-stone-100 disabled:opacity-40" :disabled="e.anios <= 0" aria-label="Menos años" @click="cambiarAnios(i, -1)">
                <Minus class="size-4" aria-hidden="true" />
              </button>
              <output class="w-28 text-center text-sm font-semibold" aria-live="polite">{{ anios(e.anios) }}</output>
              <button type="button" class="grid size-11 place-items-center rounded-full bg-stone-100 disabled:opacity-40" :disabled="e.anios >= 60" aria-label="Más años" @click="cambiarAnios(i, 1)">
                <Plus class="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </li>
      </ul>
      <p v-if="error" class="mt-2 text-sm text-peligro" role="alert">{{ error }}</p>
    </section>

    <section v-if="!lleno">
      <label for="buscar-oficio-input" class="text-sm font-semibold text-stone-700">Busca tu oficio</label>
      <div class="mt-1.5 flex items-center gap-2 rounded-2xl bg-white px-3 ring-1 ring-stone-200 focus-within:ring-2 focus-within:ring-marca-400">
        <Search class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
        <input
          id="buscar-oficio-input"
          v-model="texto"
          type="search"
          autocomplete="off"
          placeholder="Ej. maestro, pañete, cotero"
          class="min-h-12 min-w-0 flex-1 bg-transparent text-base outline-none focus-visible:shadow-none"
          @keydown.enter.prevent="busqueda?.coincidencias[0] ? agregar(busqueda.coincidencias[0]) : undefined"
        />
      </div>
      <div v-if="busqueda" class="mt-2 flex flex-col gap-1.5" aria-live="polite">
        <button
          v-for="o in busqueda.coincidencias"
          :key="o.id"
          type="button"
          class="flex min-h-12 items-center justify-between gap-2 rounded-2xl bg-marca-50 px-4 text-left ring-1 ring-marca-200 disabled:opacity-50"
          :disabled="estaElegido(o.id)"
          @click="agregar(o)"
        >
          <span>
            <span class="font-semibold">{{ o.nombre }}</span>
            <span class="block text-xs text-stone-500">{{ o.categoria }}</span>
          </span>
          <span class="text-sm font-semibold text-marca-700">{{ estaElegido(o.id) ? 'Elegido' : 'Agregar' }}</span>
        </button>
        <template v-if="busqueda.parecidos.length">
          <p class="text-sm text-stone-600">¿Quisiste decir…?</p>
          <button
            v-for="o in busqueda.parecidos"
            :key="o.id"
            type="button"
            class="flex min-h-12 items-center justify-between gap-2 rounded-2xl bg-stone-100 px-4 text-left disabled:opacity-50"
            :disabled="estaElegido(o.id)"
            @click="agregar(o)"
          >
            <span class="font-semibold">{{ o.nombre }}</span>
            <span class="text-sm font-semibold text-marca-700">Agregar</span>
          </button>
        </template>
        <p v-if="busqueda.negocio" class="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">Si vendes productos, eso va en Negocios, no en oficios.</p>
        <button
          v-if="!busqueda.coincidencias.length"
          type="button"
          class="min-h-12 rounded-2xl px-4 text-left text-sm font-semibold text-marca-700 ring-1 ring-stone-200 ring-dashed"
          @click="agregarOtro"
        >
          No está en la lista: agregar «{{ texto.trim() }}» como otro oficio
        </button>
      </div>
    </section>
    <p v-else class="rounded-2xl bg-stone-100 p-3 text-sm text-stone-600">Ya tienes {{ MAXIMO }} oficios, el máximo. Quita uno para cambiarlo.</p>

    <section aria-labelledby="lista-oficios">
      <h2 id="lista-oficios" class="text-sm font-semibold text-stone-700">O elígelo de la lista</h2>
      <details v-for="c in categorias" :key="c.categoria" class="tarjeta mt-2 overflow-hidden">
        <summary class="flex min-h-12 cursor-pointer items-center px-4 font-semibold">{{ c.categoria }}</summary>
        <div class="flex flex-wrap gap-2 px-4 pb-4">
          <button
            v-for="o in c.oficios"
            :key="o.id"
            type="button"
            class="min-h-11 rounded-full px-4 text-sm ring-1 disabled:opacity-40"
            :class="estaElegido(o.id) ? 'bg-marca-500 font-semibold text-white ring-marca-500' : 'bg-white text-stone-700 ring-stone-200'"
            :aria-pressed="estaElegido(o.id)"
            :disabled="lleno && !estaElegido(o.id)"
            @click="alternar(o)"
          >
            {{ o.nombre }}
          </button>
        </div>
      </details>
    </section>
  </div>
</template>
