// Lógica del "Acarreo" del Diseño 2: pasos, validación, cotización y envío.
// La carga es obligatoria, la descarga opcional; el vehículo ordena la búsqueda y "No sé" no limita.
import { computed, nextTick, onMounted, reactive, ref, watch, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, ApiError, mensajeDe, type Cotizacion, type SolicitudServicio } from '@/api'
import type { Marcador } from '@/design/UiMap.vue'
import { CONFIG } from '@/domain/config'
import { dinero } from '@/domain/formato'
import { cargaExplicada, INFO_VEHICULO_CARGA, MAXIMO_QUE_ES, VEHICULOS_CARGA } from '@/domain/rules/acarreo'
import { faltaReferencia } from '@/domain/rules/llevarme'
import type { CargaAcarreo, Lugar, Municipio, Referencia, VehiculoCarga } from '@/domain/types'
import { distanciaTexto } from '@/modules/cliente/servicio'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { grabandoAhora } from '../comun/useReferencia'

export type Paso = 'lugares' | 'carga' | 'revisa'
export type EleccionVehiculo = VehiculoCarga | 'no_se'

export const ETIQUETAS = { origen: '¿Dónde se carga?', destino: '¿Dónde se descarga?' }
export const AVISO_DIRECCION =
  'No encontramos esta dirección en el mapa. Agrega una nota, una foto o un audio para que el conductor llegue.'
export const AVISO_SIN_DESCARGA = 'Si aún no sabes dónde se descarga, se lo dices al conductor por el chat.'
export const SIN_EXPLICAR = 'Cuéntanos qué hay que llevar: escríbelo, o manda una foto, un video o un audio'

