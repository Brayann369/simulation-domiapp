// Lógica de "Mandado de compras" que comparten los Diseños 2 y 3: dirección, lista, cotización, envío y consejos.
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Ban, Calculator, Camera, ListChecks, MessageCircle, MessageCircleQuestion, ReceiptText, Replace, ShieldAlert, Wallet } from 'lucide-vue-next'
import { api, ApiError, mensajeDe, type Cotizacion, type SolicitudServicio } from '@/api'
import { CONFIG } from '@/domain/config'
import { dinero } from '@/domain/formato'
import { errorDeFila, filaVacia, lugaresDe, normalizarFilas, SI_NO_HAY, type FilaCompra } from '@/domain/rules/compras'
import { faltaReferencia } from '@/domain/rules/llevarme'
import { recargoCompras } from '@/domain/rules/tarifa'
import type { Lugar, Municipio, PreferenciasCompra, Referencia } from '@/domain/types'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { grabandoAhora } from '../comun/useReferencia'

export type Paso = 'direccion' | 'lista' | 'revisa'
export interface Fila extends FilaCompra {
  id: number
  texto: string
  cantidad: string
  lugar: string
}

export const AVISO_DIRECCION =
  'No encontramos esta dirección en el mapa. Agrega una nota, una foto o un audio para que el domiciliario llegue.'

const TOPE = dinero(CONFIG.adelantoMaximo)
/** Antes de hacer la lista. */
export const CONSEJOS_INICIO = [
  { icono: ListChecks, titulo: 'Un producto por renglón', texto: 'Con marca y tamaño. Así no hay confusiones.' },
  { icono: Camera, titulo: '¿No sabes cómo se llama?', texto: 'Pon la cantidad y una foto, o graba un audio.' },
  { icono: Wallet, titulo: `¿Pasa de ${TOPE}?`, texto: 'Acuérdalo con el domiciliario por el chat antes de que compre.' },
  { icono: MessageCircle, titulo: 'Ten el chat a la mano', texto: 'Por ahí te pregunta si no encuentra algo.' },
]
/** Antes de pedir. */
export const CONSEJOS_FINAL = [
  { icono: Calculator, titulo: 'Qué pagas al recibir', texto: 'Lo que diga la factura más el mandado, directo al domiciliario.' },
  { icono: ReceiptText, titulo: 'Revisa la factura', texto: 'La foto te llega al chat. Mírala antes de pagar.' },
  { icono: MessageCircleQuestion, titulo: '¿Tienes dudas?', texto: 'Pídele por el chat una foto de lo que compró.' },
  { icono: ShieldAlert, titulo: 'Si cancelas cuando ya compró', texto: 'Atención al cliente revisa el caso.' },
]
export const OPCIONES_SI_NO_HAY = [
  { id: 'preguntar' as const, titulo: SI_NO_HAY.preguntar.cliente, icono: MessageCircleQuestion },
  { id: 'parecido' as const, titulo: SI_NO_HAY.parecido.cliente, icono: Replace },
  { id: 'no_llevar' as const, titulo: SI_NO_HAY.no_llevar.cliente, icono: Ban },
]
export const AVISO_TOPE = {
  titulo: `Creo que pasa de ${TOPE}`,
  texto: `El domiciliario pone la plata solo hasta ese valor. Si lo marcas, lo sabe antes de aceptar y lo acuerdan por el chat.`,
}
export const cuantos = (n: number) => `${n} ${n === 1 ? 'producto' : 'productos'}`

