// Lógica de "Llevarme" que comparten los Diseños 2 y 3: pasos, validación, solicitud, cotización y envío.
// Pasos: lugares → quién viaja → (elegir responsable, si es un niño) → revisa y confirma.
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { api, ApiError, mensajeDe, type Cotizacion, type SolicitudServicio } from '@/api'
import type { Marcador } from '@/design/UiMap.vue'
import { CONFIG } from '@/domain/config'
import { dinero } from '@/domain/formato'
import { faltaReferencia, NOMBRE_MOTO, TARIFA_BASE } from '@/domain/rules/llevarme'
import type { FormaPago, Lugar, Municipio, PorteMoto, Referencia, Viajero } from '@/domain/types'
import { distanciaTexto, nombresResponsables } from '@/modules/cliente/servicio'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { grabandoAhora } from '../comun/useReferencia'

export type Paso = 'lugares' | 'viajero' | 'responsable' | 'revisa'

export const AVISO_SIN_DESTINO = `La tarifa base es de ${dinero(TARIFA_BASE)} dentro del pueblo. Si sales del pueblo, el precio lo acuerdas con tu domiciliario.`
export const AVISO_NINO_SIN_DESTINO = 'El niño le dirá al domiciliario a dónde va. Si puedes, deja una nota o un audio con el lugar.'

/**
 * `corto` (Diseño 2): sin la opción de niño, nada obligatorio para otra persona, y con el tipo de moto
 * en vez de la forma de pago.
 */
