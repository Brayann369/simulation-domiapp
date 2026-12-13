// V10, La Plaza: qué entra al feed y en qué orden (P13 sección 4, CU-89). Funciones puras.
// Primero las fijadas vigentes, luego las demás de la más nueva a la más antigua (`publicadaEn`
// descendente y, en empate, `id` descendente). Paginación por cursor (`publicadaEn` + `id`).
import { CONFIG } from '@/domain/config'
import type { PublicacionPlaza, SeccionPlaza } from '@/domain/types'

export interface FiltroFeed {
  municipioId: string
  seccion: SeccionPlaza
  categoria?: string
}

type ParaFeed = Pick<PublicacionPlaza, 'id' | 'estado' | 'municipioId' | 'seccion' | 'categoria' | 'publicadaEn' | 'fijadaHasta'>

export function fijadaVigente(p: Pick<PublicacionPlaza, 'fijadaHasta'>, t: number): boolean {
  return (p.fijadaHasta ?? 0) > t
}

/** Solo publicadas del municipio, la sección y (si viene) la categoría. */
export function entraAlFeed(p: ParaFeed, f: FiltroFeed): boolean {
  return p.estado === 'publicada' && p.municipioId === f.municipioId && p.seccion === f.seccion && (!f.categoria || p.categoria === f.categoria)
}

/** Más nueva primero; en empate, id descendente. */
export function porFecha(a: ParaFeed, b: ParaFeed): number {
  return (b.publicadaEn ?? 0) - (a.publicadaEn ?? 0) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
}

/** El feed completo en orden: fijadas vigentes arriba y luego el resto. */
export function ordenarFeed<X extends ParaFeed>(pubs: readonly X[], t: number): X[] {
  const fijadas = pubs.filter((p) => fijadaVigente(p, t)).sort(porFecha)
  const resto = pubs.filter((p) => !fijadaVigente(p, t)).sort(porFecha)
  return [...fijadas, ...resto]
}

export interface Cursor {
  publicadaEn: number
  id: string
}

export function codificarCursor(c: Cursor): string {
  return `${c.publicadaEn}~${c.id}`
}

/** null si el cursor no tiene la forma esperada. */
export function leerCursor(texto: string | undefined): Cursor | null {
  if (!texto) return null
  const i = texto.indexOf('~')
  if (i <= 0) return null
  const publicadaEn = Number(texto.slice(0, i))
  const id = texto.slice(i + 1)
  return Number.isFinite(publicadaEn) && id ? { publicadaEn, id } : null
}

/** true si `p` va después del cursor en el orden del feed. */
function despuesDe(p: ParaFeed, c: Cursor): boolean {
  const t = p.publicadaEn ?? 0
  return t < c.publicadaEn || (t === c.publicadaEn && p.id < c.id)
}

export interface PaginaFeed<X> {
  items: X[]
  siguiente?: string
}

/**
 * Una página del feed. Las fijadas vigentes van solo en la primera página y cuentan dentro de las 20;
 * las siguientes páginas siguen el orden por fecha desde el cursor.
 */
export function paginaFeed<X extends ParaFeed>(pubs: readonly X[], f: FiltroFeed, t: number, cursor?: string, tamano: number = CONFIG.plaza.tamanoPagina): PaginaFeed<X> {
  const candidatas = pubs.filter((p) => entraAlFeed(p, f))
  const resto = candidatas.filter((p) => !fijadaVigente(p, t)).sort(porFecha)
  const c = leerCursor(cursor)
  const fijadas = c ? [] : candidatas.filter((p) => fijadaVigente(p, t)).sort(porFecha)
  const desde = c ? resto.filter((p) => despuesDe(p, c)) : resto
  const cupo = Math.max(1, tamano - fijadas.length)
  const pagina = desde.slice(0, cupo)
  const ultima = pagina.at(-1)
  return {
    items: [...fijadas, ...pagina],
    siguiente: desde.length > cupo && ultima ? codificarCursor({ publicadaEn: ultima.publicadaEn ?? 0, id: ultima.id }) : undefined,
  }
}
