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
    return canvas.toDataURL('image/jpeg', calidad)
  } finally {
    URL.revokeObjectURL(url)
  }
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
