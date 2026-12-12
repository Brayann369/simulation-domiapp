// Lógica de "Pago o consignación", Diseño 2: pasos, validación, cotización y envío.
// Dónde pagar y el valor son opcionales; basta con decir qué se paga o mandar foto o audio del recibo.
import { computed, nextTick, onMounted, reactive, ref, watch, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, ApiError, mensajeDe, type Cotizacion, type ResponsableDisponible, type SolicitudServicio } from '@/api'
import type { Marcador } from '@/design/UiMap.vue'
import { dinero } from '@/domain/formato'
import { faltaReferencia, referenciaVacia, tarifaBaseDe } from '@/domain/rules/llevarme'
import { MAXIMO_QUE, VALOR_ALTO } from '@/domain/rules/pago'
import type { Lugar, Municipio, Referencia } from '@/domain/types'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { grabandoAhora } from '../comun/useReferencia'

export type Paso = 'lugares' | 'que' | 'responsable' | 'revisa'

export const ETIQUETAS = { origen: '¿Dónde recogemos el dinero?', destino: '¿Dónde se paga? (opcional)' }
export const AVISO_DIRECCION =
  'No encontramos esta dirección en el mapa. Agrega una nota, una foto o un audio para que el domiciliario llegue.'

export function usePedirPago() {
  const router = useRouter()
  const sesion = useSesion()
  const toasts = useToasts()

  /** RN-26: el pago exige cliente verificado. */
  const faltaVerificar = computed(() => sesion.cliente?.nivel !== 'verificado')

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
  const textoOrigen = ref('')
  const textoDestino = ref('')
  const que = ref('')
  /** Foto o audio del recibo, o datos de la cuenta. */
  const recibo = ref<Referencia | undefined>()
  const valorTexto = ref('')
  const notas = ref('')
  const responsable = ref<ResponsableDisponible | null>(null)

  // ---------- respuestas rápidas: se suman al texto, separadas por comas ----------
  const partes = computed(() => que.value.split(',').map((x) => x.trim()).filter(Boolean))
  const tieneRapida = (t: string) => partes.value.some((x) => x.toLowerCase() === t.toLowerCase())
  function tocarRapida(t: string) {
    const nuevas = tieneRapida(t) ? partes.value.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...partes.value, t]
    const texto = nuevas.join(', ')
    if (texto.length <= MAXIMO_QUE) que.value = texto
  }

  // ---------- valor: opcional, con puntos de miles ----------
  const valor = computed(() => Number(valorTexto.value.replace(/\D/g, '')) || 0)
  const miles = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })
  watch(valorTexto, (t) => {
    const n = Number(t.replace(/\D/g, '').slice(0, 8))
    const f = n ? miles.format(n) : ''
    if (f !== t) valorTexto.value = f
  })
  const valorAlto = computed(() => valor.value > VALOR_ALTO)

  // ---------- pasos ----------
  const paso = ref(0)
  const pasos: Paso[] = ['lugares', 'que', 'responsable', 'revisa']
  const pasoActual = computed<Paso>(() => pasos[paso.value]!)

  // ---------- validación ----------
  const errores = ref<{ origen?: string | null; destino?: string | null; que?: string | null }>({})
  watch([origen, textoOrigen], () => (errores.value = { ...errores.value, origen: null }))
  watch([destino, textoDestino], () => (errores.value = { ...errores.value, destino: null }))
  watch([que, recibo], () => (errores.value = { ...errores.value, que: null }))

  /** Escribió una dirección sin elegir: si el mapa no la conoce, se usa tal cual (y sale la advertencia). */
  async function usarLoEscrito(lugar: Ref<Lugar | null>, texto: Ref<string>): Promise<void> {
    const q = texto.value.trim()
    if (lugar.value || q.length < 2 || !municipio.value) return
    const parecidas = await api.geo.buscarDirecciones(q, municipio.value.id)
    if (parecidas.length) return
    lugar.value = { texto: q, punto: { ...municipio.value.centro }, sinPunto: true }
    texto.value = ''
  }

  async function validarLugares(): Promise<boolean> {
    await usarLoEscrito(origen, textoOrigen)
    await usarLoEscrito(destino, textoDestino)
    await nextTick()
    const o = origen.value
    const d = destino.value
    const e: typeof errores.value = {}
    if (!o) e.origen = textoOrigen.value.trim() ? 'Toca una dirección de la lista o "Usar lo que escribí"' : 'Dinos dónde recogemos el dinero'
    else if (faltaReferencia(o)) e.origen = 'Agrega al menos una nota, una foto o un audio'
    if (!d && textoDestino.value.trim()) e.destino = 'Toca una dirección de la lista o "Usar lo que escribí", o bórrala'
    else if (d && faltaReferencia(d)) e.destino = 'Agrega al menos una nota, una foto o un audio'
    else if (o && d && o.texto.trim().toLowerCase() === d.texto.trim().toLowerCase()) e.destino = 'El lugar de pago no puede ser donde recogemos el dinero'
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
    if (pasoActual.value === 'que' && !que.value.trim() && referenciaVacia(recibo.value)) {
      errores.value = { ...errores.value, que: 'Toca una opción, escríbelo o sube la foto o un audio del recibo' }
      return
    }
    if (pasoActual.value === 'responsable' && !responsable.value) return toasts.error('Elige quién va a manejar tu dinero')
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
    if (!origen.value) return null
    const d = destino.value
    const q = que.value.trim()
    return {
      tipo: 'mandado',
      subtipo: 'pago',
      origen: origen.value,
      destino: d ?? { texto: '', punto: { ...origen.value.punto } },
      destinoPorDefinir: d ? undefined : true,
      descripcion: q || undefined,
      notas: notas.value.trim() || undefined,
      formaPago: 'directo',
      responsableId: responsable.value?.id,
      pago: { que: q, donde: d?.texto ?? '', valor: valor.value, abierto: true, referencia: recibo.value },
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
    if (origen.value && !origen.value.sinPunto) m.push({ id: 'a', punto: origen.value.punto, tipo: 'origen', titulo: 'Dinero' })
    if (destino.value && !destino.value.sinPunto) m.push({ id: 'b', punto: destino.value.punto, tipo: 'destino', titulo: 'Pago' })
    return m
  })
  const ruta = computed(() => (marcadores.value.length === 2 ? marcadores.value.map((m) => m.punto) : []))
  const avisoPrecio = computed(() => {
    const c = cotizacion.value
    if (!c) return null
    if (c.tarifa === null) return `${c.motivoPorAcordar ?? 'Sin tarifa fija'}. Acordarás el precio con tu domiciliario por el chat.`
    if (!c.tarifaBase) return null
    const porque = destino.value ? 'falta un punto en el mapa' : 'no dijiste dónde se paga'
    return `Como ${porque}, va la tarifa base de ${dinero(tarifaBaseDe('mandado'))} dentro del pueblo. Si el recorrido es más largo, el domiciliario te propone otro precio antes de recoger el dinero.`
  })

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
      else {
        toasts.error(mensajeDe(e))
        // El responsable pudo salir de turno: se vuelve a elegir.
        if (e instanceof ApiError && /responsable/i.test(e.message)) {
          responsable.value = null
          paso.value = pasos.indexOf('responsable')
        }
      }
    } finally {
      enviando.value = false
    }
  }

  return reactive({
    sesion, faltaVerificar, municipio,
    origen, destino, textoOrigen, textoDestino, que, recibo, valorTexto, valor, valorAlto, notas, responsable,
    tieneRapida, tocarRapida,
    paso, pasos, pasoActual, errores, revisando, siguiente, atras,
    solicitud, cotizacion, cotizando, errorCotizar, cotizar,
    marcadores, ruta, avisoPrecio,
    enviando, hojaEnCurso, confirmar,
    VALOR_ALTO: dinero(VALOR_ALTO), MAXIMO_QUE,
  })
}
