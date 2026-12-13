// Lógica de "Recoger un paquete" que comparten los Diseños 2 y 3: pasos, validación, cotización y envío.
// V10, La Plaza (CU-102): con `?plaza=<solicitud>` el origen es "donde el vendedor" y no se cambia (RN-88).
import { computed, nextTick, onMounted, reactive, ref, watch, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, ApiError, mensajeDe, type Cotizacion, type SolicitudServicio } from '@/api'
import type { Marcador } from '@/design/UiMap.vue'
import { CONFIG } from '@/domain/config'
import { dinero } from '@/domain/formato'
import { faltaReferencia, tarifaBaseDe } from '@/domain/rules/llevarme'
import type { Lugar, Municipio, Paquete, Referencia } from '@/domain/types'
import { distanciaTexto } from '@/modules/cliente/servicio'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { grabandoAhora } from '../comun/useReferencia'
import { usePrecargaPlaza } from '@/modules/plaza/usePrecargaPlaza'

export type Paso = 'lugares' | 'detalles' | 'revisa'

export const ETIQUETAS = { origen: '¿Dónde se recoge?', destino: '¿A dónde lo llevamos?' }
export const AVISO_DIRECCION =
  'No encontramos esta dirección en el mapa. Agrega una nota, una foto o un audio para que el domiciliario llegue.'
export const MAXIMO_DESCRIPCION = 120

