// "Llevarme" con destino opcional, "Recoger un paquete" y "Mandado de compras" (Diseños 2 y 3): direcciones sin punto en el mapa,
// referencias, tarifa base y resumen para el chat. Funciones puras.
//
// Si falta el destino, o una dirección no tiene punto exacto, no se puede medir el trayecto: se cobra la
// tarifa base del pueblo y, hasta validar el código de recogida, el prestador puede proponer otro precio.
// Si un punto conocido queda fuera del pueblo, el precio es por acordar, como siempre (RN-34).
import { CONFIG } from '@/domain/config'
import type { CargaAcarreo, DireccionGuardada, Lugar, PagoEncargado, Paquete, PorteMoto, PreferenciasCompra, Punto, Referencia, Servicio, SubtipoMandado, TipoServicio, Viajero } from '@/domain/types'
import { conListaDetallada, empezoAComprar, resumenDeCompras, tarifaBaseCompras } from './compras'
import { conPagoAbierto, DONDE_MAS_CERCA, resumenDePago } from './pago'
import { conCargaDetallada, DESCARGA_POR_DEFINIR, resumenDeAcarreo } from './acarreo'
import { TEXTO_DONDE_VENDEDOR } from './plaza/mercado'

export const DESTINO_POR_DEFINIR = 'Destino por definir'
export const TARIFA_BASE = CONFIG.tarifas.minimoPueblo

/** Lo que se cobra cuando no se puede medir el trayecto: el mínimo del servicio dentro del pueblo. */
export function tarifaBaseDe(tipo: TipoServicio): number {
  return tipo === 'mandado' ? CONFIG.tarifas.mandadoMin : TARIFA_BASE
}

/** La misma base para un servicio ya creado; las compras suman sus recargos por lugares y productos. */
export function tarifaBaseDelServicio(s: Pick<Servicio, 'tipo' | 'subtipo' | 'lugares' | 'listaCompras'>): number {
  return s.tipo === 'mandado' && s.subtipo === 'compras' ? tarifaBaseCompras(s.lugares?.length ?? 0, s.listaCompras?.length ?? 0) : tarifaBaseDe(s.tipo)
}

export interface Trayecto {
  tipo: TipoServicio
  subtipo?: SubtipoMandado
  origen: Lugar
  destino: Lugar
  destinoPorDefinir?: boolean
  viajero?: Viajero
  moto?: PorteMoto
  paquete?: Paquete
  preferenciasCompra?: PreferenciasCompra
  pago?: PagoEncargado
  carga?: CargaAcarreo
}

/** Paquete pedido con los Diseños 2 y 3. Los del Diseño 1 no traen `paquete` y siguen como siempre. */
export function conPaquete(t: Pick<Trayecto, 'tipo' | 'subtipo' | 'paquete'>): boolean {
  return t.tipo === 'mandado' && (t.subtipo ?? 'paquete') === 'paquete' && Boolean(t.paquete)
}

/** Sin texto, foto, video ni audio. */
export function referenciaVacia(r?: Referencia): boolean {
  return !r || (!r.texto?.trim() && !r.foto && !r.video && !r.audio)
}

/** Deja solo lo que tiene contenido, o undefined si no hay nada. */
export function limpiarReferencia(r?: Referencia): Referencia | undefined {
  if (!r || referenciaVacia(r)) return undefined
  const limpia: Referencia = {}
  const texto = r.texto?.trim()
  if (texto) limpia.texto = texto.slice(0, CONFIG.referencia.maximoTexto)
  if (r.foto) limpia.foto = r.foto
  if (r.video) limpia.video = r.video
  if (r.audio) limpia.audio = r.audio
  return limpia
}

/** Una dirección escrita a mano necesita al menos una ayuda para que el domiciliario llegue. */
export function faltaReferencia(l: Lugar): boolean {
  return Boolean(l.sinPunto) && referenciaVacia(l.referencia)
}

function limpiarLugar(l: Lugar, centro: Punto): Lugar {
  const r: Lugar = { texto: l.texto.trim(), punto: { ...(l.sinPunto ? centro : l.punto) } }
  if (l.sinPunto) r.sinPunto = true
  const ref = limpiarReferencia(l.referencia)
  if (ref) r.referencia = ref
  return r
}

