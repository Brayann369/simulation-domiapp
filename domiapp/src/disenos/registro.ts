// Diseños alternativos de cada pantalla, para compararlos en la demo y elegir uno antes de pasar a
// desarrollo. Solo existen en desarrollo (como /sim). El Diseño 1 es siempre la vista original.
//
// Para crear otro: clonar la vista en `src/disenos/<clave>/Diseno<N>.vue`. Se registra solo y sale en el
// botón de diseños. La clave es el nombre de la ruta y, si la ruta tiene `:tipo`, también el tipo:
// `c-inicio`, `c-pedir.llevarme`.
import { defineAsyncComponent, defineComponent, h, type Component } from 'vue'
import { useRoute, type RouteLocationNormalizedLoaded, type RouteRecordRaw } from 'vue-router'
import { useStorage } from '@vueuse/core'

type Cargador = () => Promise<{ default: Component }>

const archivos: Record<string, Cargador> = import.meta.env.DEV ? import.meta.glob<{ default: Component }>('./*/Diseno*.vue') : {}

/** Agrupa los archivos por clave de pantalla y número de diseño; ignora los que no siguen la convención. */
export function agrupar<T>(porArchivo: Record<string, T>): Map<string, Map<number, T>> {
  const r = new Map<string, Map<number, T>>()
  for (const [archivo, valor] of Object.entries(porArchivo)) {
    const m = /^\.\/([^/]+)\/Diseno(\d+)\.vue$/.exec(archivo)
    if (!m || Number(m[2]) < 2) continue
    const deRuta = r.get(m[1]!) ?? new Map<number, T>()
    r.set(m[1]!, deRuta.set(Number(m[2]), valor))
  }
  return r
}

const clones = agrupar(
  Object.fromEntries(Object.entries(archivos).map(([archivo, cargar]) => [archivo, defineAsyncComponent(cargar)])),
)

/** Diseño elegido en cada pantalla. Se conserva al recargar y al reiniciar los datos. */
const elegidos = useStorage<Record<string, number>>('domiapp:disenos', {})

/** Clave de la pantalla actual: cada tipo de una ruta con `:tipo` tiene sus propios diseños. */
export function claveDe(ruta: Pick<RouteLocationNormalizedLoaded, 'name' | 'params'>): string {
  const nombre = String(ruta.name ?? '')
  return nombre && ruta.params.tipo ? `${nombre}.${String(ruta.params.tipo)}` : nombre
}

/** Números de diseño de una pantalla, en orden. Siempre incluye el 1. */
export function disenosDe(ruta: string): number[] {
  return [1, ...(clones.get(ruta)?.keys() ?? [])].sort((a, b) => a - b)
}

/** Diseño que se está viendo (1 si el elegido ya no existe). */
export function disenoActual(ruta: string): number {
  const n = elegidos.value[ruta] ?? 1
  return clones.get(ruta)?.has(n) ? n : 1
}

export function elegirDiseno(ruta: string, n: number): void {
  elegidos.value = { ...elegidos.value, [ruta]: n }
}

/** Hace que cada ruta con clones pinte el diseño elegido. Las demás quedan igual. */
export function conDisenos(rutas: RouteRecordRaw[]): RouteRecordRaw[] {
  return rutas.map((r) => {
    const hijos = r.children ? { children: conDisenos(r.children) } : {}
    const nombre = String(r.name ?? '')
    const tiene = [...clones.keys()].some((clave) => clave.split('.')[0] === nombre)
    if (!r.component || !tiene) return { ...r, ...hijos } as RouteRecordRaw
    const cargar = r.component as Cargador
    const component = async () => {
      const original = (await cargar()).default
      return defineComponent({
        name: 'VistaConDisenos',
        setup() {
          const ruta = useRoute()
          return () => {
            const clave = claveDe(ruta)
            return h(clones.get(clave)?.get(disenoActual(clave)) ?? original)
          }
        },
      })
    }
    return { ...r, ...hijos, component } as RouteRecordRaw
  })
}
