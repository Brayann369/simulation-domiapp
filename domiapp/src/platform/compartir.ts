// Compartir texto. En web usa Web Share y, si no existe o falla, copia al portapapeles;
// en Capacitor se cambia por @capacitor/share.
import { copiar } from './portapapeles'

export type ResultadoCompartir = 'compartido' | 'copiado' | 'cancelado' | 'fallo'

export async function compartir(texto: string, titulo?: string): Promise<ResultadoCompartir> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: titulo, text: texto })
      return 'compartido'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado'
      // sigue con el respaldo
    }
  }
  return (await copiar(texto)) ? 'copiado' : 'fallo'
}
