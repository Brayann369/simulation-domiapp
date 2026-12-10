<script setup lang="ts">
// Servicios del prestador: historial por día con el total cobrado (informativo: DomiApp no maneja
// ese dinero). Tocar uno abre su detalle (estado final sin datos del cliente, RN-23).
// V7: arriba, los servicios programados que ya aceptó y aún no salen (CU-40, CU-71).
import { computed } from 'vue'
import dayjs from 'dayjs'
import { CalendarClock, ChevronRight, ClipboardList, History } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import { useAhora } from '@/composables/useAhora'
import { useDatos } from '@/composables/useDatos'
import { dinero, hora } from '@/domain/formato'
import type { VistaServicio } from '@/api'
import { claseDeVista, emojiDe, NOMBRE_ESTADO, nombreDe, textoEntregas, textoValor, TONO_ESTADO, valorDe } from './textos'
import { horasMinutos } from './tiempo'

const ahora = useAhora(60_000)
const { datos, cargando, error, reintentar } = useDatos(() => api.servicios.historial())

/** V7: programados por hora de salida. Si el servidor aún no lo implementa, la sección no aparece. */
const { datos: datosProgramados } = useDatos(async () => {
  try {
    return await api.servicios.programados()
  } catch {
    return [] as VistaServicio[]
  }
})
const programados = computed(() =>
  [...(datosProgramados.value ?? [])].sort(
    (a, b) => (a.servicio.programadoPara ?? a.servicio.creadoEn) - (b.servicio.programadoPara ?? b.servicio.creadoEn),
  ),
)
const idsProgramados = computed(() => new Set(programados.value.map((v) => v.servicio.id)))

/** Total de las compras de un mandado de compras (factura o suma de lo comprado). */
function comprasDe(v: VistaServicio): number | null {
  const s = v.servicio
  if (s.tipo !== 'mandado' || s.subtipo !== 'compras') return null
  return (
    s.comprobante?.total ??
    v.compras?.total ??
    (s.listaCompras ?? []).reduce((t, i) => t + (i.comprado && !i.noHabia ? (i.precio ?? 0) : 0), 0)
  )
}

const dias = computed(() => {
  const grupos = new Map<string, NonNullable<typeof datos.value>>()
  for (const v of datos.value ?? []) {
    if (idsProgramados.value.has(v.servicio.id)) continue
    const clave = dayjs(v.servicio.creadoEn).format('YYYY-MM-DD')
    const lista = grupos.get(clave) ?? []
    lista.push(v)
    grupos.set(clave, lista)
  }
  const hoy = dayjs(ahora.value).format('YYYY-MM-DD')
  const ayer = dayjs(ahora.value).subtract(1, 'day').format('YYYY-MM-DD')
  return [...grupos.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([clave, lista]) => ({
      clave,
      titulo: clave === hoy ? 'Hoy' : clave === ayer ? 'Ayer' : dayjs(clave).format('dddd D [de] MMMM'),
      lista: [...lista].sort((a, b) => b.servicio.creadoEn - a.servicio.creadoEn),
      cobrado: lista
        .filter((v) => v.servicio.estado === 'finalizado')
        .reduce((t, v) => t + (valorDe(v.servicio) ?? 0), 0),
      finalizados: lista.filter((v) => v.servicio.estado === 'finalizado').length,
    }))
})
</script>

