// V10, La Plaza (P13), Fase 3: denuncias de publicaciones y comentarios (CU-103, CU-106, CU-113).
// RN-77: con CONFIG.plaza.denunciasParaOcultar denuncias abiertas de personas distintas, el contenido se
// oculta. RN-78: una denuncia por persona y elemento. Funciones puras.
import { CONFIG } from '@/domain/config'
import type { DenunciaPlaza, MotivoDenunciaPlaza } from '@/domain/types'

export const MOTIVOS_DENUNCIA_PLAZA: readonly MotivoDenunciaPlaza[] = ['falso', 'ofensivo', 'victimas_o_menores', 'estafa', 'prohibido', 'spam', 'otro']

export type TipoObjetivoDenuncia = DenunciaPlaza['tipoObjetivo']

const delObjetivo = (tipo: TipoObjetivoDenuncia, id: string) => (d: DenunciaPlaza) => d.tipoObjetivo === tipo && d.objetivoId === id

export interface DatosDenuncia {
  motivo: string
  detalle?: string
}

/** Motivo de la lista y detalle opcional corto. El mensaje para la persona, o null. */
export function errorDenuncia(d: DatosDenuncia): string | null {
  if (!MOTIVOS_DENUNCIA_PLAZA.includes(d.motivo as MotivoDenunciaPlaza)) return 'Elige un motivo de la lista'
  const max = CONFIG.plaza.maxCaracteresDetalleDenuncia
  if ((d.detalle ?? '').trim().length > max) return `El detalle puede tener hasta ${max} caracteres`
  return null
}

/** RN-78: ya la denunció (cualquier estado: una denuncia descartada no se repite). */
export function yaDenuncio(denuncias: readonly DenunciaPlaza[], tipo: TipoObjetivoDenuncia, id: string, usuarioId: string): boolean {
  return denuncias.some((d) => delObjetivo(tipo, id)(d) && d.denuncianteId === usuarioId)
}

export function abiertasDe(denuncias: readonly DenunciaPlaza[], tipo: TipoObjetivoDenuncia, id: string): DenunciaPlaza[] {
  return denuncias.filter((d) => delObjetivo(tipo, id)(d) && d.estado === 'abierta')
}

/** RN-77: cuenta personas distintas, no denuncias. */
export function debeOcultarse(abiertas: readonly DenunciaPlaza[]): boolean {
  return new Set(abiertas.map((d) => d.denuncianteId)).size >= CONFIG.plaza.denunciasParaOcultar
}

export interface GrupoDenuncias {
  tipoObjetivo: TipoObjetivoDenuncia
  objetivoId: string
  publicacionId: string
  total: number
  motivos: Partial<Record<MotivoDenunciaPlaza, number>>
  detalles: string[]
  primera: number
  ultima: number
}

/** CU-106: denuncias abiertas agrupadas por elemento. Primero las que tienen más, luego la más antigua. */
export function agruparAbiertas(denuncias: readonly DenunciaPlaza[]): GrupoDenuncias[] {
  const grupos = new Map<string, GrupoDenuncias>()
  for (const d of denuncias) {
    if (d.estado !== 'abierta') continue
    const clave = `${d.tipoObjetivo}:${d.objetivoId}`
    const g = grupos.get(clave) ?? {
      tipoObjetivo: d.tipoObjetivo,
      objetivoId: d.objetivoId,
      publicacionId: d.publicacionId,
      total: 0,
      motivos: {},
      detalles: [],
      primera: d.creadaEn,
      ultima: d.creadaEn,
    }
    g.total += 1
    g.motivos[d.motivo] = (g.motivos[d.motivo] ?? 0) + 1
    if (d.detalle) g.detalles.push(d.detalle)
    g.primera = Math.min(g.primera, d.creadaEn)
    g.ultima = Math.max(g.ultima, d.creadaEn)
    grupos.set(clave, g)
  }
  return [...grupos.values()].sort((a, b) => b.total - a.total || a.primera - b.primera)
}

/** Al resolver (CU-106): `aceptada` si se retira el contenido, `descartada` si se restablece. */
export function cerrarDenuncias(
  denuncias: readonly DenunciaPlaza[],
  tipo: TipoObjetivoDenuncia,
  id: string,
  resultado: 'aceptada' | 'descartada',
  moderadorId: string,
  t: number,
): DenunciaPlaza[] {
  return denuncias.map((d) =>
    delObjetivo(tipo, id)(d) && d.estado === 'abierta' ? { ...d, estado: resultado, revisadaPor: moderadorId, revisadaEn: t } : d,
  )
}
