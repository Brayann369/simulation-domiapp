// V9, Trabajos: piezas compartidas de los formularios de oficios (CU-72, CU-73 y RN-64) y de las
// publicaciones (CU-78 a CU-83).
import dayjs from 'dayjs'
import type { EstadoOficioPerfil, InsigniaTrabajador, OficioElegido, OficioEnPerfil } from '@/api'
import type { CuandoPublicacion, EstadoPublicacion } from '@/domain/types'
import { dinero } from '@/domain/formato'

/** Un oficio elegido en el formulario, con el nombre para mostrarlo. */
export interface OficioEnFormulario extends OficioElegido {
  nombre: string
  exigeVerificado: boolean
}

/** Lo que se manda a la API: sin los campos que solo sirven para mostrar. */
export function paraEnviar(lista: readonly OficioEnFormulario[]): OficioElegido[] {
  return lista.map(({ oficioId, propuestoId, propuesto, anios }) => ({ oficioId, propuestoId, propuesto, anios }))
}

/** CU-73: los oficios del perfil, listos para editarlos. */
export function desdePerfil(lista: readonly OficioEnPerfil[]): OficioEnFormulario[] {
  return lista.map((o) => ({ oficioId: o.oficioId, propuestoId: o.propuestoId, nombre: o.nombre, anios: o.anios, exigeVerificado: o.exigeVerificado }))
}

export const ESTADO_OFICIO: Record<EstadoOficioPerfil, { texto: string; tono: 'exito' | 'alerta' | 'info' | 'peligro' | 'neutro' }> = {
  visible: { texto: 'Apareces', tono: 'exito' },
  falta_verificar: { texto: 'Falta verificarte', tono: 'alerta' },
  verificacion_en_revision: { texto: 'Verificación en revisión', tono: 'info' },
  otro_pendiente: { texto: 'En revisión', tono: 'info' },
  otro_rechazado: { texto: 'No aprobado', tono: 'peligro' },
  inactivo: { texto: 'Oficio desactivado', tono: 'neutro' },
}

export const NOMBRE_INSIGNIA: Record<InsigniaTrabajador, string> = {
  verificado: 'Verificado',
  nuevo: 'Nuevo',
  disponible_hoy: 'Disponible hoy',
}

export const anios = (n: number) => (n === 0 ? 'Menos de un año' : n === 1 ? '1 año' : `${n} años`)

/** "1 trabajo" / "6 trabajos" */
export const trabajos = (n: number) => (n === 1 ? '1 trabajo' : `${n} trabajos`)

/** RN-55: "Responde en unos 20 min" */
export function textoRespuesta(min: number | undefined): string | null {
  if (min === undefined) return null
  if (min < 60) return `Responde en unos ${Math.max(1, Math.round(min))} min`
  const h = Math.round(min / 60)
  return h === 1 ? 'Responde en más o menos 1 hora' : `Responde en unas ${h} horas`
}

/** `siguiente` en la URL solo puede ser una ruta interna. */
export function rutaInterna(v: unknown): string | null {
  return typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : null
}

// ---------- Entrega 4: publicaciones ----------

/** RN-56: "para cuándo" en palabras. */
export function textoCuando(c: CuandoPublicacion): string {
  if (c.tipo === 'hoy') return 'Para hoy'
  if (c.tipo === 'semana') return 'Esta semana'
  return `Para el ${dayjs(c.dia).format('dddd D [de] MMMM')}`
}

export function textoPresupuesto(p: number | 'a_convenir' | undefined): string | null {
  if (p === undefined) return null
  return p === 'a_convenir' ? 'Precio a convenir' : `Hasta ${dinero(p)}`
}

export const ESTADO_PUBLICACION: Record<EstadoPublicacion, { texto: string; tono: 'exito' | 'alerta' | 'neutro' | 'peligro' }> = {
  activa: { texto: 'Activa', tono: 'exito' },
  cerrada: { texto: 'Cerrada', tono: 'neutro' },
  vencida: { texto: 'Vencida', tono: 'alerta' },
  retirada: { texto: 'Retirada', tono: 'peligro' },
}

/** "Vence en 3 días", "Vence en 4 horas", "Venció". */
export function textoVence(venceEn: number, ahora: number): string {
  const falta = venceEn - ahora
  if (falta <= 0) return 'Venció'
  const horas = Math.ceil(falta / 3_600_000)
  if (horas < 24) return horas === 1 ? 'Vence en menos de 1 hora' : `Vence en ${horas} horas`
  const dias = Math.round(horas / 24)
  return dias === 1 ? 'Vence mañana' : `Vence en ${dias} días`
}
