<script setup lang="ts">
// Servicio en curso del prestador (P03 / P04): navegación y "Llegué" (CU-23, RN-31), validar códigos
// (CU-24, RN-13), falta de código (CU-25, RN-14), acordar precio (CU-19, RN-10), cobrar y finalizar
// (CU-26), calificar al cliente (CU-54), cancelar (CU-67, RN-30) y estados finales sin datos del
// cliente (RN-21, RN-23). Todo lo que se puede hacer lo dice `vista.puede` (lo decide el servidor).
// V6: personas y niño (CU-32, CU-34, RN-27, RN-31), emergencia (CU-64), compras (CU-43, CU-46,
// CU-65, RN-15, RN-35), pago o consignación (CU-45, RN-36) y acarreo (CU-48). Las acciones nuevas las
// dice `vista.puedeV6` y la etapa del código `vista.etapaCodigo`.
// V7: pedido a negocio (CU-40: adelanto RN-41, código de recogida que da el negocio, cobro al
// entregar), ruta compartida (CU-71: paradas en orden; marcarLlegada y validarCodigo actúan sobre
// `vista.entregaActual`) y servicios programados (hora de salida). Todo lo V7 llega opcional.
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Banknote,
  BadgeCheck,
  Camera,
  Check,
  ChevronLeft,
  CircleCheck,
  CircleX,
  Clock,
  FileWarning,
  Hand,
  KeyRound,
  Landmark,
  MapPin,
  MessageCircle,
  MessageSquareWarning,
  Navigation,
  Phone,
  Receipt,
  ShoppingCart,
  Store,
  TriangleAlert,
  Undo2,
  Wallet,
} from 'lucide-vue-next'
import { api, ApiError, mensajeDe, type VistaServicio } from '@/api'
import UiAnillo from '@/design/UiAnillo.vue'
import UiAvatar from '@/design/UiAvatar.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiMap from '@/design/UiMap.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import UiRating from '@/design/UiRating.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import BotonEmergencia from '@/modules/compartido/BotonEmergencia.vue'
import CalificarSheet from '@/modules/compartido/CalificarSheet.vue'
import TarjetaCaso from '@/modules/compartido/TarjetaCaso.vue'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import { useAhora } from '@/composables/useAhora'
import { useDatos } from '@/composables/useDatos'
import { CONFIG } from '@/domain/config'
import { dinero, fechaHora, hora, nombreCorto } from '@/domain/formato'
import { adelantoPasaTope, NOMBRE_FORMA_PAGO_PEDIDO } from '@/domain/rules/pedidos'
import { lugarIncierto, NOMBRE_MOTO, NOMBRE_PAGA, textoViajero } from '@/domain/rules/llevarme'
import { llego, minutosRestantes, posicionEn } from '@/domain/rules/ruta'
import type { EstadoServicio } from '@/domain/types'
import { abrirEnMapas } from '@/platform/mapas'
import { sonar, vibrar } from '@/platform/notifier'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import HojaComprobante from './HojaComprobante.vue'
import ListaCompras from './ListaCompras.vue'
import PasosPago from './PasosPago.vue'
import TarjetaCarga from './TarjetaCarga.vue'
import TecladoCodigo from './TecladoCodigo.vue'
import { claseDeVista, emojiDe, esFinal, etiquetasPuntos, NOMBRE_ESTADO, NOMBRE_PAGO, nombreDe, textoValor, valorDe } from './textos'
import { horasMinutos, mmss } from './tiempo'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const toasts = useToasts()
const ahora = useAhora()
const id = String(route.params.id)

/** null = el servicio ya no es de este prestador (o no existe). */
async function traer(): Promise<VistaServicio | null> {
  try {
    return await api.servicios.obtener(id)
  } catch (e) {
    if (e instanceof ApiError && (e.codigo === 'no_encontrado' || e.codigo === 'no_permitido')) return null
    throw e
  }
}
const { datos: v, cargando, error, cargar, reintentar } = useDatos(traer)

const s = computed(() => v.value?.servicio)
const puede = computed(() => v.value?.puede)
const pv6 = computed(() => v.value?.puedeV6)
const final = computed(() => !!s.value && esFinal(s.value.estado))

// ---------- tipo de servicio (V6) ----------
const esPersonas = computed(() => s.value?.tipo === 'personas')
const esNino = computed(() => esPersonas.value && !!s.value?.paraNino)
const esCompras = computed(() => s.value?.tipo === 'mandado' && s.value.subtipo === 'compras')
const esPago = computed(() => s.value?.tipo === 'mandado' && s.value.subtipo === 'pago')
const esAcarreo = computed(() => s.value?.tipo === 'acarreo')
const clase = computed(() => (v.value ? claseDeVista(v.value) : null))
const puntos = computed(() => (clase.value ? etiquetasPuntos(clase.value) : { a: 'Recoger', b: 'Entregar' }))
/** Etapa del código según el servidor (no se deduce del estado). */
const etapa = computed(() => v.value?.etapaCodigo ?? null)

// ---------- V7: pedido a negocio y ruta compartida ----------
const esPedido = computed(() => s.value?.tipo === 'pedido')
const pedido = computed(() => v.value?.pedido)
const adelanto = computed(() => s.value?.adelanto ?? 0)
const adelantoTope = computed(() => adelanto.value > 0 && adelantoPasaTope(adelanto.value))
/** Paradas de la ruta (vacío si no es ruta o el servidor aún no las manda). */
const paradas = computed(() => v.value?.entregas ?? [])
const esRuta = computed(() => !!s.value?.esRutaCompartida && paradas.value.length > 0)
const totalParadas = computed(() => paradas.value.length)
const entregadas = computed(() => paradas.value.filter((e) => e.entregadaEn != null).length)
const todasEntregadas = computed(() => esRuta.value && entregadas.value === totalParadas.value)
/** Índice de la parada en curso: el del servidor, o la primera sin entregar. */
const idxParada = computed(() => {
  const i = v.value?.entregaActual
  if (i != null && i >= 0 && i < totalParadas.value && paradas.value[i]?.entregadaEn == null) return i
  const j = paradas.value.findIndex((e) => e.entregadaEn == null)
  return j
})
const paradaActual = computed(() => (esRuta.value && idxParada.value >= 0 ? paradas.value[idxParada.value] : undefined))
/** "2 de 5" */
const progresoRuta = computed(() => `${Math.min(idxParada.value < 0 ? totalParadas.value : idxParada.value + 1, totalParadas.value)} de ${totalParadas.value}`)
/** Lo que cobra en una parada (si el servidor lo manda; el contrato aún no lo trae). */
function cobroParada(e: unknown): number | undefined {
  const c = (e as { cobrarAlEntregar?: unknown }).cobrarAlEntregar
  return typeof c === 'number' ? c : undefined
}

// Servicio programado: hora de salida y cuenta regresiva.
const salidaRestante = computed(() =>
  s.value?.estado === 'programado' && s.value.programadoPara != null ? s.value.programadoPara - ahora.value : null,
)

// ---------- seguimiento de cambios que vienen del otro lado ----------
const saliendo = ref(false)
/** Último estado visto mientras el servicio era nuestro. */
let estadoPrevio: EstadoServicio | null = null
/** Nombre del cliente guardado antes de finalizar (después ya no llega: RN-23). */
const nombreCliente = ref('')

function salir(aviso?: string, tono: 'info' | 'error' = 'info') {
  if (saliendo.value) return
  saliendo.value = true
  if (aviso) toasts.mostrar(aviso, tono)
  void router.replace({ name: 'p-inicio' })
}

