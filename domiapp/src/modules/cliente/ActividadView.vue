<script setup lang="ts">
// Actividad del cliente: chats con negocios y pedidos (V7) encima del historial de servicios, el
// activo arriba. Si chats o pedidos fallan (p. ej. "Próximamente"), esas secciones no se muestran.
// V8: filtros por tipo y estado (los chats y pedidos solo se ven sin filtros) y aviso de casos abiertos.
import { computed, ref } from 'vue'
import { AlertTriangle, ChevronRight, Headset, ReceiptText, SearchX } from 'lucide-vue-next'
import { api, type VistaPedido, type VistaServicio } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import { useDatos } from '@/composables/useDatos'
import { dinero, fechaHora } from '@/domain/formato'
import { nombreDelPago, textoValor } from '@/domain/rules/pago'
import { ESTADO_TEXTO, ESTADO_TONO, nombreDeVista, terminado } from './servicio'
import type { EstadoServicio, TipoServicio } from '@/domain/types'
import { CHIP, chipClase } from '@/modules/compartido/moderacion'
import { ESTADO_PEDIDO_TEXTO, ESTADO_PEDIDO_TONO, pedidoTerminado, plural, previaMensaje } from './negocios/textos'

const { datos, cargando, error, reintentar } = useDatos(() => api.servicios.historial())
const { datos: chats } = useDatos(() => api.chatNegocio.chats())
const { datos: pedidos } = useDatos(() => api.pedidos.mios())

const MAX_PEDIDOS = 3
const todosPedidos = ref(false)
const listaPedidos = computed(() => {
  const todos = pedidos.value ?? []
  const orden = [...todos.filter((v) => !pedidoTerminado(v.pedido.estado)), ...todos.filter((v) => pedidoTerminado(v.pedido.estado))]
  return todosPedidos.value ? orden : orden.slice(0, MAX_PEDIDOS)
})
const productos = (v: VistaPedido) => v.pedido.items.filter((i) => !i.faltante).reduce((t, i) => t + i.cantidad, 0)
const hayNegocios = computed(() => !!chats.value?.length || !!pedidos.value?.length)

// ---------- V8: filtros ----------
type FiltroTipo = 'todos' | TipoServicio
type FiltroEstado = 'todos' | 'en_curso' | 'finalizado' | 'cancelado' | 'archivado'
const TIPOS: { id: FiltroTipo; texto: string }[] = [
  { id: 'todos', texto: 'Todos' },
  { id: 'personas', texto: '🏍️ Traslados' },
  { id: 'mandado', texto: '📦 Mandados' },
  { id: 'pedido', texto: '🛍️ Pedidos' },
  { id: 'acarreo', texto: '🚚 Acarreos' },
]
const ESTADOS: { id: FiltroEstado; texto: string }[] = [
  { id: 'todos', texto: 'Todos' },
  { id: 'en_curso', texto: 'En curso' },
  { id: 'finalizado', texto: 'Finalizados' },
  { id: 'cancelado', texto: 'Cancelados' },
  { id: 'archivado', texto: 'Archivados' },
]
const filtroTipo = ref<FiltroTipo>('todos')
const filtroEstado = ref<FiltroEstado>('todos')
const conFiltros = computed(() => filtroTipo.value !== 'todos' || filtroEstado.value !== 'todos')
function quitarFiltros() {
  filtroTipo.value = 'todos'
  filtroEstado.value = 'todos'
}
const cumpleEstado = (e: EstadoServicio) =>
  filtroEstado.value === 'todos' || (filtroEstado.value === 'en_curso' ? !terminado(e) : e === filtroEstado.value)

const todosServicios = computed(() => {
  const todos = datos.value ?? []
  return [...todos.filter((v) => !terminado(v.servicio.estado)), ...todos.filter((v) => terminado(v.servicio.estado))]
})
const lista = computed(() =>
  todosServicios.value.filter(
    (v) => (filtroTipo.value === 'todos' || v.servicio.tipo === filtroTipo.value) && cumpleEstado(v.servicio.estado),
  ),
)

/** CU-61: casos abiertos en atención al cliente. */
const { datos: casos } = useDatos(async () => {
  try {
    return await api.moderacion.casos()
  } catch {
    return []
  }
})
const casosAbiertos = computed(() => (casos.value ?? []).filter((c) => c.estado === 'abierto').length)

