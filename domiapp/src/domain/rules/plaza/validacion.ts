// V10, La Plaza: validación de una publicación nueva o editada (RN-67, RN-68, RN-74, RN-79, RN-80;
// CU-92, CU-93, CU-94). Devuelve el mensaje para el usuario o null. Funciones puras.
import { CONFIG } from '@/domain/config'
import type { MedioPlaza, PerfilPlaza, SeccionPlaza } from '@/domain/types'
import { categoriasPermitidas, esVerificado, puedePublicarEn } from './niveles'

const P = CONFIG.plaza

export const SECCIONES_PLAZA: readonly SeccionPlaza[] = ['noticia', 'comunidad', 'mercado']

export interface DatosAValidar {
  seccion: SeccionPlaza
  categoria: string
  titulo?: string
  texto: string
  /** null = a convenir; undefined = no lo dijo. */
  precio?: number | null
  medios: readonly Pick<MedioPlaza, 'tipo' | 'duracionSeg'>[]
}

export function nombreCategoria(seccion: SeccionPlaza, id: string): string {
  return P.categorias[seccion]?.find((c) => c.id === id)?.nombre ?? id
}

export function errorPublicacion(d: DatosAValidar, perfil: Pick<PerfilPlaza, 'verificacion' | 'rol'>): string | null {
  if (!SECCIONES_PLAZA.includes(d.seccion)) return 'Elige dónde publicar'
  if (!puedePublicarEn(d.seccion, perfil)) return 'En Noticias solo publican entidades oficiales, reporteros verificados y el equipo de DomiApp'
  if (!P.categorias[d.seccion].some((c) => c.id === d.categoria)) return 'Elige una categoría'
  if (!categoriasPermitidas(d.seccion, perfil).some((c) => c.id === d.categoria)) return 'Esa categoría es solo para negocios verificados'

  const texto = d.texto?.trim() ?? ''
  if (texto.length < P.minCaracteresPublicacion) return `Escribe un poco más (mínimo ${P.minCaracteresPublicacion} caracteres)`
  if (texto.length > P.maxCaracteresPublicacion) return `El texto es muy largo (máximo ${P.maxCaracteresPublicacion.toLocaleString('es-CO')} caracteres)`

  if (d.seccion === 'mercado') {
    const titulo = d.titulo?.trim() ?? ''
    if (titulo.length < P.minCaracteresTitulo) return 'Ponle un título a lo que vendes'
    if (titulo.length > P.maxCaracteresTitulo) return `El título es muy largo (máximo ${P.maxCaracteresTitulo} caracteres)`
    if (d.precio === undefined) return 'Escribe el precio o marca "A convenir"'
    if (d.precio !== null && (!Number.isInteger(d.precio) || d.precio <= 0 || d.precio > P.maxPrecioMercado)) return 'Revisa el precio'
    if (d.medios.length < 1) return 'Sube al menos una foto de lo que vendes'
  }

  if (d.medios.length > P.maxFotos) return `Puedes subir hasta ${P.maxFotos} fotos`
  for (const m of d.medios) {
    if (m.tipo !== 'video') continue
    if (!esVerificado(perfil as PerfilPlaza)) return 'Solo las cuentas verificadas pueden subir video'
    if ((m.duracionSeg ?? 0) > P.maxSegundosVideo) return `El video puede durar hasta ${P.maxSegundosVideo} segundos`
  }
  return null
}