watch(v, (nv) => {
  if (saliendo.value) return
  const activoAntes = estadoPrevio != null && !esFinal(estadoPrevio)
  const yo = sesion.usuario?.id
  const seFue = !nv || nv.soy !== 'prestador' || (!esFinal(nv.servicio.estado) && nv.servicio.prestadorId !== yo)

  if (seFue) {
    if (activoAntes && nv?.servicio.eventos.at(-1)?.tipo === 'prestador_se_retira') {
      salir('Listo, buscamos otro conductor para este acarreo')
    } else if (activoAntes) {
      // CU-19 3a: el cliente rechazó el precio y el servicio buscó a otro.
      const rechazoPrecio =
        estadoPrevio === 'acordando_precio' || nv?.servicio.eventos.at(-1)?.tipo === 'precio_rechazado'
      salir(rechazoPrecio ? 'El cliente no aceptó el precio. Sin rechazo ni retardo' : 'El cliente canceló el servicio')
    } else if (nv) {
      salir('Este servicio ya no está a tu cargo')
    }
    return
  }

  const nuevo = nv.servicio.estado
  if (activoAntes && nuevo === 'cancelado' && nv.servicio.canceladoPor === 'cliente') {
    salir('El cliente canceló el servicio')
    return
  }
  if (estadoPrevio === 'acordando_precio' && (nuevo === 'en_camino_recoger' || nuevo === 'en_camino_entregar')) {
    toasts.exito('El cliente aceptó el precio. ¡En camino!')
    sonar(1046, 200)
  }
  if (nv.cliente) nombreCliente.value = nombreCorto(nv.cliente.nombre)
  estadoPrevio = nuevo
})

// ---------- etapa y mapa ----------
const enEntrega = computed(() => s.value?.estado === 'en_camino_entregar')
/** Va hacia el origen: a recoger, devolviendo al niño (CU-34 1a) o volviendo con el recibo (CU-45). */
const vaAlOrigen = computed(() => {
  const x = s.value
  if (!x) return true
  if (x.estado !== 'en_camino_entregar') return true
  return !!x.devolucion || (esPago.value && !!x.comprobante)
})
/** Cuándo empezó el tramo actual (para no confundir una llegada vieja con la de este tramo). */
const inicioTramo = computed(() => {
  const x = s.value
  if (!x) return 0
  let t = Math.max(x.recogidaValidadaEn ?? 0, x.comprobante?.en ?? 0)
  // Ruta compartida: cada parada es un tramo nuevo que empieza al entregar la anterior.
  for (const e of x.entregas ?? []) if (e.entregadaEn != null) t = Math.max(t, e.entregadaEn)
  if (x.devolucion) {
    const ev = [...x.eventos].reverse().find((e) => e.tipo.startsWith('devol'))
    if (ev) t = Math.max(t, ev.en)
  }
  return t
})
/** Marcó "Llegué" en el punto del tramo actual. */
const llegado = computed(() => {
  const x = s.value
  if (x?.llegadaEn == null) return false
  if (x.estado === 'en_camino_recoger') return true
  if (x.estado === 'en_camino_entregar') return x.llegadaEn >= inicioTramo.value || paradaActual.value?.llegadaEn != null
  return false
})
const lugarEtapa = computed(() => {
  if (vaAlOrigen.value) return s.value?.origen
  return paradaActual.value?.destino ?? s.value?.destino
})

const posicion = computed(() => {
  const vista = v.value
  if (!vista) return null
  if (vista.recorrido) return posicionEn(vista.recorrido, ahora.value)
  return vista.posicionPrestador ?? sesion.prestador?.ubicacion ?? vista.servicio.origen.punto
})
/** "Llevarme": el punto de esta etapa es aproximado o falta el destino; no hay trayecto que medir ni mostrar. */
const incierto = computed(() => !!s.value && lugarIncierto(s.value, vaAlOrigen.value))
const minutos = computed(() => (v.value?.recorrido && !incierto.value ? minutosRestantes(v.value.recorrido, ahora.value) : null))
const enElPunto = computed(() => llegado.value || (!incierto.value && !!v.value?.recorrido && llego(v.value.recorrido, ahora.value)))

const marcadores = computed(() => {
  if (!s.value || !posicion.value) return []
  const destinos = esRuta.value
    ? paradas.value
        .map((e, i) => ({ e, i }))
        .filter(({ e }) => e.entregadaEn == null)
        .map(({ e, i }) => ({ id: `b${i}`, punto: e.destino.punto, tipo: 'destino' as const, titulo: `Entrega ${i + 1}` }))
    : lugarIncierto(s.value, false)
      ? []
      : [{ id: 'b', punto: s.value.destino.punto, tipo: 'destino' as const, titulo: puntos.value.b }]
  return [
    ...(lugarIncierto(s.value, true) ? [] : [{ id: 'a', punto: s.value.origen.punto, tipo: 'origen' as const, titulo: puntos.value.a }]),
    ...destinos,
    { id: 'yo', punto: posicion.value, tipo: 'yo' as const, titulo: 'Tú' },
  ]
})
const ruta = computed(() => {
  const hasta = v.value?.recorrido?.hasta ?? lugarEtapa.value?.punto
  return posicion.value && hasta && !enElPunto.value && !incierto.value ? [posicion.value, hasta] : []
})

/** Banner de la etapa: [lejos, en el punto]. */
function textosBanner(): [string, string] {
  const x = s.value!
  const recoger = x.estado === 'en_camino_recoger'
  if (esPersonas.value) {
    const quien = esNino.value ? 'el niño' : 'el pasajero'
    if (recoger) return [`Ve por ${quien}`, `Llegaste por ${quien}`]
    if (x.devolucion) return ['Devolviendo al niño a quien lo envió', 'Llegaste: entrega al niño']
    return [`Lleva ${esNino.value ? 'al niño' : 'al pasajero'}`, 'Llegaste al destino']
  }
  if (esCompras.value) return recoger ? ['Ve a comprar', 'Haz las compras'] : ['Lleva las compras', 'Llegaste al destino']
  if (esPago.value) {
    if (recoger) return ['Ve por el dinero', 'Recoge el dinero']
    if (!x.comprobante) return [x.pago?.donde ? `Ve a ${x.pago.donde}` : 'Ve a pagar', 'Paga y sube el recibo']
    return ['Vuelve con el recibo', 'Entrega el recibo']
  }
  if (esAcarreo.value) return recoger ? ['Ve a cargar', 'Llegaste a cargar'] : ['Lleva la carga', 'Llegaste a descargar']
  if (esPedido.value) {
    if (recoger) return ['Ve al negocio', 'Llegaste al negocio']
    if (esRuta.value) {
      if (todasEntregadas.value) return ['Ruta terminada', 'Ruta terminada']
      return [`Ve a la entrega ${progresoRuta.value}`, `Llegaste a la entrega ${progresoRuta.value}`]
    }
    return ['Lleva el pedido', 'Llegaste donde el cliente']
  }
  if (recoger) return ['Ve a recoger', 'Llegaste al punto de recogida']
  return [x.tipo === 'pedido' ? 'Lleva el pedido' : 'Lleva el paquete', 'Llegaste al destino']
}

const banner = computed(() => {
  const x = s.value
  if (!x) return ''
  if (x.estado === 'acordando_precio') return 'Acuerda el precio con el cliente'
  if (x.estado === 'programado' && x.programadoPara != null) return `Sales a las ${hora(x.programadoPara)}`
  if (x.estado !== 'en_camino_recoger' && x.estado !== 'en_camino_entregar') return NOMBRE_ESTADO[x.estado]
  const [lejos, ahi] = textosBanner()
  return enElPunto.value ? ahi : `${lejos}${minutos.value ? ` · ${minutos.value} min` : ''}`
})

// ---------- acciones ----------
const procesando = ref<string | null>(null)

async function hacer<T>(clave: string, fn: () => Promise<T>): Promise<T | undefined> {
  if (procesando.value) return undefined
  procesando.value = clave
  try {
    return await fn()
  } catch (e) {
    toasts.error(mensajeDe(e))
    void cargar()
    return undefined
  } finally {
    procesando.value = null
  }
}

async function marcarLlegada() {
  const nv = await hacer('llegada', () => api.servicios.marcarLlegada(id))
  if (!nv) return
  v.value = nv
  vibrar(60)
  toasts.exito('Le avisamos al cliente que llegaste')
}

