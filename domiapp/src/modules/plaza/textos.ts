// V10, La Plaza: textos y nombres que comparten las pantallas (secciones, estados, insignias, precio).
import type { RouteLocationRaw } from 'vue-router'
import type { AutorPlazaVista, SancionPlazaVista } from '@/api'
import { dinero, fechaHora } from '@/domain/formato'
import type { EstadoPublicacionPlaza, EstadoReportePlaza, MotivoDenunciaPlaza, SeccionPlaza, TipoSancionPlaza, Usuario, VerificacionPlaza } from '@/domain/types'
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

// --- Fase 3 ---

/** P13, sección 16 (borrador que revisará un abogado). */
export const REGLAS_PLAZA = {
  titulo: 'Reglas de La Plaza',
  intro: 'La Plaza es de todos los vecinos. Para que siga siendo útil y respetuosa, al publicar aceptas estas reglas:',
  reglas: [
    'Publica solo lo que sea cierto. Si no estás seguro, pregúntalo en Comunidad en vez de darlo como noticia.',
    'No publiques fotos ni videos de heridos, fallecidos o víctimas.',
    'No publiques fotos de niños, niñas o adolescentes en situaciones delicadas.',
    'No anuncies la muerte de nadie sin confirmación de su familia o de una fuente oficial.',
    'No acuses a nadie con nombre propio. Si fuiste víctima de un delito, denúncialo ante la Policía o la Fiscalía.',
    'Nada de insultos, amenazas, burlas ni discriminación.',
    'No hagas propaganda política.',
    'En el Mercado no vendas armas, medicamentos, pólvora, animales silvestres ni licor.',
    'DomiApp no participa en los pagos entre compradores y vendedores. Revisa el producto antes de pagar.',
    'Si ves algo que rompe estas reglas, toca Denunciar.',
  ],
  cierre: 'Quien no cumpla puede perder sus publicaciones, quedar suspendido o ser bloqueado.',
} as const

/** CU-103: motivos de la hoja de denuncia, en el orden de P13. */
export const MOTIVO_DENUNCIA: Record<MotivoDenunciaPlaza, string> = {
  falso: 'Es falso',
  ofensivo: 'Es ofensivo',
  victimas_o_menores: 'Muestra víctimas o menores',
  estafa: 'Es una estafa',
  prohibido: 'Producto prohibido',
  spam: 'Spam o publicidad repetida',
  otro: 'Otro motivo',
}

export const TIPO_SANCION: Record<TipoSancionPlaza, string> = { un_dia: '1 día', siete_dias: '7 días', permanente: 'Permanente' }

/** "hasta el 14 dic, 10:00 a. m." o "de forma permanente". */
export const hastaSancion = (s: Pick<SancionPlazaVista, 'hasta'>) => (s.hasta === null ? 'de forma permanente' : `hasta el ${fechaHora(s.hasta)}`)

/** Aviso para quien está sancionado (RN-85). */
export const textoSancion = (s: SancionPlazaVista) => `No puedes publicar, comentar ni denunciar en La Plaza ${hastaSancion(s)}. Motivo: ${s.motivo}`

// --- Fase 4 ---

/** CU-104: cómo ve el domiciliario el estado de su reporte. */
export const ESTADO_REPORTE: Record<EstadoReportePlaza, { texto: string; tono: Tono }> = {
  nuevo: { texto: 'En revisión', tono: 'alerta' },
  publicado: { texto: 'Publicado', tono: 'exito' },
  descartado: { texto: 'No se publicó', tono: 'neutro' },
}

/** Aviso de seguridad de la pantalla de reporte (P13, sección 15). */
export const AVISO_REPORTE = 'Solo con la moto detenida. No fotografíes heridos.'
