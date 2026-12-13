// Cámara y galería. En web usa <input type="file" capture>; en Capacitor se cambia por
// @capacitor/camera. Las fotos se comprimen porque los datos simulados viven en localStorage.

export type Lente = 'trasera' | 'frontal'

export function tomarFoto(lente: Lente = 'trasera'): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.setAttribute('capture', lente === 'frontal' ? 'user' : 'environment')
    input.onchange = async () => {
      const archivo = input.files?.[0]
      resolve(archivo ? await comprimir(archivo) : null)
    }
    input.oncancel = () => resolve(null)
    input.click()
  })
}

export async function comprimir(archivo: Blob, ladoMax = 640, calidad = 0.6): Promise<string> {
  const canvas = await dibujarEscalada(archivo, ladoMax)
  return canvas.toDataURL('image/jpeg', calidad)
}

/** Dibuja la imagen en un canvas con su lado mayor de máximo `ladoMax` px (nunca la agranda). */
async function dibujarEscalada(archivo: Blob, ladoMax: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(archivo)
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = mal
      i.src = url
    })
    const escala = Math.min(1, ladoMax / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * escala)
    canvas.height = Math.round(img.height * escala)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

// ---------- V10: fotos que se guardan como archivo (La Plaza) ----------

export type OrigenFoto = 'camara' | 'galeria'

/** Abre la cámara (una foto) o la galería (hasta `maximo`). Devuelve [] si la persona cancela. */
export function elegirImagenes(origen: OrigenFoto, maximo: number): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    if (origen === 'camara') input.setAttribute('capture', 'environment')
    else input.multiple = maximo > 1
    input.onchange = () => resolve(Array.from(input.files ?? []).slice(0, Math.max(0, maximo)))
    input.oncancel = () => resolve([])
    input.click()
  })
}

export interface FotoComprimida {
  blob: Blob
  ancho: number
  alto: number
}

/** Comprime a JPEG como archivo (no como data URL), para guardarlo en IndexedDB (`archivos.ts`). */
export async function comprimirBlob(archivo: Blob, ladoMax: number, calidad: number): Promise<FotoComprimida> {
  const canvas = await dibujarEscalada(archivo, ladoMax)
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', calidad))
  if (!blob) throw new ErrorMedio('No pudimos procesar esa foto. Prueba con otra')
  return { blob, ancho: canvas.width, alto: canvas.height }
}

/** Foto de ejemplo como archivo, para probar sin cámara. */
export async function fotoDeEjemploArchivo(texto: string, color = '#0ea5e9'): Promise<Blob> {
  const respuesta = await fetch(fotoDeEjemplo(texto, color))
  return respuesta.blob()
}

/** Foto de ejemplo para probar sin cámara: un dibujo simple generado en canvas. */
export function fotoDeEjemplo(texto: string, color = '#f26b1d'): string {
  const c = document.createElement('canvas')
  c.width = 320
  c.height = 200
  const g = c.getContext('2d')
  if (!g) return ''
  g.fillStyle = color
  g.fillRect(0, 0, 320, 200)
  g.fillStyle = 'rgba(255,255,255,.9)'
  g.fillRect(16, 16, 288, 168)
  g.fillStyle = '#1d2230'
  g.font = 'bold 20px system-ui'
  g.fillText(texto, 32, 60)
  g.font = '14px system-ui'
  g.fillText('Foto simulada · DomiApp', 32, 90)
  return c.toDataURL('image/jpeg', 0.6)
}

// ---------- Video ----------

/** Error con un mensaje para mostrarle a la persona. */
export class ErrorMedio extends Error {}

/** Abre la cámara o la galería para un video corto. Devuelve null si la persona cancela. */
export function elegirVideo(maximoSeg: number, maximoBytes: number): Promise<{ archivo: Blob; segundos: number } | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'video/*'
    input.onchange = async () => {
      const archivo = input.files?.[0]
      if (!archivo) return resolve(null)
      try {
        if (archivo.size > maximoBytes) throw new ErrorMedio('Ese video pesa mucho. Graba uno más corto')
        const segundos = await duracionDe(archivo)
        // Medio segundo de tolerancia: las cámaras casi nunca cortan exacto.
        if (segundos > maximoSeg + 0.5) throw new ErrorMedio(`El video puede durar hasta ${maximoSeg} segundos`)
        resolve({ archivo, segundos: Math.max(1, Math.round(segundos)) })
      } catch (e) {
        reject(e)
      }
    }
    input.oncancel = () => resolve(null)
    input.click()
  })
}

/** Duración en segundos. Los webm grabados en el navegador la traen infinita hasta que se buscan al final. */
function duracionDe(archivo: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(archivo)
    const v = document.createElement('video')
    const fin = (fn: () => void) => {
      URL.revokeObjectURL(url)
      fn()
    }
    v.preload = 'metadata'
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration)) return fin(() => resolve(v.duration))
      v.ondurationchange = () => Number.isFinite(v.duration) && fin(() => resolve(v.duration))
      v.currentTime = 1e9
    }
    v.onerror = () => fin(() => reject(new ErrorMedio('No pudimos abrir ese video. Prueba con otro')))
    v.src = url
  })
}

/** Video de ejemplo para probar sin cámara: 3 segundos dibujados en un canvas. */
export async function videoDeEjemplo(texto: string): Promise<{ archivo: Blob; segundos: number }> {
  const c = document.createElement('canvas')
  c.width = 320
  c.height = 240
  const g = c.getContext('2d')
  if (!g || typeof MediaRecorder === 'undefined' || !c.captureStream) throw new ErrorMedio('Este navegador no puede simular el video')
  const grabadora = new MediaRecorder(c.captureStream(15))
  const partes: Blob[] = []
  grabadora.ondataavailable = (e) => e.data.size && partes.push(e.data)
  const listo = new Promise<void>((ok) => (grabadora.onstop = () => ok()))
  let n = 0
  const pintar = () => {
    g.fillStyle = '#1d2230'
    g.fillRect(0, 0, 320, 240)
    g.fillStyle = '#f26b1d'
    g.beginPath()
    g.arc(30 + ((n * 8) % 260), 170, 18, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = 'white'
    g.font = 'bold 18px system-ui'
    g.fillText(texto, 20, 60)
    g.font = '13px system-ui'
    g.fillText('Video simulado · DomiApp', 20, 86)
    n++
  }
  pintar()
  grabadora.start()
  const reloj = setInterval(pintar, 66)
  await new Promise((r) => setTimeout(r, 3000))
  clearInterval(reloj)
  grabadora.stop()
  await listo
  return { archivo: new Blob(partes, { type: grabadora.mimeType || 'video/webm' }), segundos: 3 }
}