// RN-31: espera de 3 min tras "Llegué"
const esperaRestante = computed(() =>
  llegado.value && v.value?.esperaNoShowHasta != null ? v.value.esperaNoShowHasta - ahora.value : null,
)
const esperaCumplida = computed(() => esperaRestante.value != null && esperaRestante.value <= 0)
/** Llegó a la tienda o a donde se paga: hace la diligencia solo, nadie sale a recibirlo. */
const enDiligencia = computed(
  () => llegado.value && !s.value?.comprobante && ((esCompras.value && !enEntrega.value) || (esPago.value && enEntrega.value)),
)
/** El pasajero ya va en el vehículo: en el destino no hay espera (salvo entregar un niño). */
const mostrarEspera = computed(() => {
  if (esperaRestante.value == null || enDiligencia.value) return false
  // Ruta compartida: la espera es de la parada en curso; si ya se entregó (o no quedan), no hay a quién esperar.
  if (esRuta.value && enEntrega.value) return !!paradaActual.value && paradaActual.value.entregadaEn == null
  // Ya validó el código de entrega: solo falta cobrar y finalizar, no hay nadie a quien esperar.
  if (enEntrega.value && s.value?.entregaValidadaEn) return false
  if (esPersonas.value && enEntrega.value) return esNino.value && !s.value?.fotoEntrega
  return true
})
/** CU-34 1a: nadie recibe al niño en el destino. */
const ninoSinRecibir = computed(
  () =>
    esNino.value &&
    enEntrega.value &&
    !s.value?.devolucion &&
    !s.value?.fotoEntrega &&
    llegado.value &&
    (esperaCumplida.value || !!pv6.value?.devolverNino),
)
const hojaNoShow = ref(false)
const siguioEsperando = ref(false)
watch(
  () => v.value?.esperaNoShowHasta,
  () => (siguioEsperando.value = false),
)
watch(esperaCumplida, (c) => {
  if (!c || final.value) return
  void cargar() // trae `puede.cancelarPorNoShow` actualizado
  if (!siguioEsperando.value && mostrarEspera.value) {
    if (esNino.value && enEntrega.value) hojaNadieRecibe.value = true
    else hojaNoShow.value = true
    sonar(660, 250)
    vibrar([200, 100, 200])
  }
})
function seguirEsperando() {
  siguioEsperando.value = true
  hojaNoShow.value = false
}
async function cancelarPorNoShow() {
  const ok = await hacer('noshow', () => api.servicios.cancelarComoPrestador(id, 'nadie_aparecio'))
  if (ok === undefined) return
  hojaNoShow.value = false
  salir('Cancelaste sin penalidad')
}

// CU-24: validar código
const hojaCodigo = ref(false)
const codigo = ref('')
const errorCodigo = ref<string | null>(null)
const validando = ref(false)
const codigoOk = ref(false)
const etiquetaCodigo = ref('')
const textoExito = ref('')

const textoBotonCodigo = computed(() => {
  const entrega = etapa.value === 'entrega'
  if (esRuta.value && entrega) return `Código de la entrega ${progresoRuta.value}`
  if (esAcarreo.value) return entrega ? 'Código al descargar' : 'Código al cargar'
  return entrega ? 'Validar código de entrega' : 'Validar código de recogida'
})
function abrirCodigo() {
  const entrega = etapa.value === 'entrega'
  if (esRuta.value && entrega) {
    etiquetaCodigo.value = `Código de la entrega ${progresoRuta.value}`
    textoExito.value = `Entrega ${progresoRuta.value} validada`
  } else if (esAcarreo.value) {
    etiquetaCodigo.value = entrega ? 'Código al descargar' : 'Código al cargar'
    textoExito.value = entrega ? 'Descarga validada' : 'Carga validada'
  } else {
    etiquetaCodigo.value = entrega ? 'Código de entrega' : 'Código de recogida'
    textoExito.value = entrega ? 'Entrega validada' : 'Recogida validada'
  }
  codigo.value = ''
  errorCodigo.value = null
  codigoOk.value = false
  hojaCodigo.value = true
}

async function validar(c: string) {
  validando.value = true
  errorCodigo.value = null
  try {
    await api.servicios.validarCodigo(id, c)
    codigoOk.value = true
    vibrar(80)
    sonar(1318, 220)
    setTimeout(() => {
      hojaCodigo.value = false
      void cargar()
    }, 1200)
  } catch (e) {
    codigo.value = ''
    if (e instanceof ApiError && e.codigo === 'codigo_invalido') {
      vibrar([90, 60, 90])
      errorCodigo.value = 'Código incorrecto. Intenta de nuevo'
    } else {
      errorCodigo.value = mensajeDe(e)
    }
  } finally {
    validando.value = false
  }
}

// CU-25: falta de código
const hojaFaltaCodigo = ref(false)
function abrirFaltaCodigo() {
  hojaCodigo.value = false
  hojaFaltaCodigo.value = true
}
async function reportarFaltaCodigo() {
  const nv = await hacer('falta', () => api.servicios.reportarFaltaCodigo(id))
  if (!nv) return
  hojaFaltaCodigo.value = false
  v.value = nv
}

// CU-19: precio por acordar
const precioTexto = ref('')
const precioValor = computed(() => Number(precioTexto.value.replace(/\D/g, '')) || 0)
const PRECIO_MINIMO = 1000
function alEscribirPrecio(e: Event) {
  const campo = e.target as HTMLInputElement
  const digitos = campo.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 7)
  precioTexto.value = digitos ? Number(digitos).toLocaleString('es-CO') : ''
  campo.value = precioTexto.value
}
async function enviarPrecio() {
  if (precioValor.value < PRECIO_MINIMO) {
    toasts.error(`Escribe un valor desde ${dinero(PRECIO_MINIMO)}`)
    return
  }
  const nv = await hacer('precio', () => api.servicios.proponerPrecio(id, precioValor.value))
  if (!nv) return
  v.value = nv
  precioTexto.value = ''
  toasts.exito('Le enviamos el precio al cliente')
}
const esperandoPrecio = computed(() => s.value?.precioPropuesto != null && !!puede.value?.proponerPrecio)

// CU-26: cobrar y finalizar → CU-54
const hojaCobro = ref(false)
const calificando = ref(false)
let volverAlCerrarCalificacion = false
/** Compras que se cobran al entregar (CU-43 paso 3). */
const totalCompras = computed(() => (esCompras.value ? (s.value?.comprobante?.total ?? v.value?.compras?.total ?? 0) : 0))
const textoCobro = computed(() => {
  if (!s.value) return ''
  // V7: en ruta se cobra en cada parada; en un pedido, lo que diga `cobrarAlEntregar`.
  if (esRuta.value) return 'Ya cobraste en cada entrega'
  if (esPedido.value && pedido.value) {
    const c = pedido.value.cobrarAlEntregar
    return c > 0 ? `Cobra ${dinero(c)} en efectivo` : 'No cobras: el cliente ya pagó por transferencia'
  }
  const valor = valorDe(s.value)
  if (esCompras.value) {
    const c = dinero(totalCompras.value)
    if (valor == null) return `Cobra compras ${c} + el precio acordado`
    const como = s.value.formaPago === 'directo' ? ' en efectivo o por transferencia' : ''
    return `Cobra compras ${c} + servicio ${dinero(valor)} = ${dinero(totalCompras.value + valor)}${como}`
  }
  const aQuien = s.value.paquete ? ` a ${NOMBRE_PAGA[s.value.paquete.paga].toLowerCase()}` : ''
  if (valor == null) return `Cobra el precio acordado${aQuien}`
  const como = { efectivo: 'en efectivo', transferencia: 'por transferencia', directo: 'en efectivo o por transferencia' }
  return `Cobra ${dinero(valor)}${aQuien} ${como[s.value.formaPago]}`
})
/** Nunca se finaliza el traslado de un niño sin la foto de la entrega (CU-34). */
const puedeFinalizar = computed(() => !!puede.value?.finalizar && (!esNino.value || !!s.value?.fotoEntrega))
const verFotoEntrega = computed(
  () => !s.value?.fotoEntrega && (!!pv6.value?.fotoEntrega || (esNino.value && !!puede.value?.finalizar)),
)
const textoFinalizar = computed(() => (esPersonas.value ? 'Finalizar viaje' : esRuta.value ? 'Finalizar ruta' : 'Cobrar y finalizar'))
async function finalizar() {
  const nv = await hacer('finalizar', () => api.servicios.finalizar(id))
  if (!nv) return
  hojaCobro.value = false
  estadoPrevio = nv.servicio.estado
  v.value = nv
  sonar(1318, 200)
  toasts.exito('Servicio finalizado')
  volverAlCerrarCalificacion = true
  calificando.value = true
}
function alTerminarCalificacion() {
  calificando.value = false
}
watch(calificando, (abierto) => {
  if (!abierto && volverAlCerrarCalificacion) salir()
})