export function usePedirLlevarme({ corto = false } = {}) {
  const router = useRouter()
  const sesion = useSesion()
  const toasts = useToasts()

  /** RN-26: llevarme exige cliente verificado. */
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
  /** Lo que va escrito en cada buscador sin haber elegido. */
  const textoOrigen = ref('')
  const textoDestino = ref('')
  const conDestino = ref(false)
  const quien = ref<Viajero['quien']>('yo')
  const nombreOtra = ref('')
  const recibe = ref('')
  const notas = ref('')
  /** Foto y audio sobre el niño. El texto va en `notas`. */
  const sobreNino = ref<Referencia | undefined>()
  /** Foto y audio sobre otra persona (solo `corto`). */
  const sobreOtra = ref<Referencia | undefined>()
  /** Moto que prefiere (solo `corto`). Sin elegir, va cualquiera. */
  const moto = ref<PorteMoto | null>(null)
  const responsableId = ref<string | null>(null)
  const cantidadResponsables = ref(0)
  const formaPago = ref<FormaPago>(corto ? 'directo' : 'efectivo')

  const esNino = computed(() => quien.value === 'nino')
  watch(quien, () => {
    errores.value = {}
    if (!esNino.value) responsableId.value = null
  })

  function quitarDestino() {
    conDestino.value = false
    destino.value = null
    textoDestino.value = ''
    errores.value = { ...errores.value, destino: null }
  }

  // ---------- pasos ----------
  const paso = ref(0)
  const pasos = computed<Paso[]>(() => ['lugares', 'viajero', ...(esNino.value ? (['responsable'] as const) : []), 'revisa'])
  const pasoActual = computed<Paso>(() => pasos.value[Math.min(paso.value, pasos.value.length - 1)]!)

  // ---------- validación ----------
  type Campo = 'origen' | 'destino' | 'nombreOtra' | 'recibe'
  const errores = ref<Partial<Record<Campo, string | null>>>({})
  watch([origen, textoOrigen], () => (errores.value = { ...errores.value, origen: null }))
  watch([destino, textoDestino], () => (errores.value = { ...errores.value, destino: null }))

  const SIN_ELEGIR = 'Toca una dirección de la lista o "Usar lo que escribí"'

  function validar(): boolean {
    const e: Partial<Record<Campo, string>> = {}
    const o = origen.value
    const d = destino.value
    if (pasoActual.value === 'lugares') {
      if (!o) e.origen = textoOrigen.value.trim() ? SIN_ELEGIR : 'Dinos dónde te recogemos'
      else if (faltaReferencia(o)) e.origen = 'Agrega al menos una nota, una foto, un video o un audio'
      if (!d && textoDestino.value.trim()) e.destino = SIN_ELEGIR
      else if (d && faltaReferencia(d)) e.destino = 'Agrega al menos una nota, una foto, un video o un audio'
      else if (o && d && !o.sinPunto && !d.sinPunto && o.punto.lat === d.punto.lat && o.punto.lng === d.punto.lng)
        e.destino = 'El punto de inicio y el de llegada no pueden ser el mismo'
    } else if (pasoActual.value === 'viajero') {
      if (!corto && quien.value === 'otra' && !nombreOtra.value.trim()) e.nombreOtra = 'Escribe el nombre de quien viaja'
      // Sin destino, el niño le dice al domiciliario a dónde va: tampoco se exige quién lo recibe.
      if (esNino.value && d && !recibe.value.trim()) e.recibe = 'Escribe quién lo recibe'
    }
    errores.value = e
    return Object.keys(e).length === 0
  }

  const puedeContinuar = computed(() => {
    if (pasoActual.value === 'lugares') return !!municipio.value
    if (pasoActual.value === 'responsable') return !!responsableId.value && cantidadResponsables.value > 0
    return true
  })

  function siguiente() {
    if (!puedeContinuar.value || pasoActual.value === 'revisa') return
    if (grabandoAhora.value) return toasts.error('Termina primero la grabación')
    if (!validar()) return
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
    const o = origen.value
    if (!o) return null
    const nombreRecibe = recibe.value.trim()
    return {
      tipo: 'personas',
      origen: o,
      destino: destino.value ?? o,
      destinoPorDefinir: !destino.value,
      formaPago: formaPago.value,
      notas: notas.value.trim() || undefined,
      viajero: {
        quien: quien.value,
        nombre: quien.value === 'otra' ? nombreOtra.value.trim() || undefined : undefined,
        referencia: esNino.value ? sobreNino.value : corto && quien.value === 'otra' ? sobreOtra.value : undefined,
      },
      moto: moto.value ?? undefined,
      ...(esNino.value
        ? {
            paraNino: true,
            descripcion: 'Traslado de un niño',
            recibe: nombreRecibe ? { nombre: nombreRecibe } : undefined,
            responsableId: responsableId.value ?? undefined,
          }
        : {}),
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
  const etiquetas = computed(() =>
    esNino.value
      ? { origen: '¿Dónde recogemos al niño?', destino: '¿A dónde lo llevamos?' }
      : { origen: '¿Dónde te recogemos?', destino: '¿A dónde vas?' },
  )
  const marcadores = computed<Marcador[]>(() => {
    const m: Marcador[] = []
    if (origen.value && !origen.value.sinPunto) m.push({ id: 'a', punto: origen.value.punto, tipo: 'origen', titulo: 'Recogida' })
    if (destino.value && !destino.value.sinPunto) m.push({ id: 'b', punto: destino.value.punto, tipo: 'destino', titulo: 'Llegada' })
    return m
  })
  const ruta = computed(() => (marcadores.value.length === 2 ? marcadores.value.map((m) => m.punto) : []))
  const distancia = computed(() => (cotizacion.value?.tarifaBase ? 'Por definir' : distanciaTexto(cotizacion.value?.distanciaM ?? 0)))
  const nombreResponsable = computed(() => (esNino.value && responsableId.value ? (nombresResponsables.get(responsableId.value) ?? null) : null))
  const quienTexto = computed(() => (esNino.value ? 'Un niño' : quien.value === 'otra' ? nombreOtra.value.trim() || 'Otra persona' : 'Yo'))
  const avisoPrecio = computed(() => {
    const c = cotizacion.value
    if (!c) return null
    if (c.tarifa === null) return `${c.motivoPorAcordar ?? 'Sin tarifa fija'}. Acordarás el precio con tu domiciliario por el chat.`
    return c.tarifaBase ? AVISO_SIN_DESTINO : null
  })
  const avisoMoto = computed(() => {
    const c = cotizacion.value
    if (!moto.value || !c?.motos || !c.prestadoresDisponibles || c.motos[moto.value] > 0) return null
    return `Ahora no hay ${NOMBRE_MOTO[moto.value].toLowerCase()} disponible. Te enviamos otra y te avisamos cuál.`
  })
  const avisoNadie = computed(() =>
    cotizacion.value?.prestadoresDisponibles === 0 && !esNino.value
      ? `Ahora no hay domiciliarios disponibles. Puedes pedir igual y buscamos durante ${CONFIG.tiempos.busquedaMs / 60_000} minutos.`
      : null,
  )

  // ---------- confirmar (CU-17) ----------
  const enviando = ref(false)
  const hojaEnCurso = ref(false)

  async function confirmar() {
    if (!solicitud.value) return
    enviando.value = true
    try {
      const v = await api.servicios.solicitar(solicitud.value)
      await router.replace(`/c/servicio/${v.servicio.id}`)
    } catch (e) {
      if (e instanceof ApiError && e.codigo === 'servicio_en_curso') hojaEnCurso.value = true
      else if (e instanceof ApiError && e.codigo === 'sin_verificar') {
        toasts.error(e.message)
        await router.push('/c/verificar')
      } else toasts.error(mensajeDe(e))
    } finally {
      enviando.value = false
    }
  }

  // reactive() desenvuelve las refs: en la plantilla se usa `p.origen` directamente.
  return reactive({
    sesion, faltaVerificar, municipio,
    origen, destino, textoOrigen, textoDestino, conDestino, quitarDestino,
    quien, esNino, nombreOtra, recibe, notas, sobreNino, sobreOtra, moto, responsableId, cantidadResponsables, formaPago,
    paso, pasos, pasoActual, errores, puedeContinuar, siguiente, atras,
    solicitud, cotizacion, cotizando, errorCotizar, cotizar,
    etiquetas, marcadores, ruta, distancia, nombreResponsable, quienTexto, avisoPrecio, avisoNadie, avisoMoto,
    enviando, hojaEnCurso, confirmar,
  })
}
