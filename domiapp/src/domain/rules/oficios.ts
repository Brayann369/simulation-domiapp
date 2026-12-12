// V9, Trabajos: reconocer oficios por su nombre y sus sinónimos (RN-48, RN-49, CU-72, CU-75 2a,
// CU-78 paso 3). Funciones puras: no distinguen tildes ni mayúsculas.
import { CONFIG } from '@/domain/config'
import type { Oficio } from '@/domain/types'

/** Sin tildes, en minúsculas y con un solo espacio entre palabras ("Albañil / Maestro" → "albanil maestro"). */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Formas en singular de una palabra ("pintores" → "pintor", "albañiles" → "albanil"). */
function singulares(palabra: string): string[] {
  const r = [palabra]
  if (palabra.length > 4 && palabra.endsWith('es')) r.push(palabra.slice(0, -2))
  if (palabra.length > 3 && palabra.endsWith('s')) r.push(palabra.slice(0, -1))
  return r
}

/**
 * Términos que llevan a un oficio: su nombre completo, cada parte del nombre separada por "/"
 * ("Albañil / maestro de obra" → "albanil" y "maestro de obra") y sus sinónimos. Normalizados.
 */
export function terminosDe(o: Pick<Oficio, 'nombre' | 'sinonimos'>): string[] {
  const partes = o.nombre.split('/').map(normalizar)
  return [...new Set([normalizar(o.nombre), ...partes, ...o.sinonimos.map(normalizar)].filter(Boolean))]
}

const activos = (catalogo: readonly Oficio[]) => catalogo.filter((o) => o.activo)

/**
 * CU-75 paso 2: el oficio al que lleva lo que escribió el usuario ("maestro", "PAÑETE", "pintores").
 * Primero busca la palabra exacta; si no, un término que empiece por ella (de 4 letras o más) y que
 * sea de un solo oficio. null si no reconoce ninguno.
 */
export function reconocerOficio(texto: string, catalogo: readonly Oficio[]): Oficio | null {
  const q = normalizar(texto)
  if (!q) return null
  const lista = activos(catalogo)
  const formas = q.includes(' ') ? [q] : singulares(q)
  for (const o of lista) {
    const terminos = terminosDe(o)
    if (formas.some((f) => terminos.includes(f))) return o
  }
  if (q.length < 4) return null
  const porPrefijo = lista.filter((o) => terminosDe(o).some((t) => t.startsWith(q)))
  return porPrefijo.length === 1 ? porPrefijo[0]! : null
}

/** Distancia de edición (inserciones, borrados y cambios de una letra). */
export function distancia(a: string, b: string): number {
  if (a === b) return 0
  let previa = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const actual = [i]
    for (let j = 1; j <= b.length; j++) {
      const cambio = a[i - 1] === b[j - 1] ? 0 : 1
      actual[j] = Math.min(previa[j]! + 1, actual[j - 1]! + 1, previa[j - 1]! + cambio)
    }
    previa = actual
  }
  return previa[b.length]!
}

/**
 * CU-75 2a: oficios más parecidos a una palabra que no se reconoció ("plomeo" → Plomero). Compara
 * con cada término y con cada palabra de los términos; tolera un error por cada 4 letras (con más,
 * "empanadas" se parecía a "empleada" y sugería Aseo de casas).
 */
export function oficiosParecidos(texto: string, catalogo: readonly Oficio[], maximo = 3): Oficio[] {
  const q = normalizar(texto)
  if (q.length < 3) return []
  const tolerancia = Math.max(1, Math.floor(q.length / 4))
  const puntajes: { o: Oficio; d: number }[] = []
  for (const o of activos(catalogo)) {
    const candidatos = terminosDe(o).flatMap((t) => [t, ...t.split(' ').filter((p) => p.length >= 4)])
    const d = Math.min(...candidatos.map((c) => distancia(q, c)))
    if (d <= tolerancia) puntajes.push({ o, d })
  }
  return puntajes
    .sort((a, b) => a.d - b.d || a.o.nombre.localeCompare(b.o.nombre))
    .slice(0, maximo)
    .map((p) => p.o)
}

/**
 * CU-78 paso 3: oficio que sugiere el texto de una publicación ("Busco maestro para construir una
 * habitación" → Albañil). Gana el término más largo que aparezca como palabras completas; una
 * palabra en plural también vale ("recolectores" → Recolector de cosecha).
 */
export function sugerirOficioDeTexto(texto: string, catalogo: readonly Oficio[]): Oficio | null {
  const palabras = normalizar(texto).split(' ').filter(Boolean)
  if (!palabras.length) return null
  const frase = ` ${palabras.join(' ')} `
  const formas = new Set(palabras.flatMap(singulares))
  const terminos = activos(catalogo)
    .flatMap((o) => terminosDe(o).map((t) => ({ t, o, n: t.split(' ').length })))
    .sort((a, b) => b.n - a.n || b.t.length - a.t.length)
  for (const { t, o, n } of terminos) {
    if (n > 1 ? frase.includes(` ${t} `) : formas.has(t)) return o
  }
  return null
}

/** Decisión 14 (RN-66): la búsqueda es de un vendedor o un negocio, no de un oficio. */
export function esBusquedaDeNegocio(texto: string): boolean {
  const palabras = new Set(normalizar(texto).split(' '))
  return CONFIG.trabajos.palabrasDeNegocio.some((p) => palabras.has(normalizar(p)))
}

/** RN-48: error al elegir oficios (null si está bien). Cada oficio, de la lista o escrito en "Otro". */
export function errorOficiosElegidos(oficios: readonly { oficioId?: string; propuesto?: string }[]): string | null {
  if (!oficios.length) return 'Elige al menos un oficio'
  if (oficios.length > CONFIG.trabajos.maximoOficios) return `Puedes registrar hasta ${CONFIG.trabajos.maximoOficios} oficios`
  const claves = oficios.map((o) => o.oficioId ?? `otro:${normalizar(o.propuesto ?? '')}`)
  if (claves.some((c) => c === 'otro:')) return 'Escribe cuál es tu oficio'
  if (new Set(claves).size !== claves.length) return 'Elegiste el mismo oficio dos veces'
  return null
}

/** Términos que llevan a más de un oficio (el catálogo no debe tener ninguno; CU-87 lo revisa al agregar). */
export function terminosRepetidos(catalogo: readonly Oficio[]): { termino: string; oficios: string[] }[] {
  const mapa = new Map<string, Set<string>>()
  for (const o of catalogo) for (const t of terminosDe(o)) mapa.set(t, (mapa.get(t) ?? new Set()).add(o.id))
  return [...mapa]
    .filter(([, ids]) => ids.size > 1)
    .map(([termino, ids]) => ({ termino, oficios: [...ids] }))
}

/** CU-72 paso 2: oficios activos agrupados por categoría, en el orden del catálogo. */
export function porCategoria(catalogo: readonly Oficio[]): { categoria: string; oficios: Oficio[] }[] {
  const grupos = new Map<string, Oficio[]>()
  for (const o of activos(catalogo)) grupos.set(o.categoria, [...(grupos.get(o.categoria) ?? []), o])
  return [...grupos].map(([categoria, oficios]) => ({ categoria, oficios }))
}
