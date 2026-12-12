<script setup lang="ts">
// CU-82 y CU-84: los trabajos acordados de quien tiene la sesión, como contratante o como
// trabajador. Arriba lo que espera algo (aceptar, terminar, calificar); abajo el historial.
import { computed, ref } from 'vue'
import { ChevronRight, Handshake } from 'lucide-vue-next'
import { api, type VistaAcuerdo } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiAvatar from '@/design/UiAvatar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useDatos } from '@/composables/useDatos'
import TarjetaAcuerdo from './TarjetaAcuerdo.vue'

const { datos, cargando, error, cargar, reintentar } = useDatos(() => api.trabajos.misTrabajos())

type Filtro = 'todos' | 'trabajador' | 'contratante'
const filtro = ref<Filtro>('todos')
const tieneLosDos = computed(() => {
  const l = datos.value ?? []
  return l.some((a) => a.soyTrabajador) && l.some((a) => !a.soyTrabajador)
})
const lista = computed(() => (datos.value ?? []).filter((a) => filtro.value === 'todos' || (filtro.value === 'trabajador') === a.soyTrabajador))

/** Espera algo de alguien (el mismo orden que usa el servidor). */
const pendiente = (a: VistaAcuerdo) => a.estado === 'propuesto' || a.estado === 'confirmado' || a.puedoCalificar || (a.estado === 'terminado' && !a.meCalificaron)
const pendientes = computed(() => lista.value.filter(pendiente))
const historial = computed(() => lista.value.filter((a) => !pendiente(a)))

const FILTROS: { id: Filtro; texto: string }[] = [
  { id: 'todos', texto: 'Todos' },
  { id: 'trabajador', texto: 'Me contrataron' },
  { id: 'contratante', texto: 'Contraté' },
]
</script>

<template>
  <UiTopBar atras titulo="Mis trabajos" />

  <main class="flex flex-col gap-4 px-4 pt-2 pb-seguro">
    <template v-if="cargando">
      <UiSkeleton alto="9rem" />
      <UiSkeleton alto="9rem" />
    </template>

    <UiErrorReintentar v-else-if="error && !datos" :mensaje="error" @reintentar="reintentar" />

    <UiEmptyState v-else-if="!datos?.length" :icono="Handshake" titulo="Todavía no tienes trabajos acordados" texto="Cuando alguien toque «Contraté a» en un chat de Trabajos, aparece aquí." />

    <template v-else>
      <div v-if="tieneLosDos" class="flex gap-2" role="group" aria-label="Filtrar">
        <button
          v-for="f in FILTROS"
          :key="f.id"
          type="button"
          :aria-pressed="filtro === f.id"
          class="min-h-11 rounded-full px-4 text-sm font-semibold ring-1"
          :class="filtro === f.id ? 'bg-tinta text-white ring-tinta' : 'bg-white text-stone-700 ring-stone-200'"
          @click="filtro = f.id"
        >
          {{ f.texto }}
        </button>
      </div>

      <section v-for="grupo in [{ id: 'pendientes', titulo: 'Pendientes', items: pendientes }, { id: 'historial', titulo: 'Historial', items: historial }]" :key="grupo.id" :aria-labelledby="`g-${grupo.id}`">
        <template v-if="grupo.items.length">
          <h2 :id="`g-${grupo.id}`" class="mb-2 font-bold">{{ grupo.titulo }} ({{ grupo.items.length }})</h2>
          <ul class="flex flex-col gap-4">
            <li v-for="a in grupo.items" :key="a.id">
              <div class="mb-2 flex items-center gap-2">
                <UiAvatar :nombre="a.otro.nombre" :foto="a.otro.foto" :tamano="32" />
                <p class="min-w-0 flex-1 truncate text-sm">
                  <span class="text-stone-500">{{ a.soyTrabajador ? 'Te contrató' : 'Contrataste a' }}</span>{{ ' ' }}<span class="font-semibold">{{ a.otro.nombre }}</span>
                </p>
              </div>
              <TarjetaAcuerdo :a="a" @cambio="cargar">
                <RouterLink :to="{ name: 'trabajos-chat', params: { id: a.chatId } }" class="-mb-2 mt-2 flex min-h-11 items-center gap-1 text-sm font-semibold text-marca-700">
                  Ver el chat<ChevronRight class="size-4" aria-hidden="true" />
                </RouterLink>
              </TarjetaAcuerdo>
            </li>
          </ul>
        </template>
      </section>
    </template>
  </main>
</template>