function valor(tarifa: number | null, propuesto?: number) {
  const x = tarifa ?? propuesto
  return x == null ? 'Por acordar' : dinero(x)
}

/** Línea corta de qué fue: la lista de compras, el pago o la carga. */
function resumen(v: VistaServicio): string {
  const s = v.servicio
  if (s.pago) return `${nombreDelPago(s.pago)} · ${textoValor(s.pago)}`
  if (s.carga) return s.carga.descripcion
  if (s.listaCompras?.length) return `${s.listaCompras.length} ${s.listaCompras.length === 1 ? 'producto' : 'productos'}`
  if (s.paraNino && s.recibe) return `Recibe ${s.recibe.nombre}`
  return ''
}
</script>

<template>
  <UiTopBar titulo="Actividad" />
  <main class="flex min-w-0 flex-col gap-3 p-4">
    <!-- CU-61 -->
    <RouterLink
      v-if="casosAbiertos"
      :to="{ name: 'casos' }"
      class="flex min-h-16 items-center gap-3 rounded-2xl bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200"
    >
      <Headset class="size-6 shrink-0" aria-hidden="true" />
      <span class="min-w-0 flex-1 text-sm">
        <b class="block">{{ casosAbiertos === 1 ? 'Tienes un caso' : `Tienes ${casosAbiertos} casos` }} en atención al cliente</b>
        Toca para ver cómo va.
      </span>
      <ChevronRight class="size-5 shrink-0" aria-hidden="true" />
    </RouterLink>

    <!-- V8: filtros -->
    <div v-if="todosServicios.length" class="flex flex-col gap-2">
      <div class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Filtrar por tipo">
        <button
          v-for="t in TIPOS"
          :key="t.id"
          type="button"
          :class="[CHIP, chipClase(filtroTipo === t.id)]"
          :aria-pressed="filtroTipo === t.id"
          @click="filtroTipo = t.id"
        >
          {{ t.texto }}
        </button>
      </div>
      <div class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Filtrar por estado">
        <button
          v-for="e in ESTADOS"
          :key="e.id"
          type="button"
          :class="[CHIP, chipClase(filtroEstado === e.id)]"
          :aria-pressed="filtroEstado === e.id"
          @click="filtroEstado = e.id"
        >
          {{ e.texto }}
        </button>
      </div>
    </div>

    <!-- Chats con negocios (CU-30) -->
    <template v-if="chats?.length && !conFiltros">
      <h2 class="text-lg font-extrabold">Chats con negocios</h2>
      <div class="tarjeta divide-y divide-stone-100 overflow-hidden">
        <RouterLink
          v-for="c in chats"
          :key="c.negocio.id"
          :to="`/c/negocios/${c.negocio.id}/chat`"
          class="flex min-h-16 items-center gap-3 px-3 py-2 active:bg-stone-50"
        >
          <span class="flex size-11 shrink-0 items-center justify-center rounded-xl text-2xl" :style="{ backgroundColor: c.negocio.color }" aria-hidden="true">{{ c.negocio.emoji }}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate" :class="c.sinLeer ? 'font-bold' : 'font-semibold'">{{ c.negocio.nombre }}</span>
            <span class="block truncate text-sm" :class="c.sinLeer ? 'font-medium text-tinta' : 'text-stone-500'">{{ previaMensaje(c.ultimo) }}</span>
          </span>
          <span
            v-if="c.sinLeer"
            class="flex min-w-6 shrink-0 items-center justify-center rounded-full bg-marca-500 px-1.5 py-0.5 text-xs font-bold text-white"
            :aria-label="plural(c.sinLeer, 'mensaje sin leer', 'mensajes sin leer')"
          >
            {{ c.sinLeer }}
          </span>
          <ChevronRight class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
        </RouterLink>
      </div>
    </template>

    <!-- Pedidos a negocios (CU-36) -->
    <template v-if="pedidos?.length && !conFiltros">
      <h2 class="mt-1 text-lg font-extrabold">Pedidos</h2>
      <RouterLink
        v-for="v in listaPedidos"
        :key="v.pedido.id"
        :to="`/c/pedidos/${v.pedido.id}`"
        class="tarjeta flex items-center gap-3 p-4 active:scale-[0.99]"
        :class="!pedidoTerminado(v.pedido.estado) && 'ring-2 ring-marca-300'"
      >
        <span class="text-3xl" aria-hidden="true">{{ v.negocio.emoji }}</span>
        <div class="min-w-0 flex-1">
          <p class="truncate font-bold">{{ v.negocio.nombre }}</p>
          <UiBadge :tono="ESTADO_PEDIDO_TONO[v.pedido.estado]">{{ ESTADO_PEDIDO_TEXTO[v.pedido.estado] }}</UiBadge>
          <p class="mt-1 text-xs text-stone-500">{{ fechaHora(v.pedido.creadoEn) }}</p>
          <p class="text-sm text-stone-600">
            {{ v.pedido.textoLibre && !v.pedido.items.length ? 'Pedido escrito' : plural(productos(v), 'producto', 'productos') }} · <span class="font-semibold">{{ dinero(v.pedido.total) }}</span>
          </p>
        </div>
        <ChevronRight class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
      </RouterLink>
      <UiButton v-if="pedidos.length > MAX_PEDIDOS" variante="fantasma" tamano="md" @click="todosPedidos = !todosPedidos">
        {{ todosPedidos ? 'Ver menos' : `Ver los ${pedidos.length} pedidos` }}
      </UiButton>
    </template>

    <h2 v-if="hayNegocios && !conFiltros && (cargando || lista.length)" class="mt-1 text-lg font-extrabold">Servicios</h2>

    <template v-if="cargando">
      <UiSkeleton v-for="i in 3" :key="i" alto="7rem" />
    </template>

    <UiEmptyState v-else-if="error && !datos" :icono="AlertTriangle" titulo="No pudimos cargar tu actividad" :texto="error">
      <UiButton @click="reintentar">Reintentar</UiButton>
    </UiEmptyState>

    <UiEmptyState v-else-if="!lista.length && conFiltros" :icono="SearchX" titulo="Nada con esos filtros" texto="Prueba con otro tipo o estado.">
      <UiButton variante="secundario" @click="quitarFiltros">Quitar filtros</UiButton>
    </UiEmptyState>

    <p v-else-if="!lista.length && hayNegocios" class="text-sm text-stone-500">Aún no has pedido traslados, mandados ni acarreos.</p>

    <UiEmptyState
      v-else-if="!lista.length"
      :icono="ReceiptText"
      titulo="Aún no tienes servicios"
      texto="Aquí verás tus traslados, paquetes, mandados y acarreos."
    >
      <RouterLink to="/c/inicio" class="inline-flex min-h-11 items-center rounded-2xl bg-marca-500 px-5 font-semibold text-white">
        Pedir un servicio
      </RouterLink>
    </UiEmptyState>

    <template v-else>
      <RouterLink
        v-for="v in lista"
        :key="v.servicio.id"
        :to="`/c/servicio/${v.servicio.id}`"
        class="tarjeta flex items-center gap-3 p-4 active:scale-[0.99]"
        :class="!terminado(v.servicio.estado) && 'ring-2 ring-marca-300'"
      >
        <span class="text-3xl" aria-hidden="true">{{ nombreDeVista(v).emoji }}</span>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2">
            <p class="min-w-0 truncate font-bold">{{ nombreDeVista(v).texto }}</p>
            <UiBadge :tono="ESTADO_TONO[v.servicio.estado]">{{ ESTADO_TEXTO[v.servicio.estado] }}</UiBadge>
          </div>
          <p class="text-xs text-stone-500">{{ fechaHora(v.servicio.creadoEn) }}</p>
          <p class="mt-1 truncate text-sm text-stone-600">{{ v.servicio.origen.texto }} → {{ v.servicio.destino.texto }}</p>
          <p v-if="resumen(v)" class="truncate text-sm text-stone-500">{{ resumen(v) }}</p>
          <p class="mt-0.5 text-sm font-semibold">{{ valor(v.servicio.tarifa, v.servicio.precioPropuesto) }}</p>
        </div>
        <ChevronRight class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
      </RouterLink>
    </template>
  </main>
</template>