// CU-67: cancelar servicio aceptado
const hojaCancelar = ref(false)
const comproAlgo = computed(() => esCompras.value && !!s.value?.listaCompras?.some((i) => i.comprado && !i.noHabia))
async function cancelarServicio() {
  const ok = await hacer('cancelar', () => api.servicios.cancelarComoPrestador(id, 'otro'))
  if (ok === undefined) return
  hojaCancelar.value = false
  salir('Cancelaste el servicio')
}

// Acarreo del Diseño 2: se retira sin castigo mientras acuerdan el precio
const hojaRetirarse = ref(false)
async function retirarse() {
  const ok = await hacer('retirarse', async () => {
    await api.servicios.retirarse(id)
    return true
  })
  if (ok === undefined) return
  hojaRetirarse.value = false
  salir('Listo, buscamos otro conductor para este acarreo')
}

// ---------- V6 ----------
// CU-65 / CU-45: factura o recibo
const hojaComprobante = ref(false)
const totalComprobante = computed(() =>
  esPago.value ? (s.value?.pago?.valor ?? 0) : (v.value?.compras?.total ?? 0),
)
const bloqueoTope = computed(
  () => esCompras.value && !!v.value?.compras?.pasaTope && !s.value?.transferenciaAcordada,
)
function abrirComprobante() {
  if (bloqueoTope.value) {
    toasts.error(`Pasa de ${dinero(CONFIG.adelantoMaximo)}: primero acuerden la transferencia`)
    return
  }
  hojaComprobante.value = true
}
function alSubirComprobante(nv: VistaServicio) {
  v.value = nv
  vibrar(60)
  toasts.exito(esPago.value ? 'Recibo enviado. Vuelve con el cliente' : 'Factura enviada. Lleva las compras')
}

// CU-34: foto de la entrega del niño
const hojaFoto = ref(false)
const fotoEntrega = ref<string | undefined>()
function abrirFoto() {
  fotoEntrega.value = undefined
  hojaNadieRecibe.value = false
  hojaFoto.value = true
}
async function enviarFotoEntrega() {
  const foto = fotoEntrega.value
  if (!foto) {
    toasts.error('Toma la foto de la entrega')
    return
  }
  const nv = await hacer('foto', () => api.servicios.subirFotoEntrega(id, foto))
  if (!nv) return
  hojaFoto.value = false
  v.value = nv
  toasts.exito('Foto enviada a quien lo envió')
}

// CU-34 1a: nadie recibe al niño
const hojaNadieRecibe = ref(false)
async function devolverNino() {
  const nv = await hacer('devolver', () => api.servicios.devolverNino(id))
  if (!nv) return
  hojaNadieRecibe.value = false
  v.value = nv
  toasts.mostrar('Vuelve con el niño a quien lo envió')
}

// CU-45: paso actual del pago
const pasoPago = computed(() => {
  const x = s.value
  if (!x || x.estado === 'en_camino_recoger') return 1
  if (!x.comprobante) return pv6.value?.subirComprobante ? 3 : 2
  return x.entregaValidadaEn ? 5 : 4
})

function abrirMapas() {
  if (lugarEtapa.value) abrirEnMapas(lugarEtapa.value.punto)
}
const irChat = () => router.push({ name: 'chat', params: { id } })
const irLlamada = () => router.push({ name: 'llamada', params: { id } })
const irInicio = () => salir()

// ---------- estado final ----------
const FINAL = {
  finalizado: { icono: CircleCheck, color: 'bg-emerald-50 text-exito', titulo: 'Servicio finalizado' },
  cancelado: { icono: CircleX, color: 'bg-stone-100 text-stone-500', titulo: 'Servicio cancelado' },
  archivado: { icono: FileWarning, color: 'bg-rose-50 text-peligro', titulo: 'Reportado' },
} as const
/** V8: queja contra el cliente (p. ej. no pagó, CU-26 2a). */
const irQueja = () => router.push({ name: 'queja-nueva', query: { servicio: id } })

const infoFinal = computed(() => (s.value && final.value ? FINAL[s.value.estado as keyof typeof FINAL] : null))
const textoFinal = computed(() => {
  const x = s.value
  if (!x) return ''
  if (x.estado === 'archivado') return 'Atención al cliente se comunicará. No prestes el servicio.'
  if (x.estado === 'cancelado') {
    if (x.canceladoPor === 'cliente') return 'El cliente canceló el servicio.'
    if (x.canceladoPor === 'prestador') return 'Cancelaste el servicio.'
    return 'El servicio se canceló.'
  }
  return 'El chat se cerró y ya no ves los datos del cliente.'
})
</script>

