// V10, La Plaza (P13), Fase 3: filtro de palabras prohibidas (insultos y propaganda, RN-81). Compara sin
// tildes ni mayúsculas (reutiliza `normalizar` de Trabajos) y sin letras repetidas, para que
// "Imbéciiil" y "imbecil" sean lo mismo. La lista la mantiene el administrador desde PlazaSim.
import { normalizar } from '@/domain/rules/oficios'

/** "Imbéciiil!!" → "imbecil". Las letras seguidas iguales cuentan como una (en el texto y en la lista). */
export function normalizarFiltro(texto: string): string {
  return normalizar(texto).replace(/([a-z0-9])\1+/g, '$1')
}

/**
 * La entrada de la lista que aparece en el texto, o null. Una palabra se compara con palabras
 * completas ("puta" no salta en "computador"); una frase ("vote por"), con palabras seguidas.
 */
export function palabraProhibida(texto: string, lista: readonly string[]): string | null {
  const t = ` ${normalizarFiltro(texto)} `
  for (const entrada of lista) {
    const e = normalizarFiltro(entrada)
    if (e && t.includes(` ${e} `)) return entrada
  }
  return null
}

/** Lista para guardar: sin vacíos ni repetidas (comparando ya normalizadas), en minúsculas y ordenada. */
export function limpiarLista(lista: readonly string[]): string[] {
  const vistas = new Set<string>()
  const fuera: string[] = []
  for (const bruta of lista) {
    const entrada = bruta.trim().toLowerCase().replace(/\s+/g, ' ')
    const clave = normalizarFiltro(entrada)
    if (!clave || vistas.has(clave)) continue
    vistas.add(clave)
    fuera.push(entrada)
  }
  return fuera.sort((a, b) => a.localeCompare(b, 'es'))
}

/** Mensaje para la persona (código `texto_no_permitido`). */
export const mensajeFiltro = (entrada: string) =>
  `"${entrada}" no se permite en La Plaza. Cámbialo para continuar (regla 6: nada de insultos ni propaganda).`