/** `unaPantalla` (Diseño 3): los lugares y el paquete van juntos en el primer paso. */
export function usePedirPaquete({ unaPantalla = false } = {}) {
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
  const origen = ref<Lugar | null>(null)
  const destino = ref<Lugar | null>(null)
  /** Lo que va escrito en cada buscador sin haber elegido. */
  const textoOrigen = ref('')
  const textoDestino = ref('')
  const descripcion = ref('')
  /** Foto y audio del paquete. */
  const sobrePaquete = ref<Referencia | undefined>()
  const recibe = ref('')
  const notas = ref('')
  const paga = ref<Paquete['paga']>('cliente')
  const { plazaRecogidaId, recogidaPlaza, errorPlaza } = usePrecargaPlaza(origen, descripcion)

  // ---------- respuestas rápidas: se suman al texto, separadas por comas ----------
  const partes = computed(() => descripcion.value.split(',').map((x) => x.trim()).filter(Boolean))
  const tieneRapida = (t: string) => partes.value.some((x) => x.toLowerCase() === t.toLowerCase())
  function tocarRapida(t: string) {
    const nuevas = tieneRapida(t) ? partes.value.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...partes.value, t]
    const texto = nuevas.join(', ')
    if (texto.length <= MAXIMO_DESCRIPCION) descripcion.value = texto
  }

  // ---------- pasos ----------
  const paso = ref(0)
  const pasos: Paso[] = unaPantalla ? ['lugares', 'revisa'] : ['lugares', 'detalles', 'revisa']
  const pasoActual = computed<Paso>(() => pasos[paso.value]!)

  // ---------- validación ----------
  const errores = ref<{ origen?: string | null; destino?: string | null }>({})
  watch([origen, textoOrigen], () => (errores.value = { ...errores.value, origen: null }))
  watch([destino, textoDestino], () => (errores.value = { ...errores.value, destino: null }))

  /**
   * Escribió una dirección y no eligió ninguna. Si el mapa no la conoce se usa tal cual (y sale la
   * advertencia); si hay parecidas, debe elegir.
   */
  async function usarLoEscrito(lugar: Ref<Lugar | null>, texto: Ref<string>): Promise<void> {
    const q = texto.value.trim()
    if (lugar.value || q.length < 2 || !municipio.value) return
    const parecidas = await api.geo.buscarDirecciones(q, municipio.value.id)
    if (parecidas.length) return
    lugar.value = { texto: q, punto: { ...municipio.value.centro }, sinPunto: true }
    texto.value = ''
  }

  function errorDe(l: Lugar | null, texto: string, falta: string): string | null {
    if (!l) return texto.trim() ? 'Toca una dirección de la lista o "Usar lo que escribí"' : falta
    return faltaReferencia(l) ? 'Agrega al menos una nota, una foto o un audio' : null
  }

  async function validarLugares(): Promise<boolean> {
    await usarLoEscrito(origen, textoOrigen)
    await usarLoEscrito(destino, textoDestino)
    await nextTick() // los watch de arriba limpian los errores al cambiar el lugar
    const o = origen.value
    const d = destino.value
    const e = {
      origen: errorDe(o, textoOrigen.value, 'Dinos dónde se recoge'),
      destino: errorDe(d, textoDestino.value, 'Dinos a dónde lo llevamos'),
    }
    if (o && d && !e.destino) {
      const mismoPunto = !o.sinPunto && !d.sinPunto && o.punto.lat === d.punto.lat && o.punto.lng === d.punto.lng
      const mismoTexto = o.texto.trim().toLowerCase() === d.texto.trim().toLowerCase()
      if (mismoPunto || mismoTexto) e.destino = 'La recogida y la entrega no pueden ser en el mismo lugar'
    }
    errores.value = e
    return !e.origen && !e.destino
  }

  const revisando = ref(false)
  async function siguiente() {
    if (!municipio.value || revisando.value || pasoActual.value === 'revisa') return
    if (grabandoAhora.value) return toasts.error('Termina primero la grabación')
    if (pasoActual.value === 'lugares') {
      revisando.value = true
      try {
        if (!(await validarLugares())) {
          await nextTick()
          document.querySelector('[data-error-lugar]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
          return
        }
      } catch (e) {
        return toasts.error(mensajeDe(e))
      } finally {
        revisando.value = false
      }
    }
    paso.value++
    if ((pasoActual.value as Paso) === 'revisa') void cotizar()
    window.scrollTo({ top: 0 })
  }

  function atras() {
    if (grabandoAhora.value) return toasts.error('Termina primero la grabación')
    if (paso.value > 0) {
      paso.value--
      window.scrollTo({ top: 0 })
    } else if (window.history.state?.back) router.back()
    else void router.replace('/c/inicio')
  }

  // ---------- solicitud ----------
  const solicitud = computed<SolicitudServicio | null>(() => {
    if (!origen.value || !destino.value) return null
    const nombreRecibe = recibe.value.trim()
    return {
      tipo: 'mandado',
      subtipo: 'paquete',
      origen: origen.value,
      destino: destino.value,
      descripcion: descripcion.value.trim() || undefined,
      recibe: nombreRecibe ? { nombre: nombreRecibe } : undefined,
      notas: notas.value.trim() || undefined,
      formaPago: 'directo',
      paquete: { paga: paga.value, referencia: sobrePaquete.value },
      plazaRecogidaId,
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

  // ---------- resumen ----------
  const marcadores = computed<Marcador[]>(() => {
    const m: Marcador[] = []
    if (origen.value && !origen.value.sinPunto) m.push({ id: 'a', punto: origen.value.punto, tipo: 'origen', titulo: 'Recogida' })
    if (destino.value && !destino.value.sinPunto) m.push({ id: 'b', punto: destino.value.punto, tipo: 'destino', titulo: 'Entrega' })
    return m
  })
  const ruta = computed(() => (marcadores.value.length === 2 ? marcadores.value.map((m) => m.punto) : []))
  const distancia = computed(() => distanciaTexto(cotizacion.value?.distanciaM ?? 0))
  const avisoPrecio = computed(() => {
    const c = cotizacion.value
    if (!c) return null
    if (c.tarifa === null) return `${c.motivoPorAcordar ?? 'Sin tarifa fija'}. Acordarás el precio con tu domiciliario por el chat.`
    return c.tarifaBase
      ? `Como falta un punto en el mapa, va la tarifa base de ${dinero(tarifaBaseDe('mandado'))} dentro del pueblo. Si el recorrido es más largo, el domiciliario te propone otro precio antes de recoger.`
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

  // reactive() desenvuelve las refs: en la plantilla se usa `p.origen` directamente.
  return reactive({
    sesion, municipio, plazaRecogidaId, recogidaPlaza, errorPlaza,
    origen, destino, textoOrigen, textoDestino, descripcion, sobrePaquete, recibe, notas, paga,
    tieneRapida, tocarRapida,
    paso, pasos, pasoActual, errores, revisando, siguiente, atras,
    solicitud, cotizacion, cotizando, errorCotizar, cotizar,
    marcadores, ruta, distancia, avisoPrecio, avisoNadie,
    enviando, hojaEnCurso, confirmar,
  })
}