<template>
  <!-- Cargando -->
  <main v-if="cargando && !v" class="pt-seguro flex flex-col gap-3 p-4" aria-busy="true">
    <UiSkeleton alto="16rem" />
    <UiSkeleton alto="5rem" />
    <UiSkeleton alto="8rem" />
  </main>

  <!-- Error de carga -->
  <main v-else-if="error && !v" class="pt-seguro flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center" role="alert">
    <p class="text-peligro">{{ error }}</p>
    <UiButton variante="secundario" @click="reintentar">Reintentar</UiButton>
    <UiButton variante="fantasma" @click="irInicio">Volver al inicio</UiButton>
  </main>

  <!-- Ya no está disponible -->
  <main v-else-if="!v || !s" class="pt-seguro flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
    <div class="flex size-20 items-center justify-center rounded-full bg-stone-100 text-stone-500"><CircleX class="size-10" /></div>
    <h1 class="text-xl font-bold">Este servicio ya no está disponible</h1>
    <UiButton bloque @click="irInicio">Volver al inicio</UiButton>
  </main>

  <!-- Estados finales: sin datos del cliente (RN-23) ni chat (RN-21) -->
  <main v-else-if="final && infoFinal" class="pt-seguro flex min-h-dvh flex-col p-5">
    <div class="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <div class="flex size-24 items-center justify-center rounded-full" :class="infoFinal.color">
        <component :is="infoFinal.icono" class="size-12" aria-hidden="true" />
      </div>
      <h1 class="text-2xl font-extrabold">{{ infoFinal.titulo }}</h1>
      <p class="text-stone-600">{{ textoFinal }}</p>

      <div class="tarjeta mt-4 flex w-full flex-col gap-2 p-4 text-left">
        <p class="font-bold"><span aria-hidden="true">{{ emojiDe(clase ?? s) }}</span> {{ nombreDe(clase ?? s) }}</p>
        <p class="text-sm text-stone-500">{{ fechaHora(s.finalizadoEn ?? s.creadoEn) }}</p>
        <p class="text-sm"><b class="text-exito">A</b> {{ s.origen.texto }}</p>
        <p class="text-sm"><b class="text-peligro">B</b> {{ s.destino.texto }}</p>
        <p v-if="esCompras && totalCompras > 0" class="flex justify-between text-sm">
          <span class="text-stone-500">Compras</span><b class="tabular-nums">{{ dinero(totalCompras) }}</b>
        </p>
        <div class="mt-1 flex items-center justify-between border-t border-stone-100 pt-2">
          <span class="text-sm text-stone-500">{{ NOMBRE_PAGO[s.formaPago] }}</span>
          <span class="text-lg font-extrabold">{{ textoValor(s) }}</span>
        </div>
      </div>

      <!-- V8: chat reabierto por un reclamo (CU-31) y caso en atención (CU-61) -->
      <div v-if="v.chatReabierto" class="flex w-full flex-col gap-3 rounded-2xl bg-sky-50 p-4 text-left text-sky-900 ring-1 ring-sky-200" role="status">
        <p class="flex items-start gap-2 text-sm">
          <MessageCircle class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <span><b>Atención al cliente reabrió el chat</b> de este servicio por un reclamo.</span>
        </p>
        <UiButton tamano="md" variante="secundario" bloque @click="irChat">Ir al chat</UiButton>
      </div>
      <TarjetaCaso v-if="v.caso" :caso="v.caso" class="w-full text-left" />
    </div>
    <div class="pb-seguro flex flex-col gap-2 pt-4">
      <UiButton v-if="puede?.calificar && !calificando" bloque variante="secundario" @click="calificando = true">Calificar al cliente</UiButton>
      <UiButton v-if="v.puedeV8?.quejarse" bloque tamano="md" variante="fantasma" @click="irQueja">
        <MessageSquareWarning class="size-5" aria-hidden="true" />Presentar queja contra el cliente
      </UiButton>
      <UiButton bloque @click="irInicio">Volver al inicio</UiButton>
    </div>
  </main>

  <!-- Servicio en curso -->
  <main v-else class="flex min-h-dvh flex-col">
    <!-- Mapa con banner de etapa -->
    <div class="relative h-[42dvh] min-h-64 shrink-0">
      <UiMap v-if="posicion" :centro="posicion" :marcadores="marcadores" :ruta="ruta" encuadrar :zoom="15" />
      <div class="pt-seguro pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start gap-2 p-3">
        <button
          class="pointer-events-auto flex size-11 shrink-0 items-center justify-center rounded-full bg-white shadow-tarjeta"
          aria-label="Volver al inicio"
          @click="router.push({ name: 'p-inicio' })"
        >
          <ChevronLeft class="size-6" />
        </button>
        <div class="pointer-events-auto min-w-0 flex-1 rounded-2xl bg-tinta px-4 py-2.5 text-white shadow-tarjeta" role="status">
          <p class="text-xs text-stone-300">{{ NOMBRE_ESTADO[s.estado] }}</p>
          <p class="text-lg leading-tight font-extrabold">{{ banner }}</p>
        </div>
      </div>
    </div>

    <div class="-mt-5 flex flex-1 flex-col gap-3 rounded-t-3xl bg-stone-50 px-4 pt-4 relative z-10 pb-40">
      <!-- CU-64: emergencia en traslados -->
      <BotonEmergencia v-if="pv6?.emergencia" :servicio-id="id" />

      <!-- Cliente y contacto -->
      <div v-if="v.cliente" class="tarjeta p-4">
        <div class="flex items-center gap-3">
          <UiAvatar :nombre="v.cliente.nombre" :foto="v.cliente.foto" :tamano="52" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-lg font-bold">{{ nombreCorto(v.cliente.nombre) }}</p>
            <div class="flex flex-wrap items-center gap-2">
              <UiRating :valor="v.cliente.calificacion" />
              <UiBadge v-if="v.cliente.verificado" tono="exito"><BadgeCheck class="size-3.5" aria-hidden="true" />Verificado</UiBadge>
            </div>
          </div>
        </div>
        <div class="mt-3 grid gap-2" :class="incierto ? 'grid-cols-2' : 'grid-cols-3'">
          <button v-if="!incierto" class="flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl bg-stone-100 text-xs font-semibold active:bg-stone-200" @click="abrirMapas">
            <Navigation class="size-5" aria-hidden="true" />Abrir en mapas
          </button>
          <button
            class="relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl bg-stone-100 text-xs font-semibold active:bg-stone-200 disabled:opacity-40"
            :disabled="!v.chatVisible || !puede?.chatear"
            @click="irChat"
          >
            <MessageCircle class="size-5" aria-hidden="true" />Chat
            <span
              v-if="v.mensajesSinLeer > 0"
              class="absolute top-1.5 right-3 min-w-5 rounded-full bg-peligro px-1.5 text-[11px] leading-5 text-white"
              :aria-label="`${v.mensajesSinLeer} sin leer`"
            >{{ v.mensajesSinLeer }}</span>
          </button>
          <button
            class="flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl bg-stone-100 text-xs font-semibold active:bg-stone-200 disabled:opacity-40"
            :disabled="!puede?.llamar"
            @click="irLlamada"
          >
            <Phone class="size-5" aria-hidden="true" />Llamar
          </button>
        </div>
      </div>

      <!-- CU-19: registrar el precio acordado -->
      <div v-if="esperandoPrecio" class="flex items-center gap-3 rounded-tarjeta bg-amber-50 p-4 ring-1 ring-amber-200" role="status">
        <Clock class="size-6 shrink-0 text-alerta" aria-hidden="true" />
        <p class="font-semibold text-amber-900">Esperando que el cliente acepte {{ dinero(s.precioPropuesto!) }}</p>
      </div>
      <form v-else-if="puede?.proponerPrecio" class="tarjeta flex flex-col gap-3 p-4" @submit.prevent="enviarPrecio">
        <label for="precio" class="font-bold">{{ s.tarifaBase ? '¿El viaje es más largo? Propón otro precio' : 'Registra el precio que acordaron en el chat' }}</label>
        <p v-if="s.tarifaBase" class="-mt-2 text-sm text-stone-500">
          {{ s.sinAcuerdoBase ? 'El cliente no aceptó el cambio: sigue la tarifa base. Puedes proponer otro valor o cancelar sin castigo.' : `Hoy cobras la tarifa base de ${textoValor(s)}. Acuérdenlo antes de ${s.preferenciasCompra ? 'empezar a comprar' : 'salir'}.` }}
        </p>
        <div class="flex items-center gap-2 rounded-2xl bg-stone-50 px-4 ring-1 ring-stone-200 focus-within:ring-2 focus-within:ring-marca-500">
          <span class="text-2xl font-extrabold text-stone-400">$</span>
          <input
            id="precio"
            :value="precioTexto"
            inputmode="numeric"
            autocomplete="off"
            placeholder="0"
            class="min-h-14 w-full min-w-0 bg-transparent text-2xl font-extrabold tabular-nums outline-none"
            @input="alEscribirPrecio"
          />
        </div>
        <UiButton tipo="submit" bloque :cargando="procesando === 'precio'" :deshabilitado="precioValor < PRECIO_MINIMO">Enviar precio</UiButton>
        <button type="button" class="min-h-11 text-sm font-semibold text-marca-700" @click="irChat">Abrir el chat</button>
      </form>

      <!-- RN-31: espera tras "Llegué" -->
      <!-- CU-34 1a: nadie recibe al niño -->
      <div v-if="ninoSinRecibir" class="flex flex-col gap-2 rounded-tarjeta bg-rose-50 p-4 ring-1 ring-rose-200" role="alert">
        <p class="text-lg font-extrabold text-rose-900">Nadie lo recibió</p>
        <p class="font-semibold text-rose-900">Nunca lo dejes solo.</p>
        <UiButton bloque variante="peligro" @click="hojaNadieRecibe = true">Ver qué hacer</UiButton>
      </div>

      <div v-else-if="mostrarEspera && esperaRestante != null" class="tarjeta flex items-center gap-4 p-4">
        <UiAnillo
          :progreso="Math.max(0, esperaRestante) / CONFIG.tiempos.esperaNoShowMs"
          :tamano="76"
          :grosor="7"
          :tono="esperaCumplida ? 'alerta' : 'marca'"
        >
          <span class="text-sm font-extrabold tabular-nums">{{ mmss(Math.max(0, esperaRestante)) }}</span>
        </UiAnillo>
        <div class="min-w-0 flex-1">
          <template v-if="!esperaCumplida">
            <p class="font-bold">{{ esNino && enEntrega ? 'Esperando a quien recibe al niño' : 'Esperando a que salgan' }}</p>
            <p class="text-sm text-stone-500">Ya le avisamos al cliente. Si nadie aparece en 3 min, podrás cancelar sin penalidad.</p>
          </template>
          <template v-else>
            <p class="font-bold">Nadie ha aparecido</p>
            <button class="mt-1 min-h-11 text-sm font-bold text-peligro underline" @click="hojaNoShow = true">Cancelar sin penalidad</button>
          </template>
        </div>
      </div>

      <div v-if="enDiligencia" class="tarjeta flex items-center gap-4 p-4" role="status">
        <span class="flex size-14 shrink-0 items-center justify-center rounded-full bg-marca-50 text-marca-700">
          <component :is="esPago ? Receipt : ShoppingCart" class="size-7" aria-hidden="true" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="font-bold">{{ esPago ? 'Haz el pago' : 'Haz las compras' }}</p>
          <p class="text-sm text-stone-500">
            {{ esPago ? 'Paga y sube la foto del recibo.' : s.listaCompras?.length ? 'Marca cada producto con su precio y sube la foto de la factura.' : 'Compra lo que te pidieron y sube la foto de la factura.' }}
          </p>
        </div>
      </div>

      <!-- V7: servicio programado (CU-40, CU-71) -->
      <div v-if="s.estado === 'programado'" class="tarjeta flex items-center gap-4 p-4" role="status">
        <div class="flex size-14 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-700">
          <Clock class="size-7" aria-hidden="true" />
        </div>
        <div class="min-w-0 flex-1">
          <p class="text-sm text-stone-500">Hora de salida</p>
          <p class="text-xl font-extrabold">{{ s.programadoPara != null ? hora(s.programadoPara) : 'Por confirmar' }}</p>
          <p v-if="salidaRestante != null" class="text-sm font-semibold text-sky-800 tabular-nums">
            {{ salidaRestante > 0 ? `Faltan ${salidaRestante < 3_600_000 ? mmss(salidaRestante) : horasMinutos(salidaRestante)}` : 'Ya es hora de salir' }}
          </p>
        </div>
      </div>

      <!-- V7: pedido a negocio (CU-40) -->
      <div v-if="esPedido && (pedido || adelanto > 0)" class="tarjeta flex flex-col gap-3 p-4">
        <div v-if="pedido" class="flex items-center gap-3">
          <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-xl" aria-hidden="true">{{ pedido.negocio.emoji }}</span>
          <div class="min-w-0 flex-1">
            <p class="truncate font-bold">{{ pedido.negocio.nombre }}</p>
            <p class="text-sm text-stone-500">{{ NOMBRE_FORMA_PAGO_PEDIDO[pedido.formaPago]?.titulo }}</p>
          </div>
          <Store class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
        </div>
        <ul v-if="pedido?.items.length" class="flex flex-col gap-1 rounded-2xl bg-stone-50 p-3 text-sm">
          <li v-for="(it, i) in pedido.items" :key="i" class="flex gap-2">
            <b class="shrink-0 tabular-nums">{{ it.cantidad }}×</b><span class="min-w-0 flex-1 break-words">{{ it.nombre }}</span>
          </li>
        </ul>
        <!-- Recordatorio del adelanto (contraentrega) y aviso RN-41 -->
        <div
          v-if="adelanto > 0 && s.estado !== 'en_camino_entregar'"
          class="flex items-start gap-3 rounded-2xl p-3 ring-1"
          :class="adelantoTope ? 'bg-rose-50 text-rose-900 ring-rose-200' : 'bg-amber-50 text-amber-900 ring-amber-200'"
          :role="adelantoTope ? 'alert' : undefined"
        >
          <component :is="adelantoTope ? TriangleAlert : Wallet" class="size-5 shrink-0" aria-hidden="true" />
          <p class="min-w-0 flex-1 text-sm">
            Paga <b>{{ dinero(adelanto) }}</b> en el negocio con tu dinero.
            <template v-if="adelantoTope"><br /><b>Pasa de {{ dinero(CONFIG.adelantoMaximo) }}: acuérdalo con el negocio.</b></template>
          </p>
        </div>
        <p v-if="pedido && !esRuta" class="rounded-2xl px-3 py-2 text-sm font-semibold" :class="pedido.cobrarAlEntregar > 0 ? 'bg-emerald-50 text-emerald-900' : 'bg-stone-100 text-stone-700'">
          <template v-if="pedido.cobrarAlEntregar > 0">Al entregar cobra {{ dinero(pedido.cobrarAlEntregar) }} en efectivo</template>
          <template v-else>El cliente ya pagó por transferencia: no cobras al entregar</template>
        </p>
        <p v-if="etapa === 'recogida'" class="flex items-center gap-2 text-sm font-semibold text-marca-800">
          <KeyRound class="size-4 shrink-0" aria-hidden="true" />Pídele el código al negocio
        </p>
      </div>

      <!-- V7: paradas de la ruta compartida (CU-71) -->
      <section v-if="esRuta" class="tarjeta flex flex-col gap-3 p-4" aria-labelledby="titulo-paradas">
        <div class="flex items-center justify-between gap-2">
          <h2 id="titulo-paradas" class="font-bold">Entregas</h2>
          <UiBadge :tono="todasEntregadas ? 'exito' : 'marca'">
            {{ todasEntregadas ? `${totalParadas} de ${totalParadas} entregadas` : `Entrega ${progresoRuta}` }}
          </UiBadge>
        </div>
        <div class="h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" :aria-valuenow="entregadas" aria-valuemin="0" :aria-valuemax="totalParadas" :aria-label="`${entregadas} de ${totalParadas} entregadas`">
          <div class="h-full rounded-full bg-exito transition-all" :style="{ width: `${(entregadas / Math.max(1, totalParadas)) * 100}%` }" />
        </div>
        <ol class="flex flex-col gap-2">
          <li
            v-for="(e, i) in paradas"
            :key="e.pedidoId || i"
            class="flex items-start gap-3 rounded-2xl p-2"
            :class="i === idxParada && !e.entregadaEn ? 'bg-marca-50 ring-1 ring-marca-200' : ''"
            :aria-current="i === idxParada && !e.entregadaEn ? 'step' : undefined"
          >
            <span
              class="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold"
              :class="e.entregadaEn ? 'bg-exito text-white' : i === idxParada ? 'bg-marca-500 text-white' : 'bg-stone-200 text-stone-600'"
            >
              <Check v-if="e.entregadaEn" class="size-4" aria-label="Entregada" />
              <template v-else>{{ i + 1 }}</template>
            </span>
            <div class="min-w-0 flex-1">
              <p class="font-semibold break-words" :class="e.entregadaEn ? 'text-stone-500' : ''">{{ e.destino.texto }}</p>
              <p class="text-xs text-stone-500">
                <template v-if="e.nombreCliente">{{ nombreCorto(e.nombreCliente) }} · </template>
                <template v-if="e.entregadaEn">Entregada {{ hora(e.entregadaEn) }}</template>
                <template v-else-if="i === idxParada && e.llegadaEn">Llegaste · pide el código</template>
                <template v-else-if="i === idxParada">Siguiente</template>
                <template v-else>Pendiente</template>
                <template v-if="cobroParada(e) != null && !e.entregadaEn"> · cobra {{ dinero(cobroParada(e)!) }}</template>
              </p>
            </div>
          </li>
        </ol>
        <p v-if="todasEntregadas" class="rounded-2xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">Entregaste todo. Ya puedes finalizar la ruta.</p>
      </section>

      <!-- V6: lo propio de cada servicio -->
      <ListaCompras v-if="esCompras && s.listaCompras?.length" :vista="v" @actualizado="v = $event" @chat="irChat" />
      <PasosPago v-if="esPago && s.pago" :pago="s.pago" :paso="pasoPago" :recibo="s.comprobante?.foto" />
      <TarjetaCarga v-if="esAcarreo && s.carga" :carga="s.carga" />
      <div v-if="esCompras && s.comprobante" class="tarjeta flex items-center gap-3 p-3">
        <img :src="s.comprobante.foto" alt="Factura" class="size-16 shrink-0 rounded-xl object-cover" />
        <p class="min-w-0 flex-1 text-sm">Factura enviada<br /><b class="text-lg tabular-nums">{{ dinero(s.comprobante.total) }}</b></p>
      </div>
      <div v-if="s.fotoEntrega" class="tarjeta flex items-center gap-3 p-3">
        <img :src="s.fotoEntrega" alt="Foto de la entrega" class="size-16 shrink-0 rounded-xl object-cover" />
        <p class="min-w-0 flex-1 text-sm font-semibold">Foto de la entrega enviada</p>
      </div>

      <!-- Detalle del servicio -->
      <div class="tarjeta flex flex-col gap-3 p-4">
        <div class="flex items-center justify-between gap-2">
          <p class="font-bold"><span aria-hidden="true">{{ emojiDe(clase ?? s) }}</span> {{ nombreDe(clase ?? s) }}</p>
          <UiBadge v-if="s.fueraDelPueblo" tono="alerta">Fuera del pueblo</UiBadge>
        </div>
        <div class="flex items-start gap-3 rounded-2xl p-2" :class="vaAlOrigen && 'bg-marca-50'">
          <span class="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-exito text-sm font-bold text-white">A</span>
          <div class="min-w-0 flex-1">
            <p class="text-xs text-stone-500">{{ puntos.a }}</p>
            <p class="font-semibold break-words">{{ s.origen.texto }}</p>
            <UiBadge v-if="s.origen.sinPunto" tono="alerta" class="mt-1">No está en el mapa: sigue la referencia</UiBadge>
            <VerReferencia :referencia="s.origen.referencia" titulo="Punto de recogida" class="mt-2" />
          </div>
        </div>
        <div class="flex items-start gap-3 rounded-2xl p-2" :class="!vaAlOrigen && 'bg-marca-50'">
          <span class="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-peligro text-sm font-bold text-white">B</span>
          <div class="min-w-0 flex-1">
            <p class="text-xs text-stone-500">{{ esRuta ? (paradaActual ? `Entrega ${progresoRuta}` : puntos.b) : puntos.b }}</p>
            <p class="font-semibold break-words">{{ paradaActual?.destino.texto ?? s.destino.texto }}</p>
            <p v-if="s.destinoPorDefinir && !esPago" class="text-sm text-stone-600">{{ esNino ? 'El niño te dice a dónde va. Si hay dudas, llama a quien lo envió.' : esAcarreo ? 'Pregúntale al cliente dónde se descarga.' : 'Pregúntale al pasajero a dónde va.' }}</p>
            <UiBadge v-if="s.destino.sinPunto" tono="alerta" class="mt-1">No está en el mapa: sigue la referencia</UiBadge>
            <VerReferencia :referencia="s.destino.referencia" titulo="Destino" class="mt-2" />
          </div>
        </div>
        <p v-if="s.devolucion" class="rounded-2xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">Devuelves al niño al punto A, con quien lo envió.</p>
        <p v-if="s.descripcion && !s.carga" class="text-sm">
          <span class="text-stone-500">{{ esPersonas ? 'Detalle: ' : esPago ? 'Qué se paga: ' : 'Qué se lleva: ' }}</span>{{ s.descripcion }}
        </p>
        <p v-if="s.viajero?.quien === 'otra'" class="text-sm"><span class="text-stone-500">Viaja: </span><b>{{ textoViajero(s.viajero) }}</b></p>
        <p v-if="s.moto" class="text-sm"><span class="text-stone-500">Prefiere: </span><b>{{ NOMBRE_MOTO[s.moto] }}</b></p>
        <VerReferencia v-if="s.viajero" :referencia="s.viajero.referencia" :titulo="esNino ? 'Sobre el niño' : 'Sobre quien viaja'" />
        <p v-if="s.paquete && !s.descripcion" class="text-sm text-stone-600">El cliente no dijo qué se lleva. Pregúntale por el chat.</p>
        <VerReferencia v-if="s.paquete" :referencia="s.paquete.referencia" titulo="El paquete" />
        <p v-if="s.paquete" class="text-sm"><span class="text-stone-500">Le cobras a: </span><b>{{ NOMBRE_PAGA[s.paquete.paga] }}</b></p>
        <p v-if="s.recibe" class="text-sm"><span class="text-stone-500">Lo recibe: </span><b>{{ s.recibe.nombre }}</b></p>
        <p v-if="s.notas" class="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900"><b>Notas: </b>{{ s.notas }}</p>
        <div class="flex items-center justify-between border-t border-stone-100 pt-3">
          <span v-if="esPedido" class="text-sm text-stone-600">{{ esRuta ? 'Domicilios de la ruta' : 'Domicilio' }}</span>
          <span v-else class="flex items-center gap-2 text-sm text-stone-600">
            <component :is="s.formaPago === 'transferencia' ? Landmark : Banknote" class="size-5" aria-hidden="true" />{{ NOMBRE_PAGO[s.formaPago] }}
          </span>
          <span class="text-xl font-extrabold">{{ textoValor(s) }}</span>
        </div>
      </div>

      <!-- Acarreo del Diseño 2: después de hablar con el cliente, decide si lo toma -->
      <UiButton v-if="pv6?.retirarse" bloque variante="secundario" @click="hojaRetirarse = true">No lo puedo hacer</UiButton>
      <button
        v-else-if="puede?.cancelar"
        class="mx-auto min-h-11 px-4 text-sm font-semibold text-stone-500 underline"
        @click="hojaCancelar = true"
      >
        Cancelar servicio
      </button>
    </div>

    <!-- Acción principal, siempre a mano -->
    <div
      v-if="puedeFinalizar || verFotoEntrega || pv6?.subirComprobante || (puede?.validarCodigo && etapa) || puede?.marcarLlegada"
      class="pb-seguro fixed inset-x-0 bottom-0 z-40"
    >
      <div class="contenedor-movil flex flex-col gap-2 border-t border-stone-200 bg-white/95 px-4 pt-3 backdrop-blur">
        <UiButton v-if="puedeFinalizar" bloque class="min-h-16 text-lg" @click="hojaCobro = true">
          <Banknote class="size-6" aria-hidden="true" />{{ textoFinalizar }}
        </UiButton>
        <UiButton v-else-if="verFotoEntrega" bloque class="min-h-16 text-lg" @click="abrirFoto">
          <Camera class="size-6" aria-hidden="true" />Tomar foto de la entrega
        </UiButton>
        <template v-else-if="pv6?.subirComprobante">
          <UiButton bloque class="min-h-16 text-lg" @click="abrirComprobante">
            <Receipt class="size-6" aria-hidden="true" />{{ esPago ? 'Subir recibo' : 'Subir factura' }}
          </UiButton>
          <UiButton v-if="puede?.marcarLlegada" bloque tamano="md" variante="fantasma" :cargando="procesando === 'llegada'" @click="marcarLlegada">
            Avisar que llegué
          </UiButton>
        </template>
        <template v-else-if="puede?.validarCodigo && etapa">
          <p v-if="esPedido && etapa === 'recogida'" class="text-center text-sm font-semibold text-marca-800">Pídele el código al negocio</p>
          <UiButton bloque class="min-h-16 text-lg" @click="abrirCodigo">
            <KeyRound class="size-6" aria-hidden="true" />{{ textoBotonCodigo }}
          </UiButton>
          <UiButton bloque tamano="md" variante="fantasma" @click="abrirFaltaCodigo">No me dieron el código</UiButton>
        </template>
        <UiButton v-else-if="puede?.marcarLlegada" bloque class="min-h-16 text-lg" :cargando="procesando === 'llegada'" @click="marcarLlegada">
          <MapPin class="size-6" aria-hidden="true" />{{ esRuta && enEntrega && paradaActual ? `Llegué a la entrega ${idxParada + 1}` : 'Llegué' }}
        </UiButton>
      </div>
    </div>
  </main>

  <!-- CU-24: código -->
  <UiBottomSheet v-model="hojaCodigo" :titulo="etiquetaCodigo" :sin-cerrar="validando || codigoOk">
    <TecladoCodigo
      v-model="codigo"
      :etiqueta="etiquetaCodigo"
      :longitud="CONFIG.codigoServicioLongitud"
      :error="errorCodigo"
      :cargando="validando"
      :exito="codigoOk"
      :texto-exito="textoExito"
      @completo="validar"
    />
    <button v-if="!codigoOk" class="mt-3 min-h-11 w-full text-sm font-semibold text-peligro" @click="abrirFaltaCodigo">
      No me dieron el código
    </button>
  </UiBottomSheet>

  <!-- CU-25 -->
  <UiBottomSheet v-model="hojaFaltaCodigo" titulo="¿No te dieron el código?">
    <div class="flex items-start gap-3 rounded-2xl bg-rose-50 p-4 text-rose-900">
      <Hand class="size-6 shrink-0" aria-hidden="true" />
      <p><b>No prestes el servicio.</b> Lo reportamos y atención al cliente se comunicará.</p>
    </div>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque variante="peligro" :cargando="procesando === 'falta'" @click="reportarFaltaCodigo">Reportar falta de código</UiButton>
      <UiButton bloque variante="fantasma" @click="hojaFaltaCodigo = false">Volver</UiButton>
    </div>
  </UiBottomSheet>

  <!-- RN-31 -->
  <UiBottomSheet v-model="hojaNoShow" titulo="Nadie ha aparecido">
    <p class="text-stone-700">Ya esperaste 3 minutos. Puedes seguir esperando o cancelar sin rechazo ni retardo.</p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque @click="seguirEsperando">Seguir esperando</UiButton>
      <UiButton v-if="!esRuta || puede?.cancelarPorNoShow" bloque variante="peligro" :cargando="procesando === 'noshow'" @click="cancelarPorNoShow">Cancelar sin penalidad</UiButton>
      <p v-else class="text-center text-sm text-stone-500">Es una ruta con más entregas: llama o escribe al cliente antes de seguir.</p>
    </div>
  </UiBottomSheet>

  <!-- CU-26 -->
  <UiBottomSheet v-model="hojaCobro" titulo="Cobrar y finalizar">
    <div class="flex flex-col items-center gap-2 rounded-2xl bg-emerald-50 p-5 text-center text-emerald-900">
      <component :is="s?.formaPago === 'transferencia' ? Landmark : Banknote" class="size-8" aria-hidden="true" />
      <p class="text-xl font-extrabold">{{ textoCobro }}</p>
      <p v-if="esPedido && adelanto > 0 && !esRuta" class="text-sm">Incluye los {{ dinero(adelanto) }} que adelantaste en el negocio.</p>
      <p v-if="s && valorDe(s) == null && !esPedido" class="text-sm">Pago en {{ NOMBRE_PAGO[s.formaPago].toLowerCase() }}</p>
      <p v-if="esCompras && s?.transferenciaAcordada" class="text-sm">Descuenta lo que ya te transfirió.</p>
    </div>
    <p class="mt-3 text-sm text-stone-500">Finaliza solo cuando hayas recibido el pago.</p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque class="min-h-16 text-lg" :cargando="procesando === 'finalizar'" @click="finalizar">
        {{ esPersonas ? 'Finalizar viaje' : 'Finalizar servicio' }}
      </UiButton>
      <UiButton bloque variante="fantasma" @click="hojaCobro = false">Todavía no</UiButton>
    </div>
  </UiBottomSheet>

  <!-- CU-67 -->
  <UiBottomSheet v-model="hojaCancelar" titulo="¿Cancelar el servicio?">
    <p v-if="s?.fueraDelPueblo" class="rounded-2xl bg-sky-50 p-4 text-sky-900">
      Es fuera del pueblo: <b>no cuenta como rechazo</b> ni se registra queja.
    </p>
    <p v-else-if="s?.sinAcuerdoBase" class="rounded-2xl bg-sky-50 p-4 text-sky-900">
      No hubo acuerdo de precio: <b>no cuenta como rechazo</b> ni se registra queja.
    </p>
    <p v-else class="rounded-2xl bg-rose-50 p-4 text-rose-900">
      <b>Cuenta como rechazo y se registra una queja</b> en tu contra. El servicio buscará otro prestador.
    </p>
    <p v-if="comproAlgo" class="mt-3 rounded-2xl bg-amber-50 p-4 text-amber-900">
      <b>Ya marcaste compras{{ totalCompras > 0 ? ` por ${dinero(totalCompras)}` : '' }}.</b> Si cancelas, comunícate con atención al cliente para resolverlo.
    </p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque @click="hojaCancelar = false">Seguir con el servicio</UiButton>
      <UiButton bloque variante="peligro" :cargando="procesando === 'cancelar'" @click="cancelarServicio">Sí, cancelar</UiButton>
    </div>
  </UiBottomSheet>

  <UiBottomSheet v-model="hojaRetirarse" titulo="¿No puedes hacer este acarreo?">
    <p class="rounded-2xl bg-sky-50 p-4 text-sky-900"><b>No cuenta como rechazo</b> ni se registra queja. Le avisamos al cliente y buscamos otro conductor.</p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque @click="hojaRetirarse = false">Seguir hablando</UiButton>
      <UiButton bloque variante="peligro" :cargando="procesando === 'retirarse'" @click="retirarse">Sí, no lo tomo</UiButton>
    </div>
  </UiBottomSheet>

  <!-- CU-65 / CU-45 -->
  <HojaComprobante
    v-model="hojaComprobante"
    :servicio-id="id"
    :clase="esPago ? 'recibo' : 'factura'"
    :total-inicial="totalComprobante"
    @listo="alSubirComprobante"
  />

  <!-- CU-34: foto de la entrega del niño -->
  <UiBottomSheet v-model="hojaFoto" titulo="Foto de la entrega" :sin-cerrar="procesando === 'foto'">
    <div class="flex flex-col gap-4">
      <UiPhotoPicker v-model="fotoEntrega" etiqueta="Foto del niño con quien lo recibe" ayuda="Se la enviamos por el chat a quien lo envió" />
      <UiButton bloque class="min-h-16 text-lg" :cargando="procesando === 'foto'" :deshabilitado="!fotoEntrega" @click="enviarFotoEntrega">
        Enviar foto
      </UiButton>
    </div>
  </UiBottomSheet>

  <!-- CU-34 1a: nadie recibe al niño -->
  <UiBottomSheet v-model="hojaNadieRecibe" titulo="Nadie lo recibió">
    <p class="rounded-2xl bg-rose-50 p-4 font-bold text-rose-900">Nunca lo dejes solo.</p>
    <p class="mt-3 text-stone-700">Habla con quien lo envió: pueden llamar a un familiar o escribir a atención al cliente. Si no se resuelve, devuélvelo.</p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque variante="secundario" :deshabilitado="!v?.chatVisible" @click="irChat">
        <MessageCircle class="size-5" aria-hidden="true" />Escribir a quien lo envió
      </UiButton>
      <UiButton bloque variante="secundario" :deshabilitado="!puede?.llamar" @click="irLlamada">
        <Phone class="size-5" aria-hidden="true" />Llamar
      </UiButton>
      <UiButton v-if="pv6?.fotoEntrega" bloque variante="secundario" @click="abrirFoto">
        <Camera class="size-5" aria-hidden="true" />Ya llegó: tomar foto
      </UiButton>
      <UiButton v-if="pv6?.devolverNino" bloque variante="peligro" class="min-h-14" :cargando="procesando === 'devolver'" @click="devolverNino">
        <Undo2 class="size-5" aria-hidden="true" />Devolver al niño
      </UiButton>
      <p v-else class="text-center text-sm text-stone-500">Podrás devolverlo cuando pasen los 3 min de espera.</p>
    </div>
  </UiBottomSheet>

  <!-- CU-54 -->
  <CalificarSheet
    v-if="s"
    v-model="calificando"
    :servicio-id="id"
    a="cliente"
    :nombre="nombreCliente || 'el cliente'"
    @listo="alTerminarCalificacion"
  />
</template>
