<script setup lang="ts">
// CU-20, CU-23, CU-19, CU-27, CU-66, CU-67, CU-53: seguir el servicio desde que se pide hasta calificar.
// V6: textos por tipo, emergencia (CU-64), elegir otro responsable (CU-47 3a), compras, pago, acarreo y niño.
// V7: pedido a negocio (CU-40): A = el negocio, resumen del pedido, solo el código de entrega, lo que
// se le paga al domiciliario y enlace al pedido; ruta compartida (CU-71): el código de su parada y
// "tu entrega es la N de M"; estado 'programado' con la hora de salida. El pedido lo gestiona el
// negocio: con domiciliario asignado no hay emergencia ni cancelación desde aquí.
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  AlertTriangle,
  Archive,
  ChevronLeft,
  CircleCheck,
  CircleX,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
  Store,
  Truck,
} from 'lucide-vue-next'
import { api, mensajeDe, type VistaServicio } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiMap, { type Marcador } from '@/design/UiMap.vue'
import UiAnillo from '@/design/UiAnillo.vue'
import UiButton from '@/design/UiButton.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import { useDatos } from '@/composables/useDatos'
import { useAhora } from '@/composables/useAhora'
import { useToasts } from '@/stores/toasts'
import { sonar, vibrar } from '@/platform/notifier'
import type { Punto } from '@/domain/types'
import { dinero, hora } from '@/domain/formato'
import { CONFIG } from '@/domain/config'
import { NOMBRE_FORMA_PAGO_PEDIDO } from '@/domain/rules/pedidos'
import { avisoOtroVehiculo } from '@/domain/rules/acarreo'
import { avisoOtraMoto, lugarIncierto, NOMBRE_MOTO, tarifaBaseDelServicio, textoViajero } from '@/domain/rules/llevarme'
import CalificarSheet from '@/modules/compartido/CalificarSheet.vue'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import BotonEmergencia from '@/modules/compartido/BotonEmergencia.vue'
import TarjetaPrestador from './TarjetaPrestador.vue'
import CodigosServicio from './CodigosServicio.vue'
import DetalleEncargo from './DetalleEncargo.vue'
import ElegirResponsable from './ElegirResponsable.vue'
import ModeracionServicio from './ModeracionServicio.vue'
import {
  horaEvento,
  minutosParaLlegar,
  mmss,
  nombreDeVista,
  nombresResponsables,
  posicionPrestador,
  terminado,
  tipoPedidoDe,
  ultimoEvento,
} from './servicio'

const route = useRoute()
const router = useRouter()
const toasts = useToasts()
const id = String(route.params.id)
const ahora = useAhora()
const { datos: v, cargando, error, cargar, reintentar } = useDatos(() => api.servicios.obtener(id))

const s = computed(() => v.value?.servicio)
const estado = computed(() => s.value?.estado)
const final = computed(() => (estado.value ? terminado(estado.value) : false))
const conPrestador = computed(
  () => estado.value === 'acordando_precio' || estado.value === 'en_camino_recoger' || estado.value === 'en_camino_entregar',
)

