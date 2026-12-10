// V8: reglas de moderación (CU-57, CU-58, CU-59, CU-61, RN-23, RN-24, RN-25, RN-30). Funciones puras.
import type { CategoriaQueja } from '@/api/contratos'
import { CONFIG } from '@/domain/config'
import { claveDia } from './rodamiento'

/** Clave del mes (YYYY-MM) en hora local del reloj simulado. */
export function claveMes(t: number): string {
  return claveDia(t).slice(0, 7)
}

export function mismoMes(a: number, b: number): boolean {
  return claveMes(a) === claveMes(b)
}

/** Quejas (de clientes o automáticas) contra un prestador en el mes de `t` (RN-25). */
export function quejasDelMes<Q extends { en: number }>(quejas: readonly Q[], t: number): Q[] {
  return quejas.filter((q) => mismoMes(q.en, t))
}

/** RN-25: con `maximoMes` quejas en el mes la cuenta queda en evaluación. */
export function enEvaluacion(delMes: number): boolean {
  return delMes >= CONFIG.quejas.maximoMes
}

/** true justo cuando una queja nueva hace llegar al máximo (para avisar una sola vez). */
export function llegaAlMaximo(antes: number, despues: number): boolean {
  return !enEvaluacion(antes) && enEvaluacion(despues)
}

/** CU-61: las quejas de seguridad y de cobro abren un caso en atención al cliente. */
export function abreCaso(categoria: CategoriaQueja): boolean {
  return categoria === 'seguridad' || categoria === 'cobro'
}

export const NOMBRE_CATEGORIA: Record<CategoriaQueja, string> = {
  cobro: 'Cobro',
  trato: 'Trato',
  demora: 'Demora',
  producto: 'Producto',
  seguridad: 'Seguridad',
  no_pago: 'No pagó',
  otro: 'Otro',
}

export const CATEGORIAS_QUEJA = Object.keys(NOMBRE_CATEGORIA) as CategoriaQueja[]

/** Validación del formulario de queja (CU-58). Devuelve el mensaje de error o null. */
export function errorQueja(q: { categoria: string; descripcion: string }): string | null {
  if (!CATEGORIAS_QUEJA.includes(q.categoria as CategoriaQueja)) return 'Elige la categoría de la queja'
  const d = q.descripcion?.trim() ?? ''
  if (d.length < 10) return 'Cuéntanos qué pasó (mínimo 10 caracteres)'
  if (d.length > 1000) return 'La descripción es muy larga (máximo 1.000 caracteres)'
  return null
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']

/** "5 dic" (sin año, sin punto). */
export function diaCorto(t: number): string {
  const d = new Date(t)
  return `${d.getDate()} ${MESES[d.getMonth()]}`
}

/** RN-23: cómo se nombra al prestador de un servicio terminado sin dar sus datos. */
export function etiquetaPrestador(rol: 'domiciliario' | 'conductor_carga', servicioEn: number): string {
  return `Tu ${rol === 'conductor_carga' ? 'conductor' : 'domiciliario'} del ${diaCorto(servicioEn)}`
}

/** Cómo ve el prestador al cliente contra el que se queja (sin datos personales). */
export function etiquetaCliente(servicioEn: number): string {
  return `Cliente de tu servicio del ${diaCorto(servicioEn)}`
}
