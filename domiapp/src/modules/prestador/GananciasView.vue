<script setup lang="ts">
// Ganancias y rodamiento (CU-50, CU-51, RN-03, RN-17, RN-32).
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CircleCheck, Gift, Hourglass, Info, TriangleAlert, Wallet } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import { useDatos } from '@/composables/useDatos'
import { CONFIG } from '@/domain/config'
import { dinero } from '@/domain/formato'
import type { EstadoRodamiento, Rodamiento } from '@/domain/types'
import { diaCorto } from './tiempo'

const router = useRouter()
const { datos: r, cargando, error, reintentar } = useDatos(() => api.rodamiento.resumen())

const ESTADO: Record<EstadoRodamiento, { texto: string; tono: 'alerta' | 'info' | 'exito' | 'peligro' | 'neutro' }> = {
  pendiente: { texto: 'Pendiente', tono: 'alerta' },
  en_revision: { texto: 'En revisión', tono: 'info' },
  pagado: { texto: 'Pagado', tono: 'exito' },
  rechazado: { texto: 'Rechazado', tono: 'peligro' },
  sin_cobro: { texto: 'Sin cobro', tono: 'neutro' },
}

const rechazado = computed(() => r.value?.porPagar.find((x) => x.estado === 'rechazado'))
const principal = computed<'rechazado' | 'por_pagar' | 'revision' | 'al_dia'>(() => {
  if (!r.value) return 'al_dia'
  if (rechazado.value && r.value.totalPorPagar > 0) return 'rechazado'
  if (r.value.totalPorPagar > 0) return 'por_pagar'
  if (r.value.enRevision) return 'revision'
  return 'al_dia'
})

const detalle = ref<Rodamiento | null>(null)
const hojaDetalle = computed({
  get: () => detalle.value !== null,
  set: (v) => {
    if (!v) detalle.value = null
  },
})

const pagar = () => router.push({ name: 'p-pagar-rodamiento' })

/** Líneas del desglose de un día. */
function lineas(d: Rodamiento) {
  const servicios = d.servicios * CONFIG.comision.porServicio
  const rutas = d.rutasCompartidas * CONFIG.comision.porRutaCompartida
  const l: { texto: string; valor: number }[] = [
    { texto: `Servicios: ${d.servicios} × ${dinero(CONFIG.comision.porServicio)}`, valor: servicios },
    { texto: `Rutas compartidas: ${d.rutasCompartidas} × ${dinero(CONFIG.comision.porRutaCompartida)}`, valor: rutas },
  ]
  if (d.periodoGratis && servicios + rutas > 0) l.push({ texto: 'Periodo gratis', valor: -(servicios + rutas) })
  if (d.cancelacionesCliente > 0)
    l.push({ texto: `Viajes perdidos: ${d.cancelacionesCliente} × ${dinero(CONFIG.compensacionCancelacion)}`, valor: -d.compensacion })
  if (d.premio) l.push({ texto: `Reportes en La Plaza: ${d.premiosReporte ?? 0} × ${dinero(CONFIG.plaza.premioReportePesos)}`, valor: -d.premio })
  if (d.aFavorAplicado > 0) l.push({ texto: 'Saldo a favor aplicado', valor: -d.aFavorAplicado })
  return l
}
const conSigno = (v: number) => (v < 0 ? `− ${dinero(-v)}` : dinero(v))
</script>

