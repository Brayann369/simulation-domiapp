// Grabar notas de voz. En web usa MediaRecorder, que solo funciona en localhost o con HTTPS; en
// Capacitor se cambia por un plugin de grabación con las mismas funciones.
import { ErrorMedio } from './camera'

export interface Grabacion {
  /** Termina y entrega el audio. */
  terminar(): Promise<{ archivo: Blob; segundos: number }>
  /** Suelta el micrófono sin guardar nada. */
  cancelar(): void
}

function mensajeDeError(e: unknown): string {
  const nombre = e instanceof DOMException ? e.name : ''
  if (nombre === 'NotAllowedError' || nombre === 'SecurityError') return 'Danos permiso para usar el micrófono y vuelve a intentar'
  if (nombre === 'NotFoundError') return 'No encontramos un micrófono en este equipo'
  if (nombre === 'NotReadableError') return 'Otra aplicación está usando el micrófono'
  return 'No pudimos grabar. Intenta de nuevo'
}

const FORMATOS = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm']

export async function grabarAudio(): Promise<Grabacion> {
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia)
    throw new ErrorMedio(
      window.isSecureContext ? 'Este navegador no puede grabar audio' : 'Para grabar audio abre la app con HTTPS',
    )
  let flujo: MediaStream
  try {
    flujo = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch (e) {
    throw new ErrorMedio(mensajeDeError(e))
  }
  const soltar = () => flujo.getTracks().forEach((p) => p.stop())
  try {
    const mimeType = FORMATOS.find((f) => MediaRecorder.isTypeSupported(f))
    const grabadora = new MediaRecorder(flujo, mimeType ? { mimeType } : undefined)
    const partes: Blob[] = []
    grabadora.ondataavailable = (e) => e.data.size && partes.push(e.data)
    grabadora.start()
    const inicio = performance.now()
    return {
      async terminar() {
        const segundos = Math.max(1, Math.round((performance.now() - inicio) / 1000))
        if (grabadora.state !== 'inactive') {
          const listo = new Promise<void>((ok) => (grabadora.onstop = () => ok()))
          grabadora.stop()
          await listo
        }
        soltar()
        const archivo = new Blob(partes, { type: grabadora.mimeType || 'audio/webm' })
        if (!archivo.size) throw new ErrorMedio('No se grabó nada. Intenta de nuevo')
        return { archivo, segundos }
      },
      cancelar() {
        if (grabadora.state !== 'inactive') grabadora.stop()
        soltar()
      },
    }
  } catch (e) {
    soltar()
    throw new ErrorMedio(mensajeDeError(e))
  }
}

/** Audio de ejemplo para probar sin micrófono: tres tonos en un WAV de 3 segundos. */
export function audioDeEjemplo(): { archivo: Blob; segundos: number } {
  const tasa = 8000
  const n = tasa * 3
  const v = new DataView(new ArrayBuffer(44 + n * 2))
  const texto = (p: number, s: string) => [...s].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)))
  texto(0, 'RIFF')
  v.setUint32(4, 36 + n * 2, true)
  texto(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, tasa, true)
  v.setUint32(28, tasa * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  texto(36, 'data')
  v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const hz = [440, 554, 659][Math.floor(i / tasa)]!
    const envolvente = Math.min(1, (tasa - (i % tasa)) / 2000)
    v.setInt16(44 + i * 2, Math.sin((i / tasa) * hz * Math.PI * 2) * 7000 * envolvente, true)
  }
  return { archivo: new Blob([v.buffer], { type: 'audio/wav' }), segundos: 3 }
}