/** `conFilaInicial` (Diseño 2): la lista empieza con una fila para llenar. */
export function usePedirCompras({ conFilaInicial = false } = {}) {
  const router = useRouter()
  const sesion = useSesion()
  const toasts = useToasts()

  const municipio = ref<Municipio | null>(null)
  onMounted(async () => {
    try {
      const lista = await api.geo.municipios()
      municipio.value = lista.find((m) => m.id === sesion.cliente?.municipioId) ?? lista[0] ?? null
    } catch (e) {
      toasts.error(mensajeDe(e))
    }
  })

  // ---------- datos ----------
  const destino = ref<Lugar | null>(null)
  /** Lo que va escrito en el buscador sin haber elegido. */
  const textoDestino = ref('')
  const siNoHay = ref<PreferenciasCompra['siNoHay']>('preguntar')
  const pasaTope = ref(false)
  /** Texto y audio de las notas. */
  const notas = ref<Referencia | undefined>()

  // ---------- lista ----------
  let siguienteId = 1
  const nueva = (f: Partial<Fila> = {}): Fila => ({ id: siguienteId++, texto: '', cantidad: '', lugar: '', ...f })
  const filas = ref<Fila[]>(conFilaInicial ? [nueva()] : [])
  /** Fila que se está llenando. */
  const abierta = ref<number | null>(filas.value[0]?.id ?? null)
  /** Los errores salen al intentar seguir y se van al corregir. */
  const revisada = ref(false)
  const errorFila = (f: Fila) => (revisada.value ? errorDeFila(f) : null)
  const llenas = computed(() => normalizarFilas(filas.value))
  const lugares = computed(() => lugaresDe(filas.value))
  const fotosLlenas = computed(() => filas.value.filter((f) => f.foto).length >= CONFIG.maximoFotosCompra)

  function libre(): boolean {
    if (grabandoAhora.value) toasts.error('Termina primero la grabación')
    return !grabandoAhora.value
  }
  function abrir(id: number | null) {
    if (libre()) abierta.value = id
  }
  function agregar(f?: Partial<Fila>): Fila | null {
    if (!libre()) return null
    // Una fila vacía se reutiliza en vez de dejar huecos.
    const vacia = f ? undefined : filas.value.find(filaVacia)
    if (vacia) {
      abierta.value = vacia.id
      return vacia
    }
    if (filas.value.length >= CONFIG.maximoRenglonesCompra) {
      toasts.error(`La lista puede tener hasta ${CONFIG.maximoRenglonesCompra} productos`)
      return null
    }
    const n = nueva(f)
    filas.value.push(n)
    if (!f) abierta.value = n.id
    return n
  }
  function quitar(id: number) {
    if (!libre()) return
    filas.value = filas.value.filter((f) => f.id !== id)
    if (abierta.value === id) abierta.value = null
    if (conFilaInicial && !filas.value.length) agregar()
  }

  /** Lo que suman al mandado los lugares y la cantidad de productos, para que no sea sorpresa. */
  const avisoRecargo = computed(() => {
    const recargo = recargoCompras(lugares.value.length, llenas.value.length)
    if (!recargo) return null
    const motivos = [
      lugares.value.length > 1 && `se compra en ${lugares.value.length} lugares`,
      llenas.value.length >= CONFIG.tarifas.renglonesPorRecargo && `llevas ${cuantos(llenas.value.length)}`,
    ].filter(Boolean)
    return `El mandado sube ${dinero(recargo)}: ${motivos.join(' y ')}.`
  })

  // ---------- pasos ----------
  const pasos: Paso[] = ['direccion', 'lista', 'revisa']
  const paso = ref(0)
  const pasoActual = computed<Paso>(() => pasos[paso.value]!)

  const errorDireccion = ref<string | null>(null)
  watch([destino, textoDestino], () => (errorDireccion.value = null))
  const errorLista = ref<string | null>(null)
  watch(filas, () => (errorLista.value = null), { deep: true })

  async function validarDireccion(): Promise<boolean> {
    const q = textoDestino.value.trim()
    if (!destino.value && q.length >= 2) {
      // No eligió ninguna. Si el mapa no la conoce se usa tal cual (y sale la advertencia); si hay parecidas, elige.
      const parecidas = await api.geo.buscarDirecciones(q, municipio.value!.id)
      if (!parecidas.length) {
        destino.value = { texto: q, punto: { ...municipio.value!.centro }, sinPunto: true }
        textoDestino.value = ''
      }
    }
    await nextTick() // los watch de arriba limpian el error al cambiar el lugar
    const d = destino.value
    if (!d) errorDireccion.value = q ? 'Toca una dirección de la lista o "Usar lo que escribí"' : 'Dinos a dónde lo llevamos'
    else errorDireccion.value = faltaReferencia(d) ? 'Agrega al menos una nota, una foto o un audio' : null
    return !errorDireccion.value
  }

  function validarLista(): boolean {
    revisada.value = true
    const mala = filas.value.find(errorDeFila)
    if (mala) abierta.value = mala.id
    else if (!llenas.value.length) errorLista.value = 'Agrega al menos un producto'
    return !mala && !errorLista.value
  }

  const revisando = ref(false)
  async function siguiente() {
    if (!municipio.value || revisando.value || pasoActual.value === 'revisa' || !libre()) return
    revisando.value = true
    try {
      if (!(pasoActual.value === 'direccion' ? await validarDireccion() : validarLista())) {
        await nextTick()
        document.querySelector('[data-con-error]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        return
      }
    } catch (e) {
      return toasts.error(mensajeDe(e))
    } finally {
      revisando.value = false
    }
    paso.value++
    if ((pasoActual.value as Paso) === 'revisa') void cotizar()
    window.scrollTo({ top: 0 })
  }
  function irA(p: Paso) {
    paso.value = pasos.indexOf(p)
    window.scrollTo({ top: 0 })
  }
  function atras() {
    if (!libre()) return
    if (paso.value > 0) irA(pasos[paso.value - 1]!)
    else if (window.history.state?.back) router.back()
    else void router.replace('/c/inicio')
  }

  // ---------- solicitud ----------
  const solicitud = computed<SolicitudServicio | null>(() => {
    if (!destino.value || !municipio.value || !llenas.value.length) return null
    return {
      tipo: 'mandado',
      subtipo: 'compras',
      // Nadie marca la tienda en el mapa: el recorrido se mide desde el centro, como cuando no se elige lugar.
      origen: { texto: lugares.value.join(' · ') || `Centro de ${municipio.value.nombre}`, punto: municipio.value.centro },
      destino: destino.value,
      listaCompras: filas.value.map(({ texto, cantidad, lugar, foto, audio }) => ({ texto, cantidad, lugar, foto, audio })),
      notas: notas.value?.texto?.trim() || undefined,
      formaPago: 'directo',
      preferenciasCompra: { siNoHay: siNoHay.value, pasaTope: pasaTope.value || undefined, audioNotas: notas.value?.audio },
    }
  })

  // ---------- cotización (CU-18) ----------
  const cotizacion = ref<Cotizacion | null>(null)
  const cotizando = ref(false)
  const errorCotizar = ref<string | null>(null)
  async function cotizar() {
    if (!solicitud.value) return
    cotizando.value = true
    errorCotizar.value = null
    cotizacion.value = null
    try {
      cotizacion.value = await api.servicios.cotizar(solicitud.value)
    } catch (e) {
      errorCotizar.value = mensajeDe(e)
    } finally {
      cotizando.value = false
    }
  }
  const avisoPrecio = computed(() => {
    const c = cotizacion.value
    if (!c) return null
    if (c.tarifa === null) return `${c.motivoPorAcordar ?? 'Sin tarifa fija'}. Acordarás el precio con tu domiciliario por el chat.`
    return c.tarifaBase
      ? `Como la dirección no está en el mapa, va la tarifa base de ${dinero(c.tarifa)}. Si queda más lejos, el domiciliario te propone otro precio antes de empezar a comprar.`
      : null
  })
  const avisoNadie = computed(() =>
    cotizacion.value?.prestadoresDisponibles === 0
      ? `Ahora no hay domiciliarios disponibles. Puedes pedir igual y buscamos durante ${CONFIG.tiempos.busquedaMs / 60_000} minutos.`
      : null,
  )

  // ---------- confirmar (CU-17) ----------
  const enviando = ref(false)
  const hojaEnCurso = ref(false)
  async function confirmar() {
    if (!solicitud.value || enviando.value) return
    enviando.value = true
    try {
      const v = await api.servicios.solicitar(solicitud.value)
      await router.replace(`/c/servicio/${v.servicio.id}`)
    } catch (e) {
      if (e instanceof ApiError && e.codigo === 'servicio_en_curso') hojaEnCurso.value = true
      else toasts.error(mensajeDe(e))
    } finally {
      enviando.value = false
    }
  }

  // reactive() desenvuelve las refs: en la plantilla se usa `p.destino` directamente.
  return reactive({
    sesion, municipio,
    destino, textoDestino, errorDireccion, siNoHay, pasaTope, notas,
    filas, abierta, errorFila, llenas, lugares, fotosLlenas, abrir, agregar, quitar, avisoRecargo, errorLista,
    paso, pasos, pasoActual, revisando, siguiente, atras, irA,
    solicitud, cotizacion, cotizando, errorCotizar, cotizar, avisoPrecio, avisoNadie,
    enviando, hojaEnCurso, confirmar,
  })
}