/**
 * Trayecto tal como queda en el servicio. Estos datos solo existen en "Llevarme", en el paquete y las
 * compras de los Diseños 2 y 3 (que siempre tienen destino) y en el pago y el acarreo del Diseño 2; en los demás tipos se ignoran. Sin destino,
 * `destino` repite el punto de recogida para poder simular el recorrido.
 */
export function normalizarTrayecto<T extends Trayecto>(t: T, centro: Punto): T {
  if (conPaquete(t) || conListaDetallada(t)) {
    return {
      ...t,
      paquete: conPaquete(t) ? t.paquete : undefined,
      preferenciasCompra: conListaDetallada(t) ? t.preferenciasCompra : undefined,
      origen: limpiarLugar(t.origen, centro),
      destino: limpiarLugar(t.destino, centro),
      destinoPorDefinir: undefined,
      viajero: undefined,
      moto: undefined,
    }
  }
  if (conPagoAbierto(t)) {
    // Pago del Diseño 2: sin dirección de pago, el domiciliario elige dónde.
    const origen = limpiarLugar(t.origen, centro)
    const destino = t.destinoPorDefinir ? { texto: DONDE_MAS_CERCA, punto: { ...origen.punto } } : limpiarLugar(t.destino, centro)
    return { ...t, origen, destino, viajero: undefined, moto: undefined, paquete: undefined, preferenciasCompra: undefined }
  }
  if (conCargaDetallada(t)) {
    // Acarreo del Diseño 2: sin descarga, se acuerda por el chat.
    const origen = limpiarLugar(t.origen, centro)
    const destino = t.destinoPorDefinir ? { texto: DESCARGA_POR_DEFINIR, punto: { ...origen.punto } } : limpiarLugar(t.destino, centro)
    return { ...t, origen, destino, viajero: undefined, moto: undefined, paquete: undefined, preferenciasCompra: undefined }
  }
  if (t.tipo !== 'personas') {
    return {
      ...t,
      origen: { texto: t.origen.texto, punto: t.origen.punto },
      destino: { texto: t.destino.texto, punto: t.destino.punto },
      destinoPorDefinir: undefined,
      viajero: undefined,
      moto: undefined,
      paquete: undefined,
      preferenciasCompra: undefined,
    }
  }
  const origen = limpiarLugar(t.origen, centro)
  const destino = t.destinoPorDefinir ? { texto: DESTINO_POR_DEFINIR, punto: { ...origen.punto } } : limpiarLugar(t.destino, centro)
  return { ...t, origen, destino, paquete: undefined, preferenciasCompra: undefined }
}

/** Puntos que sí se conocen: los únicos que sirven para saber si es fuera del pueblo. */
export function puntosConocidos(t: Trayecto): Punto[] {
  const r: Punto[] = []
  if (!t.origen.sinPunto) r.push(t.origen.punto)
  if (!t.destinoPorDefinir && !t.destino.sinPunto) r.push(t.destino.punto)
  return r
}

/** No se puede medir el trayecto. */
export function trayectoIncierto(t: Trayecto): boolean {
  return puntosConocidos(t).length < 2
}

/** El prestador puede proponer un precio distinto de la base hasta validar el código de recogida o, en compras, hasta la primera compra. */
export function puedeAcordarOtroPrecio(s: Servicio): boolean {
  return Boolean(s.tarifaBase) && !s.precioAcordado && s.estado === 'en_camino_recoger' && !empezoAComprar(s)
}

/** Punto aproximado de la etapa actual: no hay a dónde navegar ni cómo saber si ya llegó. */
export function lugarIncierto(s: Servicio, haciaOrigen: boolean): boolean {
  return haciaOrigen ? Boolean(s.origen.sinPunto) : Boolean(s.destinoPorDefinir || s.destino.sinPunto)
}

/** Dirección guardada → lugar del servicio, con su referencia. */
export function lugarDeGuardada(g: DireccionGuardada): Lugar {
  const l: Lugar = { texto: `${g.etiqueta} · ${g.texto}`, punto: { ...g.punto } }
  if (g.sinPunto) l.sinPunto = true
  const ref = limpiarReferencia({ texto: g.referencia, ...g.adjuntos })
  if (ref) l.referencia = ref
  return l
}