// ---------- V7: pedido a negocio y ruta compartida ----------
const esPedido = computed(() => s.value?.tipo === 'pedido')
const pedido = computed(() => v.value?.pedido)
const esRuta = computed(() => !!s.value?.esRutaCompartida)
/** Índice de la entrega del cliente en la ruta. */
const miIdx = computed(() => v.value?.entregaActual ?? 0)
const miEntrega = computed(() => (esRuta.value ? v.value?.entregas?.[miIdx.value] : undefined))
const miEntregada = computed(() => miEntrega.value?.entregadaEn != null)
const totalRuta = computed(() => Math.max(v.value?.entregas?.length ?? 0, miIdx.value + 1))
/** Destino del cliente (en ruta, el de su parada). */
const miDestino = computed(() => miEntrega.value?.destino ?? s.value?.destino)
/** "Le pagas $X al domiciliario" / "Ya pagaste por transferencia". */
const textoPagoPedido = computed(() => {
  const p = pedido.value
  if (!p) return null
  return p.cobrarAlEntregar > 0 ? `Le pagas ${dinero(p.cobrarAlEntregar)} al domiciliario` : 'Ya pagaste por transferencia'
})
const pedidoId = computed(() => pedido.value?.id ?? s.value?.pedidoId)
/** La ruta 'c-pedido' la registra otra parte de la app: solo se enlaza si existe. */
const puedeVerPedido = computed(() => !!pedidoId.value && router.hasRoute('c-pedido'))
function verPedido() {
  if (!pedidoId.value || !router.hasRoute('c-pedido')) return
  void router.push({ name: 'c-pedido', params: { id: pedidoId.value } })
}
/** Servicio programado: cuánto falta para que salga. */
const salidaRestante = computed(() =>
  estado.value === 'programado' && s.value?.programadoPara != null ? s.value.programadoPara - ahora.value : null,
)
function textoFalta(ms: number): string {
  if (ms >= 3_600_000) {
    const min = Math.ceil(ms / 60_000)
    return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`
  }
  return mmss(ms)
}

function aplicar(nueva: VistaServicio) {
  v.value = nueva
}

// ---------- tipo (V6) ----------
const tp = computed(() => (s.value ? tipoPedidoDe(s.value) : 'paquete'))
const nino = computed(() => tp.value === 'llevarme' && !!s.value?.paraNino)
const quien = computed(() => (tp.value === 'acarreo' ? 'conductor' : 'domiciliario'))
/** Nombre de los puntos A y B en el mapa y en los textos. */
const puntos = computed(() => {
  if (esPedido.value) return { a: pedido.value?.negocio.nombre ?? 'Negocio', b: 'Entrega' }
  switch (tp.value) {
    case 'llevarme':
      return { a: 'Recogida', b: 'Llegada' }
    case 'compras':
      return { a: 'Compra', b: 'Entrega' }
    case 'pago':
      return { a: 'Dinero', b: 'Pago' }
    case 'acarreo':
      return { a: 'Carga', b: 'Descarga' }
    default:
      return { a: 'Recogida', b: 'Entrega' }
  }
})

// ---------- mapa ----------
const centroMapa = ref<Punto | null>(null)
watch(
  s,
  (x) => {
    if (x && !centroMapa.value) centroMapa.value = x.origen.punto
  },
  { immediate: true },
)
const posPrestador = computed(() => (v.value && conPrestador.value ? posicionPrestador(v.value, ahora.value) : undefined))
const marcadores = computed<Marcador[]>(() => {
  if (!s.value) return []
  // "Llevarme": no se marca un punto aproximado ni un destino que aún no se sabe.
  const m: Marcador[] = []
  if (!lugarIncierto(s.value, true)) m.push({ id: 'a', punto: s.value.origen.punto, tipo: 'origen', titulo: puntos.value.a })
  if (!lugarIncierto(s.value, false)) m.push({ id: 'b', punto: (miDestino.value ?? s.value.destino).punto, tipo: 'destino', titulo: puntos.value.b })
  if (posPrestador.value)
    m.push({ id: 'p', punto: posPrestador.value, tipo: v.value?.prestador?.rol === 'conductor_carga' ? 'carga' : 'prestador', titulo: `Tu ${quien.value}` })
  return m
})
const ruta = computed<Punto[]>(() => {
  if (!s.value) return []
  const p = posPrestador.value
  const destino = (miDestino.value ?? s.value.destino).punto
  if (lugarIncierto(s.value, true) || lugarIncierto(s.value, false))
    return p && estado.value === 'en_camino_recoger' && !lugarIncierto(s.value, true) ? [p, s.value.origen.punto] : []
  // Ruta compartida: el domiciliario puede ir primero a otras paradas; solo se marca el recorrido hacia la del cliente.
  if (esRuta.value && miEntregada.value) return []
  if (p && estado.value === 'en_camino_recoger') return [p, s.value.origen.punto, destino]
  if (p && estado.value === 'en_camino_entregar')
    return [p, tp.value === 'pago' && s.value.comprobante ? s.value.origen.punto : destino]
  return [s.value.origen.punto, destino]
})

// ---------- llegada (CU-23) ----------
/** "Llegué" del punto actual: en la entrega solo cuenta si fue después de validar la recogida. */
const llegoAlPunto = computed(() => {
  const x = s.value
  if (!x?.llegadaEn) return false
  if (x.estado === 'en_camino_recoger') return true
  // CU-71: en ruta cuenta la llegada a la parada del cliente.
  if (esRuta.value && x.estado === 'en_camino_entregar') return miEntrega.value?.llegadaEn != null
  // CU-45: en pago, tras el recibo vuelve a la casa del cliente; cuenta la llegada posterior al recibo.
  const desde = tp.value === 'pago' && x.comprobante ? Math.max(x.comprobante.en, x.recogidaValidadaEn ?? 0) : (x.recogidaValidadaEn ?? 0)
  if (x.estado === 'en_camino_entregar') return x.llegadaEn > desde
  return false
})
let llegadaVista: number | undefined | null = null
/** Llegada que le importa al cliente: en ruta, mientras entrega, solo la de su parada. */
const llegadaRelevante = computed(() =>
  esRuta.value && s.value?.estado === 'en_camino_entregar' ? miEntrega.value?.llegadaEn : s.value?.llegadaEn,
)
watch(
  llegadaRelevante,
  (n) => {
    if (!s.value) return
    if (llegadaVista === null) {
      llegadaVista = n
      return
    }
    if (n && n !== llegadaVista && !final.value) {
      sonar(988, 220)
      setTimeout(() => sonar(1319, 260), 240)
      vibrar([200, 100, 200])
      const entrega = s.value.estado === 'en_camino_entregar'
      toasts.exito(
        esPedido.value
          ? entrega
            ? 'Tu domiciliario llegó con tu pedido'
            : 'Tu domiciliario llegó al negocio'
          : tp.value === 'llevarme' && !nino.value
          ? entrega
            ? 'Llegaste a tu destino'
            : 'Tu domiciliario llegó por ti'
          : `Tu ${quien.value} llegó${entrega ? ` al punto de ${puntos.value.b.toLowerCase()}` : ''}`,
      )
    }
    llegadaVista = n
  },
  { immediate: true },
)

/** Sin un punto exacto no hay minutos que mostrar. */
const incierto = computed(() => !!s.value && lugarIncierto(s.value, s.value.estado !== 'en_camino_entregar' || !!s.value.devolucion))
const minutos = computed(() => (v.value && !incierto.value ? minutosParaLlegar(v.value, ahora.value) : null))
/** Textos del banner por tipo: [yendo al origen, en el origen, yendo al destino, en el destino]. */
const TEXTOS_BANNER = computed<[string, string, string, string]>(() => {
  const x = s.value
  if (esPedido.value) return ['Va al negocio por tu pedido', 'Está en el negocio', 'Lleva tu pedido', 'Llegó con tu pedido']
  switch (tp.value) {
    case 'llevarme':
      if (nino.value) {
        if (x?.devolucion) return ['Va por el niño', 'Llegó por el niño', 'Te trae de vuelta al niño', 'Llegó con el niño']
        return ['Va por el niño', 'Llegó por el niño', 'El niño va en camino', 'Llegó al destino']
      }
      return ['Va por ti', 'Llegó por ti', 'Vas en camino', 'Llegaste a tu destino']
    case 'compras':
      return ['Va a comprar', 'Está comprando', 'Lleva tus compras', 'Llegó con tus compras']
    case 'pago':
      return x?.comprobante
        ? ['Va por el dinero', 'Llegó por el dinero', 'Te trae el recibo', 'Llegó con tu recibo']
        : ['Va por el dinero', 'Llegó por el dinero', 'Va a pagar', 'Está pagando']
    case 'acarreo':
      return ['Va a cargar', 'Llegó a cargar', 'Lleva tu carga', 'Llegó a descargar']
    default:
      return ['Va a recoger tu paquete', 'Llegó al punto de recogida', 'Lleva tu paquete', 'Llegó al punto de entrega']
  }
})
const banner = computed(() => {
  const e = estado.value
  const min = minutos.value && minutos.value > 0 ? ` · ${minutos.value} min` : ''
  const t = TEXTOS_BANNER.value
  if (e === 'acordando_precio') return { titulo: 'Acordando el precio', icono: MessageCircle }
  if (e === 'en_camino_recoger') return { titulo: llegoAlPunto.value ? t[1] : `${t[0]}${min}`, icono: MapPin }
  if (e === 'en_camino_entregar') {
    if (esRuta.value) {
      if (miEntregada.value) return { titulo: 'Pedido entregado', icono: CircleCheck }
      return { titulo: llegoAlPunto.value ? t[3] : `${t[2]} · entrega ${miIdx.value + 1} de ${totalRuta.value}`, icono: MapPin }
    }
    return { titulo: llegoAlPunto.value ? t[3] : `${t[2]}${min}`, icono: MapPin }
  }
  return null
})

// ---------- búsqueda (CU-20, CU-66) ----------
const busqueda = computed(() => s.value?.busqueda)
const restanteRonda = computed(() => (busqueda.value ? Math.max(0, busqueda.value.venceEn - ahora.value) : 0))
const progresoRonda = computed(() => {
  const b = busqueda.value
  if (!b) return 0
  const total = b.venceEn - b.iniciadaEn
  return total > 0 ? restanteRonda.value / total : 0
})
const preguntaAbierta = computed(
  () => estado.value === 'buscando' && !!busqueda.value?.preguntaHasta && busqueda.value.preguntaHasta > ahora.value,
)
const restantePregunta = computed(() => (busqueda.value?.preguntaHasta ? busqueda.value.preguntaHasta - ahora.value : 0))
const respondiendoRonda = ref<'si' | 'no' | null>(null)

async function otraRonda(seguir: boolean) {
  respondiendoRonda.value = seguir ? 'si' : 'no'
  try {
    aplicar(await api.servicios.otraRonda(id, seguir))
    if (seguir) toasts.mostrar(`Seguimos buscando ${quien.value}`)
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    respondiendoRonda.value = null
  }
}

/** CU-67: el prestador canceló y volvimos a buscar. */
const prestadorCancelo = computed(() => {
  if (!s.value || estado.value !== 'buscando') return false
  const c = ultimoEvento(s.value, 'cancelado_por_prestador')
  return c !== undefined && c >= (ultimoEvento(s.value, 'asignado') ?? 0)
})
/** RN-33: no hubo acuerdo de precio y volvimos a buscar. */
const sinAcuerdo = computed(() => {
  if (!s.value || estado.value !== 'buscando') return false
  const r = ultimoEvento(s.value, 'precio_rechazado')
  return r !== undefined && r >= (ultimoEvento(s.value, 'asignado') ?? 0)
})

// ---------- elegir otro responsable (CU-47 3a) ----------
const esperandoEleccion = computed(() => !!v.value?.puedeV6?.elegirOtroResponsable || !!s.value?.esperandoEleccion)
const nombreElegido = computed(() => {
  const r = s.value?.responsableElegidoId
  return r ? (nombresResponsables.get(r) ?? null) : null
})
/** Responsables que ya no tomaron este servicio. */
const descartados = computed(() => {
  const x = s.value
  if (!x) return []
  const ids = new Set(x.busqueda?.descartados ?? [])
  if (x.responsableElegidoId) ids.add(x.responsableElegidoId)
  return [...ids]
})
const hojaResponsable = ref(false)
const otroResponsable = ref<string | null>(null)
const eligiendo = ref(false)
watch(
  esperandoEleccion,
  (e) => {
    hojaResponsable.value = e
    if (e) otroResponsable.value = null
  },
  { immediate: true },
)
async function elegirOtro() {
  if (!otroResponsable.value) return
  eligiendo.value = true
  try {
    aplicar(await api.servicios.elegirResponsable(id, otroResponsable.value))
    hojaResponsable.value = false
    toasts.mostrar(`Le ofrecimos el servicio a ${nombresResponsables.get(otroResponsable.value) ?? 'tu domiciliario'}`)
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    eligiendo.value = false
  }
}
function cancelarDesdeEleccion() {
  hojaResponsable.value = false
  hojaCancelar.value = true
}

// ---------- precio (CU-19) ----------
const respondiendoPrecio = ref<'si' | 'no' | null>(null)
async function responderPrecio(acepta: boolean) {
  respondiendoPrecio.value = acepta ? 'si' : 'no'
  try {
    aplicar(await api.servicios.responderPrecio(id, acepta))
    toasts.mostrar(acepta ? 'Aceptaste el precio' : estado.value === 'buscando' ? `Buscamos otro ${quien.value}` : 'Sigue la tarifa base')
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    respondiendoPrecio.value = null
  }
}

// ---------- cancelar (CU-27) ----------
const hojaCancelar = ref(false)
const cancelando = ref(false)
const mensajeCancelacion = ref<string | null>(null)
const hojaMensaje = computed({
  get: () => mensajeCancelacion.value !== null,
  set: (abierta) => {
    if (!abierta) cerrarMensaje()
  },
})

async function cancelar() {
  cancelando.value = true
  try {
    const r = await api.servicios.cancelar(id)
    hojaCancelar.value = false
    if (r.mensaje) mensajeCancelacion.value = r.mensaje
    else {
      toasts.mostrar('Cancelaste el servicio')
      await router.replace('/c/inicio')
    }
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    cancelando.value = false
  }
}
function cerrarMensaje() {
  mensajeCancelacion.value = null
  void router.replace('/c/inicio')
}

// ---------- calificar (CU-53) ----------
const hojaCalificar = ref(false)
let calificacionOfrecida = false
watch(
  () => [estado.value, v.value?.puede.calificar] as const,
  ([e, puede]) => {
    if (e === 'finalizado' && puede && !calificacionOfrecida) {
      calificacionOfrecida = true
      hojaCalificar.value = true
    }
  },
  { immediate: true },
)

// ---------- resumen final ----------
const valorFinal = computed(() => {
  const x = s.value
  if (!x) return 'Por acordar'
  const valor = x.tarifa ?? x.precioPropuesto
  return valor == null ? 'Por acordar' : dinero(valor)
})
const horaRecogida = computed(() =>
  s.value ? (s.value.recogidaValidadaEn ?? horaEvento(s.value, 'recogida_validada') ?? s.value.comprobante?.en) : undefined,
)
const horaEntrega = computed(() =>
  s.value ? (s.value.entregaValidadaEn ?? horaEvento(s.value, 'entrega_validada') ?? s.value.finalizadoEn) : undefined,
)
const motivoCancelado = computed(() => {
  const x = s.value
  if (!x) return ''
  if (x.canceladoPor === 'cliente') return 'Lo cancelaste tú.'
  if (x.canceladoPor === 'prestador') return `El ${quien.value} no pudo completarlo.`
  if (x.eventos.some((e) => e.tipo === 'cancelado_sin_respuesta' || e.tipo === 'otra_ronda'))
    return `No encontramos ${quien.value} disponible a tiempo.`
  return 'El servicio no se completó.'
})
const FORMA_PAGO = computed(() => ({ efectivo: 'Efectivo', transferencia: `Transferencia al ${quien.value}`, directo: 'Efectivo o transferencia' }))
/** "Llevarme": le tocó una moto distinta de la que prefería. */
const avisoMoto = computed(() => (s.value?.moto && v.value?.prestador ? avisoOtraMoto(s.value.moto, v.value.prestador.vehiculo) : null))
/** Acarreo del Diseño 2: no había el vehículo que pidió. */
const avisoVehiculo = computed(() => (s.value?.carga?.vehiculo && v.value?.prestador ? avisoOtroVehiculo(s.value.carga.vehiculo, v.value.prestador.vehiculo.tipo) : null))
const formaPagoTexto = computed(() => {
  const f = pedido.value?.formaPago
  if (f) return NOMBRE_FORMA_PAGO_PEDIDO[f].titulo
  return s.value ? FORMA_PAGO.value[s.value.formaPago] : ''
})
const tituloFinal = computed(() => {
  if (esPedido.value) return '¡Pedido entregado!'
  switch (tp.value) {
    case 'llevarme':
      if (nino.value) return s.value?.devolucion ? 'El niño volvió contigo' : '¡El niño llegó bien!'
      return '¡Llegaste!'
    case 'compras':
      return '¡Compras entregadas!'
    case 'pago':
      return '¡Pago hecho!'
    case 'acarreo':
      return '¡Acarreo terminado!'
    default:
      return '¡Paquete entregado!'
  }
})
const textoHoras = computed(() => {
  if (esPedido.value) return { a: 'Recogido en el negocio', b: 'Entregado' }
  switch (tp.value) {
    case 'llevarme':
      return { a: 'Recogida', b: 'Llegada' }
    case 'compras':
      return { a: 'Factura', b: 'Entregado' }
    case 'pago':
      return { a: 'Dinero recogido', b: 'Recibo entregado' }
    case 'acarreo':
      return { a: 'Cargado', b: 'Descargado' }
    default:
      return { a: 'Recogido', b: 'Entregado' }
  }
})
const detalle = computed(() => (v.value ? nombreDeVista(v.value) : { emoji: '📦', texto: '' }))

function volver() {
  void router.replace('/c/inicio')
}
</script>

<template>
  <!-- Cargando -->
  <template v-if="cargando">
    <UiTopBar titulo="Tu servicio" atras="/c/inicio" />
    <main class="flex flex-col gap-3 p-4">
      <UiSkeleton alto="14rem" />
      <UiSkeleton alto="5rem" />
      <UiSkeleton alto="8rem" />
    </main>
  </template>

  <!-- Error -->
  <template v-else-if="!v || !s">
    <UiTopBar titulo="Tu servicio" atras="/c/inicio" />
    <UiEmptyState :icono="AlertTriangle" titulo="No pudimos cargar el servicio" :texto="error ?? undefined">
      <UiButton @click="reintentar">Reintentar</UiButton>
    </UiEmptyState>
  </template>

  <!-- Finalizado (sin datos del prestador, RN-23) -->
  <template v-else-if="estado === 'finalizado'">
    <UiTopBar titulo="Tu servicio" atras="/c/inicio" />
    <main class="flex flex-col gap-4 p-4 pb-10">
      <div class="flex flex-col items-center py-4 text-center">
        <CircleCheck class="size-16 text-exito" aria-hidden="true" />
        <h2 class="mt-2 text-2xl font-extrabold">{{ tituloFinal }}</h2>
        <p class="text-stone-500">Gracias por usar DomiApp.</p>
      </div>
      <dl class="tarjeta divide-y divide-stone-100 px-4">
        <div class="flex justify-between gap-3 py-3"><dt class="text-stone-500">{{ esPedido ? 'Domicilio' : 'Valor' }}</dt><dd class="font-bold">{{ valorFinal }}</dd></div>
        <div class="flex justify-between gap-3 py-3"><dt class="text-stone-500">Forma de pago</dt><dd class="text-right font-medium">{{ formaPagoTexto }}</dd></div>
        <div v-if="horaRecogida" class="flex justify-between gap-3 py-3"><dt class="text-stone-500">{{ textoHoras.a }}</dt><dd class="font-medium">{{ hora(horaRecogida) }}</dd></div>
        <div v-if="horaEntrega" class="flex justify-between gap-3 py-3"><dt class="text-stone-500">{{ textoHoras.b }}</dt><dd class="font-medium">{{ hora(horaEntrega) }}</dd></div>
        <div class="flex flex-col gap-1 py-3 text-sm">
          <p class="flex gap-2"><span class="font-bold text-green-700">A</span><span class="min-w-0 flex-1 break-words">{{ s.origen.texto }}</span></p>
          <p class="flex gap-2"><span class="font-bold text-red-700">B</span><span class="min-w-0 flex-1 break-words">{{ (miDestino ?? s.destino).texto }}</span></p>
        </div>
      </dl>
      <!-- V7: resumen del pedido (CU-40) -->
      <section v-if="esPedido && pedido" class="tarjeta flex flex-col gap-3 p-4" aria-labelledby="titulo-pedido">
        <div class="flex items-center gap-3">
          <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-xl" aria-hidden="true">{{ pedido.negocio.emoji }}</span>
          <div class="min-w-0 flex-1">
            <h3 id="titulo-pedido" class="truncate font-bold">{{ pedido.negocio.nombre }}</h3>
            <p class="text-sm text-stone-500">{{ formaPagoTexto }}</p>
          </div>
          <Store class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
        </div>
        <ul v-if="pedido.items.length" class="flex flex-col gap-1 text-sm">
          <li v-for="(it, i) in pedido.items" :key="i" class="flex gap-2">
            <b class="shrink-0 tabular-nums">{{ it.cantidad }}×</b><span class="min-w-0 flex-1 break-words">{{ it.nombre }}</span>
          </li>
        </ul>
        <dl class="flex flex-col gap-1 border-t border-stone-100 pt-2 text-sm">
          <div class="flex justify-between gap-3"><dt class="text-stone-500">Pedido</dt><dd class="tabular-nums">{{ dinero(pedido.subtotal) }}</dd></div>
          <div class="flex justify-between gap-3"><dt class="text-stone-500">Domicilio</dt><dd class="tabular-nums">{{ dinero(pedido.domicilio) }}</dd></div>
          <div class="flex justify-between gap-3 font-bold"><dt>Total</dt><dd class="tabular-nums">{{ dinero(pedido.subtotal + pedido.domicilio) }}</dd></div>
        </dl>
        <p
          v-if="textoPagoPedido && !final"
          class="rounded-2xl px-3 py-2 text-sm font-semibold"
          :class="pedido.cobrarAlEntregar > 0 ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'"
        >
          {{ textoPagoPedido }}
        </p>
        <UiButton v-if="puedeVerPedido" variante="secundario" tamano="md" bloque @click="verPedido">Ver pedido</UiButton>
      </section>
      <DetalleEncargo v-if="!esPedido" :vista="v" />
      <!-- V8: chat reabierto, caso, línea de tiempo, bloquear y queja -->
      <ModeracionServicio :vista="v" :quien="quien" @cambio="cargar" />
      <UiButton v-if="v.puede.calificar" bloque @click="hojaCalificar = true">Calificar servicio</UiButton>
      <UiButton bloque :variante="v.puede.calificar ? 'fantasma' : 'primario'" @click="volver">Volver al inicio</UiButton>
    </main>
  </template>

  <!-- Cancelado o archivado -->
  <template v-else-if="final">
    <UiTopBar titulo="Tu servicio" atras="/c/inicio" />
    <UiEmptyState
      v-if="estado === 'archivado'"
      :icono="Archive"
      titulo="Caso en atención al cliente"
      :texto="v.caso?.estado === 'resuelto' ? 'Tu caso ya fue resuelto.' : 'Te contactaremos para resolverlo.'"
    >
      <UiButton @click="volver">Volver al inicio</UiButton>
    </UiEmptyState>
    <UiEmptyState v-else :icono="CircleX" titulo="Servicio cancelado" :texto="motivoCancelado">
      <div class="flex flex-col gap-2">
        <UiButton v-if="esPedido && puedeVerPedido" @click="verPedido">Ver pedido</UiButton>
        <UiButton v-else-if="!esPedido" @click="router.replace(`/c/pedir/${tp}`)">Pedir de nuevo</UiButton>
        <UiButton variante="fantasma" @click="volver">Volver al inicio</UiButton>
      </div>
    </UiEmptyState>
    <!-- V8: chat reabierto, caso, línea de tiempo, bloquear y queja -->
    <main class="-mt-6 flex flex-col gap-4 px-4 pb-10">
      <ModeracionServicio :vista="v" :quien="quien" @cambio="cargar" />
    </main>
  </template>

  <!-- En curso -->
  <template v-else>
    <div class="relative h-[38dvh]">
      <UiMap v-if="centroMapa" :centro="centroMapa" :marcadores="marcadores" :ruta="ruta" encuadrar />
      <div class="pt-seguro pointer-events-none absolute inset-x-0 top-0 z-10 p-3">
        <button
          class="pointer-events-auto flex size-11 items-center justify-center rounded-full bg-white shadow"
          aria-label="Volver al inicio"
          @click="volver"
        >
          <ChevronLeft class="size-6" />
        </button>
      </div>
    </div>

    <main class="relative z-10 -mt-5 flex flex-col gap-4 rounded-t-3xl bg-stone-50 px-4 pt-5 pb-10">
      <!-- Avisos -->
      <p v-if="prestadorCancelo" class="flex gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-800" role="status">
        <AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        Tu {{ quien }} canceló. Buscamos otro; tus códigos siguen igual.
      </p>
      <p v-else-if="sinAcuerdo" class="flex gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-800" role="status">
        <AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        No hubo acuerdo de precio. Buscamos otro {{ quien }}.
      </p>
      <p v-if="v.sugerirSubirValor" class="flex gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-800">
        <AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        Tres {{ quien === 'conductor' ? 'conductores' : 'domiciliarios' }} no aceptaron ese valor; considera ofrecer más en el chat.
      </p>

      <!-- El responsable elegido no aceptó (CU-47 3a) -->
      <section v-if="esperandoEleccion && !final" class="tarjeta flex flex-col items-center gap-3 p-5 text-center" role="status">
        <ShieldCheck class="size-10 text-marca-500" aria-hidden="true" />
        <div>
          <p class="text-lg font-bold">{{ nombreElegido ?? 'Tu domiciliario' }} no pudo tomar el servicio</p>
          <p class="text-sm text-stone-500">Elige otro responsable para seguir.</p>
        </div>
        <UiButton bloque @click="hojaResponsable = true">Elegir otro responsable</UiButton>
      </section>

      <!-- V7: programado (el negocio pidió domiciliario para más tarde) -->
      <section v-else-if="estado === 'programado'" class="tarjeta flex items-center gap-4 p-4" role="status">
        <div class="flex size-14 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-700">
          <Clock class="size-7" aria-hidden="true" />
        </div>
        <div class="min-w-0 flex-1">
          <p class="text-sm text-stone-500">{{ esPedido ? 'Tu pedido sale a las' : 'Sale a las' }}</p>
          <p class="text-xl font-extrabold">{{ s.programadoPara != null ? hora(s.programadoPara) : 'Por confirmar' }}</p>
          <p v-if="salidaRestante != null" class="text-sm text-stone-600 tabular-nums">
            {{ salidaRestante > 0 ? `Faltan ${textoFalta(salidaRestante)}` : 'Ya casi: buscando domiciliario' }}
          </p>
          <p class="mt-1 text-xs text-stone-500">Buscamos domiciliario unos minutos antes de la salida.</p>
        </div>
      </section>

      <!-- Buscando (CU-20) -->
      <section v-else-if="estado === 'buscando'" class="tarjeta flex flex-col items-center gap-3 p-5 text-center">
        <UiAnillo :progreso="preguntaAbierta ? 0 : progresoRonda" :tamano="132">
          <span class="relative flex size-12 items-center justify-center">
            <span class="absolute inset-0 animate-ping rounded-full bg-marca-200" aria-hidden="true" />
            <Search class="relative size-7 text-marca-600" aria-hidden="true" />
          </span>
        </UiAnillo>
        <div role="status" aria-live="polite">
          <p class="text-lg font-bold">
            <template v-if="s.responsableElegidoId">Esperando que {{ nombreElegido ?? 'tu responsable' }} acepte…</template>
            <template v-else>Buscando {{ tp === 'acarreo' ? 'conductor de carga' : 'domiciliario' }}…</template>
            <span v-if="busqueda && !preguntaAbierta" class="tabular-nums">{{ mmss(restanteRonda) }}</span>
          </p>
          <p class="text-sm text-stone-500">
            <template v-if="preguntaAbierta">Esperando tu respuesta</template>
            <template v-else-if="busqueda && busqueda.ronda > 1">Ronda {{ busqueda.ronda }} · Te avisamos apenas uno acepte</template>
            <template v-else>Te avisamos apenas uno acepte</template>
          </p>
        </div>
      </section>

      <!-- Con prestador -->
      <template v-if="conPrestador">
        <div v-if="banner" class="flex items-center gap-3 rounded-2xl bg-marca-500 p-4 text-white" role="status" aria-live="polite">
          <component :is="banner.icono" class="size-6 shrink-0" aria-hidden="true" />
          <p class="text-lg font-bold">{{ banner.titulo }}</p>
        </div>

        <!-- CU-64 -->
        <BotonEmergencia v-if="v.puedeV6?.emergencia && !esPedido" :servicio-id="id" />

        <!-- Acordar precio (CU-19) -->
        <section v-if="estado === 'acordando_precio' || v.puede.responderPrecio" class="tarjeta p-4">
          <template v-if="s.precioPropuesto && v.puede.responderPrecio">
            <p class="text-sm text-stone-500">Precio propuesto</p>
            <p class="text-3xl font-extrabold">{{ dinero(s.precioPropuesto) }}</p>
            <p v-if="s.tarifaBase" class="text-sm text-stone-600">Tu {{ quien }} propone cambiar la tarifa base de {{ dinero(s.tarifa ?? 0) }}. Si no aceptas, sigue la base.</p>
            <div class="mt-3 grid grid-cols-2 gap-2">
              <UiButton tamano="md" :cargando="respondiendoPrecio === 'si'" :deshabilitado="!!respondiendoPrecio" @click="responderPrecio(true)">Aceptar</UiButton>
              <UiButton tamano="md" variante="secundario" :cargando="respondiendoPrecio === 'no'" :deshabilitado="!!respondiendoPrecio" @click="responderPrecio(false)">
                No estoy de acuerdo
              </UiButton>
            </div>
          </template>
          <p v-else class="text-sm text-stone-600">Acuerda el precio con tu {{ quien }} por el chat.</p>
        </section>

        <TarjetaPrestador v-if="v.prestador" :prestador="v.prestador" :ahora="ahora" />
        <p v-if="avisoMoto" class="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">{{ avisoMoto }}</p>
        <p v-if="avisoVehiculo" class="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">{{ avisoVehiculo }}</p>

        <div class="grid grid-cols-2 gap-2">
          <UiButton variante="secundario" tamano="md" :deshabilitado="!v.puede.chatear && !v.chatVisible" @click="router.push(`/servicio/${id}/chat`)">
            <MessageCircle class="size-5" aria-hidden="true" /> Chat
            <span v-if="v.mensajesSinLeer" class="ml-1 min-w-6 rounded-full bg-marca-500 px-1.5 text-xs leading-6 text-white" :aria-label="`${v.mensajesSinLeer} sin leer`">
              {{ v.mensajesSinLeer }}
            </span>
          </UiButton>
          <UiButton v-if="v.puede.llamar" variante="secundario" tamano="md" @click="router.push(`/servicio/${id}/llamada`)">
            <Phone class="size-5" aria-hidden="true" /> Llamar
          </UiButton>
        </div>
      </template>

      <!-- V7: ruta compartida (CU-71) -->
      <p v-if="esRuta" class="flex items-start gap-3 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900 ring-1 ring-sky-200">
        <Truck class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <span>Vas en una ruta compartida: tu entrega es la <b>{{ miIdx + 1 }} de {{ totalRuta }}</b>.</span>
      </p>

      <!-- V7: resumen del pedido (CU-40) -->
      <section v-if="esPedido && pedido" class="tarjeta flex flex-col gap-3 p-4" aria-labelledby="titulo-pedido">
        <div class="flex items-center gap-3">
          <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-xl" aria-hidden="true">{{ pedido.negocio.emoji }}</span>
          <div class="min-w-0 flex-1">
            <h3 id="titulo-pedido" class="truncate font-bold">{{ pedido.negocio.nombre }}</h3>
            <p class="text-sm text-stone-500">{{ formaPagoTexto }}</p>
          </div>
          <Store class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
        </div>
        <ul v-if="pedido.items.length" class="flex flex-col gap-1 text-sm">
          <li v-for="(it, i) in pedido.items" :key="i" class="flex gap-2">
            <b class="shrink-0 tabular-nums">{{ it.cantidad }}×</b><span class="min-w-0 flex-1 break-words">{{ it.nombre }}</span>
          </li>
        </ul>
        <dl class="flex flex-col gap-1 border-t border-stone-100 pt-2 text-sm">
          <div class="flex justify-between gap-3"><dt class="text-stone-500">Pedido</dt><dd class="tabular-nums">{{ dinero(pedido.subtotal) }}</dd></div>
          <div class="flex justify-between gap-3"><dt class="text-stone-500">Domicilio</dt><dd class="tabular-nums">{{ dinero(pedido.domicilio) }}</dd></div>
          <div class="flex justify-between gap-3 font-bold"><dt>Total</dt><dd class="tabular-nums">{{ dinero(pedido.subtotal + pedido.domicilio) }}</dd></div>
        </dl>
        <p
          v-if="textoPagoPedido && !final"
          class="rounded-2xl px-3 py-2 text-sm font-semibold"
          :class="pedido.cobrarAlEntregar > 0 ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'"
        >
          {{ textoPagoPedido }}
        </p>
        <UiButton v-if="puedeVerPedido" variante="secundario" tamano="md" bloque @click="verPedido">Ver pedido</UiButton>
      </section>

      <DetalleEncargo v-if="!esPedido" :vista="v" />

      <CodigosServicio
        :codigos="s.codigos"
        :recogida-validada="!!s.recogidaValidadaEn"
        :entrega-validada="esRuta ? miEntregada : !!s.entregaValidadaEn"
        :tipo="tp"
        :para-nino="s.paraNino"
        :recibe="s.recibe?.nombre"
        :pedido-negocio="esPedido"
        :codigo-entrega="esRuta ? miEntrega?.codigo : undefined"
      />

      <p v-if="s.tarifaBase && !s.precioAcordado && s.estado !== 'en_camino_entregar'" class="rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">
        La tarifa base es de {{ dinero(tarifaBaseDelServicio(s)) }} dentro del pueblo. Si {{ s.paquete || s.preferenciasCompra ? 'el recorrido es más largo' : 'sales del pueblo' }}, el precio lo acuerdas con tu domiciliario.
      </p>

      <!-- Detalle -->
      <dl class="tarjeta flex flex-col gap-2 p-4 text-sm">
        <div class="flex gap-2">
          <dt class="font-bold text-green-700">A</dt>
          <dd class="min-w-0 flex-1 break-words">
            <template v-if="pedido"><span aria-hidden="true">{{ pedido.negocio.emoji }}</span> <template v-if="!s.origen.texto.startsWith(pedido.negocio.nombre)"><b>{{ pedido.negocio.nombre }}</b> · </template></template>{{ s.origen.texto }}
            <VerReferencia :referencia="s.origen.referencia" titulo="Punto de recogida" class="mt-2" />
          </dd>
        </div>
        <div class="flex gap-2"><dt class="font-bold text-red-700">B</dt><dd class="min-w-0 flex-1 break-words">{{ (miDestino ?? s.destino).texto }}<VerReferencia :referencia="s.destino.referencia" titulo="Destino" class="mt-2" /></dd></div>
        <div v-if="s.viajero && s.viajero.quien !== 'yo'" class="flex gap-2">
          <dt aria-hidden="true">{{ s.viajero.quien === 'nino' ? '🧒' : '🧍' }}</dt>
          <dd class="min-w-0 flex-1 break-words">Viaja: {{ textoViajero(s.viajero) }}<VerReferencia :referencia="s.viajero.referencia" titulo="Sobre quien viaja" class="mt-2" /></dd>
        </div>
        <div v-if="s.moto" class="flex gap-2"><dt aria-hidden="true">🏍️</dt><dd class="min-w-0 flex-1">Prefieres {{ NOMBRE_MOTO[s.moto].toLowerCase() }}</dd></div>
        <div v-if="s.descripcion && (tp === 'paquete' || tp === 'compras')" class="flex gap-2">
          <dt aria-hidden="true">{{ detalle.emoji }}</dt><dd class="min-w-0 flex-1 break-words">{{ s.descripcion }}</dd>
        </div>
        <div v-if="tp === 'paquete' && s.recibe" class="flex gap-2"><dt>🙋</dt><dd class="min-w-0 flex-1 break-words">Recibe {{ s.recibe.nombre }}</dd></div>
        <div v-if="s.paquete?.referencia" class="flex gap-2"><dt class="sr-only">El paquete</dt><dd class="min-w-0 flex-1"><VerReferencia :referencia="s.paquete.referencia" titulo="El paquete" /></dd></div>
        <div v-if="s.paquete" class="flex gap-2"><dt aria-hidden="true">💵</dt><dd class="min-w-0 flex-1">{{ s.paquete.paga === 'recibe' ? 'Paga quien recibe' : 'Pagas tú' }}</dd></div>
        <div v-if="s.preferenciasCompra && s.notas" class="flex gap-2"><dt class="shrink-0 text-stone-500">Notas</dt><dd class="min-w-0 flex-1 break-words whitespace-pre-line">{{ s.notas }}</dd></div>
        <div v-if="!esPedido" class="mt-1 flex justify-between gap-3 border-t border-stone-100 pt-2">
          <dt class="text-stone-500">{{ FORMA_PAGO[s.formaPago] }}</dt>
          <dd class="font-bold">{{ valorFinal }}</dd>
        </div>
        <div v-else-if="!pedido" class="mt-1 flex justify-between gap-3 border-t border-stone-100 pt-2">
          <dt class="text-stone-500">Domicilio</dt>
          <dd class="font-bold">{{ valorFinal }}</dd>
        </div>
      </dl>

      <UiButton v-if="v.puede.cancelar && !(esPedido && conPrestador)" bloque variante="peligro" @click="hojaCancelar = true">
        {{ conPrestador ? 'Cancelar servicio' : 'Cancelar' }}
      </UiButton>
    </main>
  </template>

  <!-- Otra ronda (CU-66) -->
  <UiBottomSheet :model-value="preguntaAbierta" :titulo="`No encontramos ${quien}`" sin-cerrar>
    <div class="flex flex-col items-center gap-3 text-center">
      <UiAnillo :progreso="restantePregunta / CONFIG.tiempos.respuestaOtraRondaMs" :tamano="96" tono="alerta">
        <span class="text-lg font-bold tabular-nums">{{ mmss(restantePregunta) }}</span>
      </UiAnillo>
      <p class="text-stone-600">¿Buscamos otra ronda?</p>
    </div>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque :cargando="respondiendoRonda === 'si'" :deshabilitado="!!respondiendoRonda" @click="otraRonda(true)">Sí, seguir buscando</UiButton>
      <UiButton bloque variante="fantasma" :cargando="respondiendoRonda === 'no'" :deshabilitado="!!respondiendoRonda" @click="otraRonda(false)">
        No, cancelar
      </UiButton>
    </div>
  </UiBottomSheet>

  <!-- Elegir otro responsable (CU-47 3a) -->
  <UiBottomSheet v-model="hojaResponsable" :titulo="`${nombreElegido ?? 'Tu domiciliario'} no pudo tomar el servicio`">
    <p class="mb-3 text-stone-600">Elige otro responsable.</p>
    <ElegirResponsable v-if="s && hojaResponsable" v-model="otroResponsable" :origen="s.origen.punto" :excluir="descartados" />
    <div class="mt-4 flex flex-col gap-2">
      <UiButton bloque :cargando="eligiendo" :deshabilitado="!otroResponsable" @click="elegirOtro">Elegir a este responsable</UiButton>
      <UiButton bloque variante="fantasma" @click="cancelarDesdeEleccion">Cancelar servicio</UiButton>
    </div>
  </UiBottomSheet>

  <!-- Confirmar cancelación (CU-27) -->
  <UiBottomSheet v-model="hojaCancelar" titulo="¿Cancelar el servicio?">
    <p class="text-stone-600">
      {{ conPrestador ? `Tu ${quien} ya va en camino.` : `Dejaremos de buscar ${quien}.` }}
    </p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque variante="peligro" :cargando="cancelando" @click="cancelar">Sí, cancelar</UiButton>
      <UiButton bloque variante="fantasma" @click="hojaCancelar = false">No, seguir</UiButton>
    </div>
  </UiBottomSheet>

  <!-- Mensaje de RN-32 -->
  <UiBottomSheet v-model="hojaMensaje" titulo="Servicio cancelado">
    <p class="text-stone-600">{{ mensajeCancelacion }}</p>
    <UiButton bloque class="mt-5" @click="cerrarMensaje">Entendido</UiButton>
  </UiBottomSheet>

  <CalificarSheet v-if="s" v-model="hojaCalificar" :servicio-id="id" a="prestador" :nombre="`tu ${quien}`" />
</template>