<template>
  <UiTopBar titulo="Ganancias" />
  <main class="flex flex-col gap-4 px-4 py-4">
    <!-- Cargando / error -->
    <template v-if="!r">
      <div v-if="cargando" class="flex flex-col gap-3" aria-busy="true">
        <UiSkeleton alto="8rem" />
        <UiSkeleton alto="6rem" />
        <UiSkeleton alto="12rem" />
      </div>
      <UiEmptyState v-else-if="error" :icono="Wallet" titulo="No pudimos cargar tus ganancias" :texto="error">
        <UiButton tamano="md" variante="secundario" @click="reintentar">Reintentar</UiButton>
      </UiEmptyState>
    </template>

    <template v-else>
      <p v-if="r.periodoGratis.activo" class="flex items-start gap-2 rounded-2xl bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
        <Gift class="size-5 shrink-0" aria-hidden="true" />
        Periodo gratis: te quedan {{ r.periodoGratis.diasRestantes }} {{ r.periodoGratis.diasRestantes === 1 ? 'día' : 'días' }} sin comisión
      </p>

      <!-- Tarjeta principal -->
      <section class="tarjeta p-5">
        <template v-if="principal === 'rechazado'">
          <p class="flex items-center gap-2 font-bold text-peligro"><TriangleAlert class="size-5" aria-hidden="true" />Comprobante rechazado</p>
          <p v-if="rechazado?.motivoRechazo" class="mt-2 rounded-2xl bg-rose-50 p-3 text-sm text-rose-900"><b>Motivo:</b> {{ rechazado.motivoRechazo }}</p>
          <p class="mt-3 text-sm text-stone-500">Rodamiento por pagar</p>
          <p class="text-3xl font-extrabold">{{ dinero(r.totalPorPagar) }}</p>
          <UiButton class="mt-4" bloque @click="pagar">Volver a pagar</UiButton>
        </template>
        <template v-else-if="principal === 'por_pagar'">
          <p class="text-sm text-stone-500">Rodamiento por pagar</p>
          <p class="text-3xl font-extrabold">{{ dinero(r.totalPorPagar) }}</p>
          <p class="mt-1 text-sm text-stone-500">Mientras no lo pagues no puedes trabajar.</p>
          <UiButton class="mt-4" bloque @click="pagar">Pagar rodamiento</UiButton>
        </template>
        <div v-else-if="principal === 'revision'" class="flex items-center gap-3">
          <div class="flex size-12 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-600"><Hourglass class="size-6" /></div>
          <div>
            <p class="text-lg font-bold">Comprobante en revisión</p>
            <p class="text-sm text-stone-500">Te avisamos cuando DomiApp lo confirme.</p>
          </div>
        </div>
        <div v-else class="flex items-center gap-3">
          <div class="flex size-12 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-exito"><CircleCheck class="size-7" /></div>
          <div>
            <p class="text-lg font-bold">Estás al día</p>
            <p class="text-sm text-stone-500">No debes rodamiento.</p>
          </div>
        </div>
        <p v-if="r.aFavor > 0" class="mt-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">
          Tienes <b>{{ dinero(r.aFavor) }}</b> a favor para el próximo rodamiento.
        </p>
      </section>

      <!-- Hoy llevas -->
      <section class="tarjeta p-5">
        <h2 class="font-bold">Hoy llevas</h2>
        <dl class="mt-3 grid grid-cols-3 gap-2 text-center">
          <div class="rounded-2xl bg-stone-50 p-2">
            <dt class="text-xs text-stone-500">Servicios</dt>
            <dd class="text-xl font-extrabold">{{ r.hoy.servicios }}</dd>
          </div>
          <div class="rounded-2xl bg-stone-50 p-2">
            <dt class="text-xs text-stone-500">Rutas comp.</dt>
            <dd class="text-xl font-extrabold">{{ r.hoy.rutasCompartidas }}</dd>
          </div>
          <div class="rounded-2xl bg-stone-50 p-2">
            <dt class="text-xs text-stone-500">Cancelados</dt>
            <dd class="text-xl font-extrabold">{{ r.hoy.cancelacionesCliente }}</dd>
          </div>
        </dl>
        <div class="mt-3 flex items-center justify-between border-t border-stone-100 pt-3">
          <span class="text-sm text-stone-500">Se cobrará mañana</span>
          <b>{{ dinero(r.hoy.estimado) }}</b>
        </div>
      </section>

      <!-- Historial -->
      <section>
        <h2 class="mb-2 px-1 font-bold">Historial de rodamiento</h2>
        <p v-if="r.historial.length === 0" class="tarjeta p-5 text-center text-sm text-stone-500">Aún no tienes rodamientos.</p>
        <ul v-else class="tarjeta divide-y divide-stone-100 overflow-hidden">
          <li v-for="d in r.historial" :key="d.id">
            <button class="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left active:bg-stone-50" @click="detalle = d">
              <div class="min-w-0 flex-1">
                <p class="font-medium first-letter:uppercase">{{ diaCorto(d.dia) }}</p>
                <p class="text-sm text-stone-500">{{ d.servicios }} {{ d.servicios === 1 ? 'servicio' : 'servicios' }}</p>
              </div>
              <div class="flex flex-col items-end gap-1">
                <b>{{ dinero(d.aPagar) }}</b>
                <UiBadge :tono="ESTADO[d.estado].tono">{{ ESTADO[d.estado].texto }}</UiBadge>
              </div>
            </button>
          </li>
        </ul>
      </section>

      <!-- Lo cobrado a clientes (informativo) -->
      <section class="tarjeta p-5">
        <h2 class="font-bold">Lo que cobraste a clientes</h2>
        <dl class="mt-3 flex flex-col gap-2">
          <div class="flex justify-between"><dt class="text-stone-500">Hoy</dt><dd class="font-semibold">{{ dinero(r.cobrado.hoy) }}</dd></div>
          <div class="flex justify-between"><dt class="text-stone-500">Últimos 7 días</dt><dd class="font-semibold">{{ dinero(r.cobrado.semana) }}</dd></div>
          <div class="flex justify-between"><dt class="text-stone-500">Servicios (7 días)</dt><dd class="font-semibold">{{ r.cobrado.serviciosSemana }}</dd></div>
        </dl>
        <p class="mt-3 flex items-start gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-800">
          <Info class="size-5 shrink-0" aria-hidden="true" />
          DomiApp no recibe este dinero; te pagan directo a ti.
        </p>
        <RouterLink
          :to="{ name: 'p-historial' }"
          class="mt-3 flex min-h-11 items-center justify-center rounded-2xl bg-marca-50 font-semibold text-marca-700 ring-1 ring-marca-200"
        >
          Ver lo cobrado por día
        </RouterLink>
      </section>
    </template>
  </main>

  <UiBottomSheet v-model="hojaDetalle" :titulo="detalle ? `Rodamiento del ${diaCorto(detalle.dia)}` : ''">
    <template v-if="detalle">
      <UiBadge :tono="ESTADO[detalle.estado].tono">{{ ESTADO[detalle.estado].texto }}</UiBadge>
      <dl class="mt-3 flex flex-col gap-2">
        <div v-for="l in lineas(detalle)" :key="l.texto" class="flex justify-between gap-3">
          <dt class="text-stone-600">{{ l.texto }}</dt>
          <dd class="shrink-0 font-medium" :class="l.valor < 0 && 'text-exito'">{{ conSigno(l.valor) }}</dd>
        </div>
        <div class="flex justify-between gap-3 border-t border-stone-200 pt-2 text-lg">
          <dt class="font-bold">Total</dt>
          <dd class="font-extrabold">{{ dinero(detalle.aPagar) }}</dd>
        </div>
        <p v-if="detalle.aFavor > 0" class="text-sm text-emerald-700">Quedaron {{ dinero(detalle.aFavor) }} a tu favor para el día siguiente.</p>
      </dl>
      <p v-if="detalle.periodoGratis" class="mt-3 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">
        Este día estaba en el periodo gratis: no se cobró comisión.
      </p>
      <p v-if="detalle.estado === 'rechazado' && detalle.motivoRechazo" class="mt-3 rounded-2xl bg-rose-50 p-3 text-sm text-rose-900">
        <b>Motivo del rechazo:</b> {{ detalle.motivoRechazo }}
      </p>
    </template>
  </UiBottomSheet>
</template>