const QUIEN: Record<Viajero['quien'], string> = { yo: 'Yo', nino: 'Un niño', otra: 'Otra persona' }

export function textoViajero(v: Viajero): string {
  return v.quien === 'otra' && v.nombre ? v.nombre : QUIEN[v.quien]
}

export const NOMBRE_MOTO: Record<PorteMoto, string> = { grande: 'Moto grande', bajita: 'Moto bajita' }

/** Aviso para el cliente cuando no le tocó la moto que prefería. */
export function avisoOtraMoto(pedida: PorteMoto | undefined, v: { tipo: string; porte?: PorteMoto }): string | null {
  if (!pedida || (v.tipo === 'moto' && v.porte === pedida)) return null
  const va = v.tipo === 'moto' ? (v.porte ? `una ${NOMBRE_MOTO[v.porte].toLowerCase()}` : 'otra moto') : `un ${v.tipo}`
  return `Pediste ${NOMBRE_MOTO[pedida].toLowerCase()}, pero no había. Va ${va}.`
}

/** A quién le cobra el domiciliario, visto por él. */
export const NOMBRE_PAGA: Record<Paquete['paga'], string> = { cliente: 'Quien hizo el pedido', recibe: 'Quien recibe' }

function resumenDePaquete(s: Servicio, paquete: Paquete): string {
  const lineas = [`Paquete: ${s.descripcion ?? 'no dijo qué se lleva'}`]
  const lugar = (l: Lugar, nombre: string, de: string) => {
    lineas.push(`${nombre}: ${l.texto}${l.sinPunto ? ' (no está en el mapa)' : ''}`)
    if (l.referencia?.texto) lineas.push(`Referencia de la ${de}: ${l.referencia.texto}`)
  }
  // V10, La Plaza (RN-88): el resumen lo ve también el comprador; el domiciliario ve la dirección en su pantalla.
  if (s.plaza) lineas.push(`Recogida: ${TEXTO_DONDE_VENDEDOR}. La dirección está en tu pantalla del servicio.`)
  else lugar(s.origen, 'Recogida', 'recogida')
  lugar(s.destino, 'Entrega', 'entrega')
  if (s.recibe) lineas.push(`Lo recibe: ${s.recibe.nombre}`)
  lineas.push(`Paga: ${NOMBRE_PAGA[paquete.paga].toLowerCase()}`)
  if (s.notas) lineas.push(`Notas: ${s.notas}`)
  return lineas.join('\n')
}

/** Primer mensaje del chat: lo que el cliente escogió, en texto. Los adjuntos van en mensajes aparte. */
export function resumenParaChat(s: Servicio): string {
  if (s.paquete) return resumenDePaquete(s, s.paquete)
  if (s.preferenciasCompra) return resumenDeCompras(s, s.preferenciasCompra)
  if (s.pago && conPagoAbierto(s)) return resumenDePago(s, s.pago)
  if (s.carga && conCargaDetallada(s)) return resumenDeAcarreo(s, s.carga)
  const lineas = [`Viaja: ${s.viajero ? textoViajero(s.viajero) : QUIEN.yo}`]
  if (s.recibe) lineas.push(`Lo recibe: ${s.recibe.nombre}`)
  lineas.push(`Recogida: ${s.origen.texto}${s.origen.sinPunto ? ' (no está en el mapa)' : ''}`)
  if (s.origen.referencia?.texto) lineas.push(`Referencia de la recogida: ${s.origen.referencia.texto}`)
  lineas.push(`Destino: ${s.destinoPorDefinir ? 'por definir' : `${s.destino.texto}${s.destino.sinPunto ? ' (no está en el mapa)' : ''}`}`)
  if (s.destino.referencia?.texto) lineas.push(`Referencia del destino: ${s.destino.referencia.texto}`)
  if (s.moto) lineas.push(`Prefiere: ${NOMBRE_MOTO[s.moto].toLowerCase()}`)
  if (s.notas) lineas.push(`Notas: ${s.notas}`)
  return lineas.join('\n')
}
