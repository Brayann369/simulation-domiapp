// Elegir una dirección en los Diseños 2 y 3 de cada servicio: buscar, escribirla tal cual, usar mi ubicación, una
// guardada o un punto del mapa. Parte de design/UiAddressPicker.vue.
import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { api } from '@/api'
import { useAccion } from '@/composables/useAccion'
import { limpiarReferencia, lugarDeGuardada } from '@/domain/rules/llevarme'
import { useSesion } from '@/stores/sesion'
import type { Direccion, DireccionGuardada, Lugar, Punto } from '@/domain/types'

export const AVISO_SIN_PUNTO =
  'Esta dirección no está en el mapa. Agrega al menos una nota, una foto, un video o un audio: el domiciliario los usará para llegar y te llamará o te escribirá si hace falta.'

/** Punto de "Usar mi ubicación" y, para lo escrito a mano, el punto aproximado. */
export function useDireccion(lugar: Ref<Lugar | null>, busqueda: Ref<string>, centro: () => Punto, municipioId: () => string, guardadas: () => DireccionGuardada[]) {
  const resultados = ref<Direccion[]>([])
  const buscando = ref(false)
  const fuera = ref(false)
  const ubicando = ref(false)

  let espera: ReturnType<typeof setTimeout> | undefined
  watch(
    busqueda,
    (q) => {
      clearTimeout(espera)
      resultados.value = []
      buscando.value = q.trim().length >= 2
      if (!buscando.value) return
      espera = setTimeout(async () => {
        const r = await api.geo.buscarDirecciones(q, municipioId()).catch(() => [])
        if (busqueda.value !== q) return // ya escribió otra cosa
        resultados.value = r
        buscando.value = false
      }, 250)
    },
    { immediate: true },
  )

  watch(
    () => (lugar.value?.sinPunto ? undefined : lugar.value?.punto),
    async (p) => {
      fuera.value = false
      if (!p) return
      const r = await api.geo.describirPunto(p).catch(() => null)
      if (r && lugar.value?.punto === p) fuera.value = r.fueraDelPueblo
    },
    { immediate: true },
  )

  function poner(l: Lugar) {
    lugar.value = l
    busqueda.value = ''
  }
  const elegir = (d: Direccion) => poner({ texto: d.texto, punto: d.punto })
  const elegirGuardada = (g: DireccionGuardada) => poner(lugarDeGuardada(g))
  /** La escribe tal cual: no está en el mapa, así que el punto es aproximado. */
  function usarEscrita() {
    const texto = busqueda.value.trim()
    if (texto.length >= 2) poner({ texto, punto: centro(), sinPunto: true })
  }
  async function usarMiUbicacion() {
    ubicando.value = true
    const p = { ...centro() }
    const r = await api.geo.describirPunto(p).catch(() => null)
    poner({ texto: r ? `Mi ubicación · ${r.texto}` : 'Mi ubicación', punto: p })
    ubicando.value = false
  }

  /** Dirección guardada de la que salió este lugar, si la hay. */
  const guardada = computed(() => guardadas().find((g) => lugar.value?.texto === lugarDeGuardada(g).texto) ?? null)

  /** Cambió la referencia de una guardada: se ofrece actualizarla para la próxima vez. */
  const referenciaCambio = computed(() => {
    if (!guardada.value) return false
    const firma = (l: Lugar) => {
      const r = limpiarReferencia(l.referencia)
      return JSON.stringify([r?.texto, r?.foto, r?.video?.id, r?.audio?.id])
    }
    return firma(lugar.value!) !== firma(lugarDeGuardada(guardada.value))
  })
  const sesion = useSesion()
  const { cargando: actualizando, ejecutar } = useAccion()
  async function actualizarGuardada() {
    const g = guardada.value
    if (!g) return
    const { texto, ...adjuntos } = limpiarReferencia(lugar.value?.referencia) ?? {}
    const ok = await ejecutar(() => api.perfil.guardarDireccion({ ...g, referencia: texto, adjuntos }), {
      exito: `Actualizamos "${g.etiqueta}"`,
      toastError: true,
    })
    if (ok) await sesion.refrescar()
  }

  return { resultados, buscando, fuera, ubicando, elegir, elegirGuardada, usarEscrita, usarMiUbicacion, guardada, referenciaCambio, actualizando, actualizarGuardada }
}

/** Marcar un punto tocando el mapa. */
export function usePuntoMapa() {
  // shallowRef: con ref() el punto queda envuelto y no se puede comparar con el que se tocó.
  const punto = shallowRef<Punto | null>(null)
  const texto = ref('')
  const fuera = ref(false)
  const describiendo = ref(false)

  function limpiar() {
    punto.value = null
    texto.value = ''
    fuera.value = false
  }
  async function tocar(p: Punto) {
    punto.value = p
    describiendo.value = true
    const r = await api.geo.describirPunto(p).catch(() => null)
    if (punto.value !== p) return
    texto.value = r?.texto ?? 'Punto en el mapa'
    fuera.value = !!r?.fueraDelPueblo
    describiendo.value = false
  }
  return { punto, texto, fuera, describiendo, limpiar, tocar }
}