export function usePedirAcarreo() {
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
  const textoOrigen = ref('')
  const textoDestino = ref('')
  const conDestino = ref(false)
  /** Qué es: texto, foto, video y audio. */
  const sobreCarga = ref<Referencia | undefined>()
  const vehiculo = ref<EleccionVehiculo>('no_se')
  /** Notas adicionales: texto y audio. */
  const notas = ref<Referencia | undefined>()

  function quitarDestino() {
    conDestino.value = false
    destino.value = null
    textoDestino.value = ''
    errores.value = { ...errores.value, destino: null }
  }

  // ---------- respuestas rápidas: se suman al texto de "¿Qué es?", separadas por comas ----------
  const partes = computed(() => (sobreCarga.value?.texto ?? '').split(',').map((x) => x.trim()).filter(Boolean))
  const tieneRapida = (t: string) => partes.value.some((x) => x.toLowerCase() === t.toLowerCase())
  function tocarRapida(t: string) {
    const nuevas = tieneRapida(t) ? partes.value.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...partes.value, t]
    const texto = nuevas.join(', ')
    if (texto.length <= MAXIMO_QUE_ES) sobreCarga.value = { ...sobreCarga.value, texto }
  }

  // ---------- pasos ----------
  const paso = ref(0)
  const pasos: Paso[] = ['lugares', 'carga', 'revisa']
  const pasoActual = computed<Paso>(() => pasos[paso.value]!)

  // ---------- validación ----------
  const errores = ref<{ origen?: string | null; destino?: string | null; carga?: string | null }>({})
  watch([origen, textoOrigen], () => (errores.value = { ...errores.value, origen: null }))
  watch([destino, textoDestino], () => (errores.value = { ...errores.value, destino: null }))
  watch(sobreCarga, () => (errores.value = { ...errores.value, carga: null }), { deep: true })

  /** Escribió una dirección sin elegirla: si el mapa no la conoce, se usa tal cual (con advertencia). */
  async function usarLoEscrito(lugar: Ref<Lugar | null>, texto: Ref<string>): Promise<void> {
    const q = texto.value.trim()
    if (lugar.value || q.length < 2 || !municipio.value) return
    const parecidas = await api.geo.buscarDirecciones(q, municipio.value.id)
    if (parecidas.length) return
    lugar.value = { texto: q, punto: { ...municipio.value.centro }, sinPunto: true }
    texto.value = ''
  }

  function errorDe(l: Lugar | null, texto: string, falta: string | null): string | null {
    if (!l) return texto.trim() ? 'Toca una dirección de la lista o "Usar lo que escribí"' : falta
    return faltaReferencia(l) ? 'Agrega al menos una nota, una foto o un audio' : null
  }

  async function validarLugares(): Promise<boolean> {
    await usarLoEscrito(origen, textoOrigen)
    if (conDestino.value) await usarLoEscrito(destino, textoDestino)
    await nextTick() // los watch de arriba limpian los errores al cambiar el lugar
    const o = origen.value
    const d = destino.value
    const e = {
      origen: errorDe(o, textoOrigen.value, 'Dinos dónde se carga'),
      destino: conDestino.value ? errorDe(d, textoDestino.value, null) : null,
    }
    if (o && d && !e.destino) {
      const mismoPunto = !o.sinPunto && !d.sinPunto && o.punto.lat === d.punto.lat && o.punto.lng === d.punto.lng
      const mismoTexto = o.texto.trim().toLowerCase() === d.texto.trim().toLowerCase()
      if (mismoPunto || mismoTexto) e.destino = 'La carga y la descarga no pueden ser en el mismo lugar'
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
    } else if (pasoActual.value === 'carga') {
      if (!cargaExplicada({ descripcion: '', referencia: sobreCarga.value })) {
        errores.value = { ...errores.value, carga: SIN_EXPLICAR }
        await nextTick()
        document.querySelector('[data-error-carga]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        return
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
  const queEs = computed(() => sobreCarga.value?.texto?.trim() ?? '')
  const notasTexto = computed(() => notas.value?.texto?.trim() ?? '')

  const solicitud = computed<SolicitudServicio | null>(() => {
    const o = origen.value
    if (!o) return null
    const r = sobreCarga.value
    const referencia: Referencia = {}
    if (r?.foto) referencia.foto = r.foto
    if (r?.video) referencia.video = r.video
    if (r?.audio) referencia.audio = r.audio
    const carga: CargaAcarreo = { descripcion: queEs.value, vehiculo: vehiculo.value }
    if (Object.keys(referencia).length) carga.referencia = referencia
    if (notas.value?.audio) carga.audioNotas = notas.value.audio
    return {
      tipo: 'acarreo',
      origen: o,
      destino: destino.value ?? o,
      destinoPorDefinir: !destino.value || undefined,
      descripcion: queEs.value || undefined,
      notas: notasTexto.value || undefined,
      formaPago: 'directo',
      carga,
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
    if (origen.value && !origen.value.sinPunto) m.push({ id: 'a', punto: origen.value.punto, tipo: 'origen', titulo: 'Carga' })
    if (destino.value && !destino.value.sinPunto) m.push({ id: 'b', punto: destino.value.punto, tipo: 'destino', titulo: 'Descarga' })
    return m
  })
  const ruta = computed(() => (marcadores.value.length === 2 ? marcadores.value.map((m) => m.punto) : []))
  const distancia = computed(() => distanciaTexto(cotizacion.value?.distanciaM ?? 0))
  const nombreVehiculo = computed(() => (vehiculo.value === 'no_se' ? 'No sé, que me aconsejen' : INFO_VEHICULO_CARGA[vehiculo.value].nombre))

  /** Si algo no está disponible, se ofrece otra cosa y se avisa (no se bloquea el pedido). */
  const avisoVehiculo = computed(() => {
    const c = cotizacion.value
    const v = vehiculo.value
    if (!c?.vehiculosCarga || v === 'no_se' || !c.prestadoresDisponibles || c.vehiculosCarga[v] > 0) return null
    const i = VEHICULOS_CARGA.indexOf(v)
    const masGrande = VEHICULOS_CARGA.slice(i + 1).find((x) => c.vehiculosCarga![x] > 0)
    const nombre = INFO_VEHICULO_CARGA[v].nombre.toLowerCase()
    return masGrande
      ? `Ahora no hay ${nombre} activo. Se lo ofrecemos primero a uno más grande (${INFO_VEHICULO_CARGA[masGrande].nombre.toLowerCase()}); el precio lo acuerdan igual por el chat.`
      : `Ahora no hay ${nombre} activo. Se lo ofrecemos a otro conductor y por el chat ven si le cabe.`
  })
  const avisoNadie = computed(() =>
    cotizacion.value?.prestadoresDisponibles === 0
      ? `Ahora no hay conductores de carga activos. Puedes pedir igual y buscamos durante ${CONFIG.tiempos.busquedaAcarreoMs / 60_000} minutos.`
      : null,
  )
  const desde = dinero(CONFIG.tarifas.acarreoDesde)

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
    sesion, municipio,
    origen, destino, textoOrigen, textoDestino, conDestino, quitarDestino,
    sobreCarga, vehiculo, notas, queEs, notasTexto, tieneRapida, tocarRapida,
    paso, pasos, pasoActual, errores, revisando, siguiente, atras,
    solicitud, cotizacion, cotizando, errorCotizar, cotizar,
    marcadores, ruta, distancia, nombreVehiculo, avisoVehiculo, avisoNadie, desde,
    enviando, hojaEnCurso, confirmar,
  })
}
