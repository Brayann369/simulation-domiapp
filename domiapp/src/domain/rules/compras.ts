// "Mandado de compras" de los Diseños 2 y 3 (los que traen `preferenciasCompra`): qué fila vale, cómo se
// llama la que no tiene texto, lugares distintos, tarifa base con recargos y resumen. Funciones puras.
import { CONFIG } from '@/domain/config'
import type { ItemCompra, PreferenciasCompra, Servicio, SubtipoMandado, TipoServicio } from '@/domain/types'
import { recargoCompras } from './tarifa'

/** Fila tal como la llena el cliente. */
export type FilaCompra = Pick<ItemCompra, 'cantidad' | 'lugar' | 'foto' | 'audio'> & { texto?: string }

/** Compras pedidas con los Diseños 2 y 3. Las del Diseño 1 no traen `preferenciasCompra` y siguen como siempre. */
export function conListaDetallada(t: { tipo: TipoServicio; subtipo?: SubtipoMandado; preferenciasCompra?: PreferenciasCompra }): boolean {
  return t.tipo === 'mandado' && t.subtipo === 'compras' && Boolean(t.preferenciasCompra)
}

export function filaVacia(f: FilaCompra): boolean {
  return !f.texto?.trim() && !f.cantidad?.trim() && !f.lugar?.trim() && !f.foto && !f.audio
}

/**
 * Una fila vale con el nombre, con solo un audio, o con una foto y la cantidad. Devuelve qué le falta,
 * o null si está bien (o vacía: esas se ignoran).
 */
export function errorDeFila(f: FilaCompra): string | null {
  if (filaVacia(f) || f.texto?.trim() || f.audio) return null
  if (f.foto) return f.cantidad?.trim() ? null : 'Con solo la foto falta la cantidad'
  return 'Escribe qué es, o agrega una foto o un audio'
}

/** Nombre para mostrar: lo escrito o, si no hay texto, su número y de qué es. `n` empieza en 1. */
export function nombreDeFila(f: FilaCompra, n: number): string {
  return f.texto?.trim() || `Producto ${n} (${f.audio ? 'audio' : 'foto'})`
}

/**
 * "Jabón de polvo, 2 kg, Ara" → nombre, cantidad y lugar. Solo separa si después de la primera coma viene una
 * cantidad; "arroz, lentejas y frijol" queda tal cual.
 */
export function leerRenglon(escrito: string): { texto: string; cantidad?: string; lugar?: string } {
  const todo = escrito.trim()
  const [texto, cantidad, ...resto] = todo.split(',').map((x) => x.trim())
  if (!texto || !cantidad || !/^(\d|un|una|media|medio|dos|tres|cuatro|cinco|seis)(?![a-záéíóúñ])|^\d/i.test(cantidad)) return { texto: todo }
  const lugar = resto.filter(Boolean).join(', ')
  return lugar ? { texto, cantidad, lugar } : { texto, cantidad }
}

const clave = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/** Lugares sin repetir, como se escribieron la primera vez: "Ara" y "ara" son el mismo. */
export function lugaresDe(filas: { lugar?: string }[]): string[] {
  const r = new Map<string, string>()
  for (const f of filas) {
    const l = f.lugar?.replace(/\s+/g, ' ').trim()
    if (l && !r.has(clave(l))) r.set(clave(l), l)
  }
  return [...r.values()]
}

/** Filas como quedan en el servicio: sin vacías, con nombre, y el mismo lugar escrito igual. */
export function normalizarFilas(filas: FilaCompra[]): ItemCompra[] {
  const llenas = filas.filter((f) => !filaVacia(f))
  const lugares = lugaresDe(llenas)
  return llenas.map((f, k) => {
    const i: ItemCompra = { id: `i${k + 1}`, texto: nombreDeFila(f, k + 1).slice(0, 120) }
    const cantidad = f.cantidad?.trim().slice(0, 40)
    const lugar = f.lugar?.trim() && lugares.find((l) => clave(l) === clave(f.lugar!))
    if (cantidad) i.cantidad = cantidad
    if (lugar) i.lugar = lugar.slice(0, 60)
    if (f.foto) i.foto = f.foto
    if (f.audio) i.audio = { ...f.audio }
    return i
  })
}

/** Base cuando no se puede medir el recorrido: el mínimo del mandado más los recargos de siempre. */
export function tarifaBaseCompras(lugares: number, renglones: number): number {
  return Math.min(CONFIG.tarifas.mandadoMax, CONFIG.tarifas.mandadoMin + recargoCompras(lugares, renglones))
}

/** Ya marcó al menos una compra: desde ahí no se cambia el precio del mandado. */
export function empezoAComprar(s: Pick<Servicio, 'listaCompras'>): boolean {
  return (s.listaCompras ?? []).some((i) => i.comprado)
}

export const SI_NO_HAY: Record<PreferenciasCompra['siNoHay'], { cliente: string; domiciliario: string }> = {
  preguntar: { cliente: 'Pregúntame por el chat', domiciliario: 'Pregúntale al cliente por el chat' },
  parecido: { cliente: 'Trae algo parecido', domiciliario: 'Lleva algo parecido' },
  no_llevar: { cliente: 'No lo compres', domiciliario: 'No lo compres' },
}

/** Primer mensaje del chat. La lista va en su propio mensaje, con las fotos y audios de cada producto. */
export function resumenDeCompras(s: Servicio, p: PreferenciasCompra): string {
  const n = s.listaCompras?.length ?? 0
  const lineas = [
    `Mandado de compras: ${n} ${n === 1 ? 'producto' : 'productos'}`,
    `Entrega: ${s.destino.texto}${s.destino.sinPunto ? ' (no está en el mapa)' : ''}`,
  ]
  if (s.destino.referencia?.texto) lineas.push(`Referencia de la entrega: ${s.destino.referencia.texto}`)
  lineas.push(`Si no hay algo: ${SI_NO_HAY[p.siNoHay].cliente.toLowerCase()}`)
  if (p.pasaTope) lineas.push(`Creo que pasa de $${CONFIG.adelantoMaximo.toLocaleString('es-CO')}: acordemos cómo hacemos antes de comprar`)
  if (s.notas) lineas.push(`Notas: ${s.notas}`)
  return lineas.join('\n')
}
