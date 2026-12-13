// V10, La Plaza: textos y nombres que comparten las pantallas (secciones, estados, insignias, precio).
import type { RouteLocationRaw } from 'vue-router'
import type { AutorPlazaVista } from '@/api'
import { dinero } from '@/domain/formato'
import type { EstadoPublicacionPlaza, SeccionPlaza, Usuario, VerificacionPlaza } from '@/domain/types'
import { esPrestador } from '@/domain/types'

export const SECCIONES: readonly { id: SeccionPlaza; texto: string; slug: string }[] = [
  { id: 'noticia', texto: 'Noticias', slug: 'noticias' },
  { id: 'comunidad', texto: 'Comunidad', slug: 'comunidad' },
  { id: 'mercado', texto: 'Mercado', slug: 'mercado' },
]

export const NOMBRE_SECCION: Record<SeccionPlaza, string> = { noticia: 'Noticias', comunidad: 'Comunidad', mercado: 'Mercado' }

/** `?seccion=` de la URL → sección (Noticias por defecto). */
export function seccionDeSlug(slug: unknown): SeccionPlaza {
  return SECCIONES.find((s) => s.slug === slug || s.id === slug)?.id ?? 'noticia'
}

export const slugDe = (s: SeccionPlaza) => SECCIONES.find((x) => x.id === s)!.slug

type Tono = 'neutro' | 'marca' | 'exito' | 'alerta' | 'peligro' | 'info'

export const ESTADO_PLAZA: Record<EstadoPublicacionPlaza, { texto: string; tono: Tono; detalle: string }> = {
  pendiente: { texto: 'En revisión', tono: 'alerta', detalle: 'Un moderador la está revisando. Te avisamos cuando salga.' },
  publicada: { texto: 'Publicada', tono: 'exito', detalle: 'Ya la ven tus vecinos.' },
  rechazada: { texto: 'Rechazada', tono: 'peligro', detalle: 'No la publicamos.' },
  oculta: { texto: 'Oculta', tono: 'alerta', detalle: 'Está oculta mientras un moderador la revisa.' },
  vendida: { texto: 'Vendida', tono: 'neutro', detalle: 'La marcaste como vendida.' },
  vencida: { texto: 'Vencida', tono: 'neutro', detalle: 'Pasaron 30 días y salió del Mercado.' },
  eliminada: { texto: 'Eliminada', tono: 'neutro', detalle: 'Ya no se muestra.' },
}

export const INSIGNIA: Record<VerificacionPlaza, string | null> = {
  ninguna: null,
  entidad: 'Entidad oficial',
  reportero: 'Reportero verificado',
  negocio: 'Negocio verificado',
}

/** RN-84: siempre con nombre; las cuentas verificadas con su nombre oficial. */
export const nombreDe = (a: AutorPlazaVista) => a.nombreVerificado ?? a.nombre

export function textoPrecio(precio: number | null | undefined): string | null {
  if (precio === undefined) return null
  return precio === null ? 'A convenir' : dinero(precio)
}

/** Inicio de La Plaza según la app (clientes o prestadores). */
export function rutaPlaza(u: Usuario | null, query?: Record<string, string>): RouteLocationRaw {
  return { name: u && esPrestador(u) ? 'p-plaza' : 'c-plaza', query }
}
