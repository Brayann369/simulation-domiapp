// Comentarios de muestra para el perfil de los responsables (solo la demo): completan los reales cuando
// un domiciliario tiene pocos. Siempre los mismos para cada uno, sin nombres de clientes.
import { TIEMPO } from '@/domain/config'

const BUENOS = [
  'Muy amable y puntual. Me trajo el recibo bien guardado.',
  'Pagó la luz y me mandó la foto del recibo enseguida.',
  'Responsable con la plata, me devolvió el cambio exacto.',
  'Llegó rápido y fue muy respetuoso.',
  'Me avisó por el chat cuando hizo la fila. Excelente.',
  'Muy confiable, ya le he pedido varias veces.',
  'Cuidadoso y amable. Lo recomiendo.',
  'Hizo la consignación sin problema y volvió con el comprobante.',
]
const REGULARES = ['Todo bien, aunque se demoró un poco en la fila.', 'Cumplió, pero casi no contestaba el chat.']

function semilla(id: string): number {
  return [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7)
}

export function comentariosDeMuestra(prestadorId: string, calificacion: number, ahora: number): { estrellas: number; texto: string; en: number }[] {
  const n = semilla(prestadorId)
  const r = Array.from({ length: 4 }, (_, i) => ({
    estrellas: 5,
    texto: BUENOS[(n + i * 3) % BUENOS.length]!,
    en: ahora - (i * 4 + 1 + (n % 3)) * TIEMPO.DIA,
  }))
  // Quien tiene menos de 4,8 también tiene algún comentario regular.
  if (calificacion < 4.8) r[2] = { ...r[2]!, estrellas: 4, texto: REGULARES[n % REGULARES.length]! }
  return r
}
