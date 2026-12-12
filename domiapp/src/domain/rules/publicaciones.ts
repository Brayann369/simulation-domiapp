// V9, Trabajos: vigencia, texto permitido, postulaciones y recomendaciones de las publicaciones
// (RN-56, RN-57, RN-59, RN-63; CU-78, CU-79, CU-80, CU-83; decisiones 6, 11, 15, 16 y 18). Funciones puras.
import dayjs from 'dayjs'
import { CONFIG, TIEMPO } from '@/domain/config'
import type { ConteoDia, CuandoPublicacion, Publicacion } from '@/domain/types'
import { claveDia } from './rodamiento'
import { normalizar } from './oficios'
import { disponibleHoy, esNuevo, puntaje, type TrabajadorParaOrden } from './trabajadores'

const T = CONFIG.trabajos

/** RN-59: cuánto dura una publicación (y cuánto suma cada renovación). */
export function vigenciaMs(cuando: CuandoPublicacion): number {
  return cuando.tipo === 'hoy' ? T.vigenciaHoyHoras * TIEMPO.HORA : T.vigenciaDias * TIEMPO.DIA
}

export function venceEn(cuando: CuandoPublicacion, creadaEn: number): number {
  return creadaEn + vigenciaMs(cuando)
}

/** Decisión 15: la fecha se elige entre hoy y los próximos 7 días. */
export function fechaPermitida(dia: string, t: number): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return false
  const d = dayjs(dia)
  if (!d.isValid() || d.format('YYYY-MM-DD') !== dia) return false
  const hoy = dayjs(t).startOf('day')
  return !d.isBefore(hoy) && !d.isAfter(hoy.add(T.vigenciaDias, 'day'))
}

/** CU-83 1a (decisión 16): cuándo se pregunta si quiere renovar. */
export function momentoAvisoRenovar(p: Pick<Publicacion, 'cuando' | 'venceEn'>): number {
  return p.venceEn - (p.cuando.tipo === 'hoy' ? T.avisoRenovarHoyAntesMs : T.avisoRenovarAntesMs)
}

export function debeAvisarRenovar(p: Pick<Publicacion, 'estado' | 'cuando' | 'venceEn' | 'avisoRenovarEnviado'>, t: number): boolean {
  return p.estado === 'activa' && !p.avisoRenovarEnviado && t >= momentoAvisoRenovar(p) && t < p.venceEn
}

export function haVencido(p: Pick<Publicacion, 'estado' | 'venceEn'>, t: number): boolean {
  return p.estado === 'activa' && t >= p.venceEn
}

/** CU-83 1a: renovar suma otra vigencia completa (7 días, o 24 h si es "para hoy") a la fecha de vencimiento. */
export function renovada(p: Pick<Publicacion, 'cuando' | 'venceEn'>): number {
  return p.venceEn + vigenciaMs(p.cuando)
}

/** CU-78 5a y RN-63: el texto pide dinero al trabajador o habla de un trabajo ilegal. */
export type ProblemaTexto = { tipo: 'cobro' | 'ilegal'; palabra: string }

export function revisarTexto(texto: string): ProblemaTexto | null {
  const frase = ` ${normalizar(texto)} `
  const busca = (lista: readonly string[]) => lista.find((p) => frase.includes(` ${normalizar(p)} `))
  const cobro = busca(T.palabrasCobro)
  if (cobro) return { tipo: 'cobro', palabra: cobro }
  const ilegal = busca(T.palabrasIlegales)
  if (ilegal) return { tipo: 'ilegal', palabra: ilegal }
  return null
}

/** CU-78 5a: por qué no se publica, en palabras del usuario. */
export function explicarProblema(p: ProblemaTexto): string {
  return p.tipo === 'cobro'
    ? `No lo podemos publicar: parece que le pide dinero al trabajador ("${p.palabra}"). En DomiApp está prohibido cobrar por postularse.`
    : `No lo podemos publicar: habla de un trabajo que no está permitido ("${p.palabra}").`
}

/** RN-59: un empleo se cierra al llenar sus cupos. Un trabajo puntual no tiene cupos. */
export function cuposLlenos(p: Pick<Publicacion, 'tipo' | 'empleo'>, contratados: number): boolean {
  return p.tipo === 'empleo' && contratados >= (p.empleo?.cupos ?? 1)
}

export type RazonNoPostular = 'cerrada' | 'llena' | 'propia' | 'ya_postulado' | 'sin_oficio'

/**
 * CU-80 2a y decisión 6: por qué un trabajador no puede postularse (null si puede). Solo se postula
 * un trabajador visible con el oficio, una vez por publicación y nunca a la propia.
 */
export function razonNoPostular(
  p: Pick<Publicacion, 'estado' | 'oculta' | 'autor' | 'oficioId' | 'interesados' | 'tipo' | 'empleo'>,
  trabajador: { id: string; oficiosVisibles: readonly string[] },
  contratados: number,
): RazonNoPostular | null {
  if (p.estado !== 'activa' || p.oculta) return 'cerrada'
  if (cuposLlenos(p, contratados)) return 'llena'
  if (p.autor.tipo === 'usuario' && p.autor.id === trabajador.id) return 'propia'
  if (p.interesados.some((i) => i.trabajadorId === trabajador.id)) return 'ya_postulado'
  if (!trabajador.oficiosVisibles.includes(p.oficioId)) return 'sin_oficio'
  return null
}

export const TEXTO_NO_POSTULAR: Record<RazonNoPostular, string> = {
  cerrada: 'Esta publicación ya se cerró',
  llena: 'Este empleo ya llenó sus cupos',
  propia: 'Es tu propia publicación',
  ya_postulado: 'Ya le dijiste que te interesa',
  sin_oficio: 'Para postularte necesitas tener este oficio en tu perfil',
}

/** RN-57: recomendaciones que ya recibió hoy. */
export function recibidasHoy(conteo: ConteoDia | undefined, t: number): number {
  return conteo?.dia === claveDia(t) ? conteo.cantidad : 0
}

export function sumarRecibida(conteo: ConteoDia | undefined, t: number): ConteoDia {
  return { dia: claveDia(t), cantidad: recibidasHoy(conteo, t) + 1 }
}

/** Candidato a recibir la notificación de una publicación (ya tiene el oficio, va al municipio y es visible). */
export interface CandidatoRecomendacion extends TrabajadorParaOrden {
  silenciado: boolean
  recibidasHoy: number
}

/**
 * CU-79 pasos 2 y 3 (decisión 11): a quiénes se les notifica. Descarta a quienes silenciaron o ya
 * recibieron 5 hoy; primero los disponibles hoy, después los nuevos y después el resto por puntaje;
 * máximo 15 por publicación (provisional).
 */
export function elegirDestinatarios<X extends CandidatoRecomendacion>(candidatos: readonly X[], municipioId: string, t: number): X[] {
  const grupo = (x: X) => (disponibleHoy(x.disponibleHasta, t) ? 0 : esNuevo(x.trabajosConfirmados) ? 1 : 2)
  return candidatos
    .filter((x) => !x.silenciado && x.recibidasHoy < T.recomendacionesPorDia)
    .sort((a, b) => grupo(a) - grupo(b) || puntaje(b, municipioId) - puntaje(a, municipioId) || a.id.localeCompare(b.id))
    .slice(0, T.maximoNotificadosPorPublicacion)
}