<template>
  <UiTopBar titulo="Servicios">
    <template #derecha>
      <RouterLink
        :to="{ name: 'p-historial' }"
        class="flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-marca-700 active:bg-marca-50"
      >
        <History class="size-5" aria-hidden="true" />Historial
      </RouterLink>
    </template>
  </UiTopBar>

  <div v-if="cargando && !datos" class="flex flex-col gap-3 p-4" aria-busy="true">
    <UiSkeleton alto="1.5rem" />
    <UiSkeleton alto="5rem" />
    <UiSkeleton alto="5rem" />
  </div>

  <div v-else-if="error && !datos" class="flex flex-col items-center gap-3 p-6 text-center" role="alert">
    <p class="text-peligro">{{ error }}</p>
    <UiButton tamano="md" variante="secundario" @click="reintentar">Reintentar</UiButton>
  </div>

  <UiEmptyState
    v-else-if="dias.length === 0 && programados.length === 0"
    :icono="ClipboardList"
    titulo="Sin servicios todavía"
    texto="Cuando estés en turno, aquí verás los servicios que aceptes."
  />

  <main v-else class="flex flex-col gap-5 p-4">
    <section v-if="programados.length" aria-labelledby="titulo-programados">
      <h2 id="titulo-programados" class="mb-2 flex items-center gap-2 px-1 font-bold">
        <CalendarClock class="size-5 text-sky-700" aria-hidden="true" />Programados
      </h2>
      <ul class="flex flex-col gap-2">
        <li v-for="v in programados" :key="v.servicio.id">
          <RouterLink
            :to="{ name: 'p-servicio', params: { id: v.servicio.id } }"
            class="tarjeta flex min-h-16 items-center gap-3 p-3 ring-1 ring-sky-200 active:scale-[0.99]"
          >
            <span class="flex w-20 shrink-0 flex-col items-center justify-center rounded-xl bg-sky-50 px-1 py-2 text-center text-sky-900">
              <span class="text-sm font-extrabold tabular-nums">{{ v.servicio.programadoPara != null ? hora(v.servicio.programadoPara) : '—' }}</span>
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center gap-1.5">
                <span aria-hidden="true">{{ v.pedido?.negocio.emoji ?? emojiDe(claseDeVista(v)) }}</span>
                <span class="truncate font-semibold">{{ v.pedido?.negocio.nombre ?? v.servicio.origen.texto }}</span>
              </span>
              <span class="block truncate text-sm text-stone-500">
                {{ v.entregas?.length ? textoEntregas(v.entregas.length) : v.servicio.destino.texto }}
              </span>
              <span v-if="v.servicio.programadoPara != null" class="block text-xs font-semibold text-sky-800">
                {{ v.servicio.programadoPara > ahora ? `Sales en ${horasMinutos(v.servicio.programadoPara - ahora)}` : 'Ya es hora de salir' }}
              </span>
            </span>
            <ChevronRight class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>
    </section>

    <section v-for="d in dias" :key="d.clave" :aria-label="d.titulo">
      <div class="mb-2 flex items-end justify-between gap-2 px-1">
        <h2 class="font-bold first-letter:uppercase">{{ d.titulo }}</h2>
        <p v-if="d.finalizados > 0" class="text-right text-sm text-stone-500">
          Cobrado <b class="text-tinta">{{ dinero(d.cobrado) }}</b>
        </p>
      </div>
      <ul class="flex flex-col gap-2">
        <li v-for="v in d.lista" :key="v.servicio.id">
          <RouterLink
            :to="{ name: 'p-servicio', params: { id: v.servicio.id } }"
            class="tarjeta flex min-h-16 items-center gap-3 p-3 active:scale-[0.99]"
          >
            <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-xl" aria-hidden="true">
              {{ emojiDe(claseDeVista(v)) }}
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center justify-between gap-2">
                <span class="truncate font-semibold">{{ nombreDe(claseDeVista(v)) }}</span>
                <span class="shrink-0 font-bold tabular-nums">{{ textoValor(v.servicio) }}</span>
              </span>
              <span class="block truncate text-sm text-stone-500">{{ v.servicio.origen.texto }} → {{ v.servicio.destino.texto }}</span>
              <span v-if="comprasDe(v) != null" class="block text-sm text-stone-600">
                Compras <b class="tabular-nums">{{ dinero(comprasDe(v)!) }}</b>
              </span>
              <span class="mt-1 flex items-center gap-2">
                <span class="text-xs text-stone-500">{{ hora(v.servicio.creadoEn) }}</span>
                <UiBadge :tono="TONO_ESTADO[v.servicio.estado]">{{ NOMBRE_ESTADO[v.servicio.estado] }}</UiBadge>
              </span>
            </span>
            <ChevronRight class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>
    </section>
    <p class="px-1 text-xs text-stone-500">El cobrado es informativo: el cliente te paga directamente a ti.</p>
  </main>
</template>
