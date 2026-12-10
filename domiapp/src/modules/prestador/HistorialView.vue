<script setup lang="ts">
// V8: historial del prestador (servicios terminados) agrupado por día, con lo cobrado por día y el
// total del periodo. Informativo: el cliente le paga directo al prestador. Sin datos del cliente (RN-23).
import { computed, ref } from 'vue'
import dayjs from 'dayjs'
import { AlertTriangle, ChevronRight, History } from 'lucide-vue-next'
import { api, type VistaServicio } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import { useAhora } from '@/composables/useAhora'
import { useDatos } from '@/composables/useDatos'
import { dinero, hora } from '@/domain/formato'
import { CHIP, chipClase } from '@/modules/compartido/moderacion'
import { claseDeVista, emojiDe, esFinal, NOMBRE_ESTADO, nombreDe, textoValor, TONO_ESTADO, valorDe } from './textos'

const ahora = useAhora(60_000)
const { datos, cargando, error, reintentar } = useDatos(() => api.servicios.historial())

type Periodo = '7' | '30' | 'todo'
const PERIODOS: { id: Periodo; texto: string }[] = [
  { id: '7', texto: 'Últimos 7 días' },
  { id: '30', texto: 'Últimos 30 días' },
  { id: 'todo', texto: 'Todo' },
]
const periodo = ref<Periodo>('30')

/** Instante en que se cerró el servicio (para agruparlo por día). */
const cierre = (v: VistaServicio) => v.servicio.finalizadoEn ?? v.servicio.eventos.at(-1)?.en ?? v.servicio.creadoEn

const terminados = computed(() => {
  const desde = periodo.value === 'todo' ? -Infinity : dayjs(ahora.value).startOf('day').subtract(Number(periodo.value) - 1, 'day').valueOf()
  return (datos.value ?? []).filter((v) => esFinal(v.servicio.estado) && cierre(v) >= desde)
})

const cobradoDe = (lista: VistaServicio[]) =>
  lista.filter((v) => v.servicio.estado === 'finalizado').reduce((t, v) => t + (valorDe(v.servicio) ?? 0), 0)

const dias = computed(() => {
  const grupos = new Map<string, VistaServicio[]>()
  for (const v of terminados.value) {
    const clave = dayjs(cierre(v)).format('YYYY-MM-DD')
    grupos.set(clave, [...(grupos.get(clave) ?? []), v])
  }
  const hoy = dayjs(ahora.value).format('YYYY-MM-DD')
  const ayer = dayjs(ahora.value).subtract(1, 'day').format('YYYY-MM-DD')
  return [...grupos.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([clave, lista]) => ({
      clave,
      titulo: clave === hoy ? 'Hoy' : clave === ayer ? 'Ayer' : dayjs(clave).format('dddd D [de] MMMM'),
      lista: [...lista].sort((a, b) => cierre(b) - cierre(a)),
      cobrado: cobradoDe(lista),
      finalizados: lista.filter((v) => v.servicio.estado === 'finalizado').length,
    }))
})
const total = computed(() => cobradoDe(terminados.value))
const totalFinalizados = computed(() => terminados.value.filter((v) => v.servicio.estado === 'finalizado').length)
</script>

<template>
  <UiTopBar titulo="Historial" :atras="true" />
  <main class="flex min-w-0 flex-col gap-4 p-4 pb-10">
    <div class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Periodo">
      <button
        v-for="p in PERIODOS"
        :key="p.id"
        type="button"
        :class="[CHIP, chipClase(periodo === p.id)]"
        :aria-pressed="periodo === p.id"
        @click="periodo = p.id"
      >
        {{ p.texto }}
      </button>
    </div>

    <template v-if="cargando && !datos">
      <UiSkeleton alto="5rem" />
      <UiSkeleton alto="5rem" />
      <UiSkeleton alto="5rem" />
    </template>

    <UiEmptyState v-else-if="error && !datos" :icono="AlertTriangle" titulo="No pudimos cargar tu historial" :texto="error">
      <UiButton @click="reintentar">Reintentar</UiButton>
    </UiEmptyState>

    <template v-else>
      <section class="tarjeta flex items-center justify-between gap-3 p-4" aria-label="Total del periodo">
        <div class="min-w-0">
          <p class="text-sm text-stone-500">Cobrado en el periodo</p>
          <p class="text-2xl font-extrabold tabular-nums">{{ dinero(total) }}</p>
        </div>
        <p class="text-right text-sm text-stone-500">
          <b class="block text-lg text-tinta">{{ totalFinalizados }}</b>{{ totalFinalizados === 1 ? 'finalizado' : 'finalizados' }}
        </p>
      </section>

      <UiEmptyState v-if="!dias.length" :icono="History" titulo="Sin servicios terminados" texto="Cuando finalices servicios, aquí verás lo que cobraste cada día." />

      <section v-for="d in dias" :key="d.clave" :aria-label="d.titulo">
        <div class="mb-2 flex items-end justify-between gap-2 px-1">
          <h2 class="font-bold first-letter:uppercase">{{ d.titulo }}</h2>
          <p class="text-right text-sm text-stone-500">
            {{ d.finalizados }} · <b class="text-tinta tabular-nums">{{ dinero(d.cobrado) }}</b>
          </p>
        </div>
        <ul class="flex flex-col gap-2">
          <li v-for="v in d.lista" :key="v.servicio.id">
            <RouterLink :to="{ name: 'p-servicio', params: { id: v.servicio.id } }" class="tarjeta flex min-h-16 items-center gap-3 p-3 active:scale-[0.99]">
              <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-xl" aria-hidden="true">
                {{ emojiDe(claseDeVista(v)) }}
              </span>
              <span class="min-w-0 flex-1">
                <span class="flex items-center justify-between gap-2">
                  <span class="truncate font-semibold">{{ nombreDe(claseDeVista(v)) }}</span>
                  <span class="shrink-0 font-bold tabular-nums" :class="v.servicio.estado !== 'finalizado' && 'text-stone-400 line-through'">
                    {{ textoValor(v.servicio) }}
                  </span>
                </span>
                <span class="block truncate text-sm text-stone-500">{{ v.servicio.origen.texto }} → {{ v.servicio.destino.texto }}</span>
                <span class="mt-1 flex items-center gap-2">
                  <span class="text-xs text-stone-500">{{ hora(cierre(v)) }}</span>
                  <UiBadge :tono="TONO_ESTADO[v.servicio.estado]">{{ NOMBRE_ESTADO[v.servicio.estado] }}</UiBadge>
                </span>
              </span>
              <ChevronRight class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
            </RouterLink>
          </li>
        </ul>
      </section>
      <p class="px-1 text-xs text-stone-500">Lo cobrado es informativo: el cliente te paga directamente a ti. Solo suma los servicios finalizados.</p>
    </template>
  </main>
</template>
