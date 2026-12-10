// Fotos simuladas de los bots (factura, recibo, entrega del niño): imágenes SVG pequeñas en data
// URL, generadas aquí mismo, sin red.
import { dinero } from '@/domain/formato'

function svg(fondo: string, titulo: string, lineas: string[]): string {
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const texto = lineas
    .map((l, i) => `<text x="16" y="${78 + i * 22}" font-size="14" fill="#44403c">${esc(l)}</text>`)
    .join('')
  const cuerpo =
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="${110 + lineas.length * 22}">` +
    `<rect width="100%" height="100%" rx="12" fill="${fondo}"/>` +
    `<text x="16" y="40" font-size="20" font-weight="bold" font-family="sans-serif" fill="#1c1917">${esc(titulo)}</text>` +
    `<g font-family="monospace">${texto}</g></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cuerpo)}`
}

/** Factura de compras (CU-65). */
export function fotoFactura(renglones: { texto: string; precio?: number }[], total: number): string {
  const lineas = renglones.slice(0, 8).map((r) => `${r.texto.slice(0, 18)} ${r.precio !== undefined ? dinero(r.precio) : ''}`)
  return svg('#fefce8', '🧾 Factura', [...lineas, `TOTAL ${dinero(total)}`])
}

/** Recibo de pago o consignación (CU-45). */
export function fotoRecibo(que: string, donde: string, valor: number): string {
  return svg('#ecfeff', '🧾 Recibo de pago', [que.slice(0, 26), donde.slice(0, 26), `VALOR ${dinero(valor)}`])
}

/** Entrega del niño (CU-34). */
export function fotoEntregaNino(aQuien?: string): string {
  return svg('#f0fdf4', '📸 Entrega', [`Niño entregado${aQuien ? ` a ${aQuien.slice(0, 14)}` : ''}`, 'Todo en orden'])
}

/** Comprobante de una transferencia a un negocio (CU-38). */
export function fotoComprobanteTransferencia(valor: number, banco?: string): string {
  return svg('#eff6ff', '🏦 Transferencia', [`A ${banco?.slice(0, 20) ?? 'la cuenta del negocio'}`, `VALOR ${dinero(valor)}`, 'Estado: exitosa'])
}
