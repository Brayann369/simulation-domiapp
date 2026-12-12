// Retratos dibujados de los domiciliarios de prueba (solo la demo): un SVG pequeño con piel, pelo y camisa
// distintos. No se parecen a nadie real; en la app real la foto sale del registro.

interface Rasgos {
  fondo: string
  piel: string
  pelo: string
  camisa: string
  largo?: boolean
  barba?: boolean
}

const RASGOS: Record<string, Rasgos> = {
  'p-01': { fondo: '#fde7d6', piel: '#c98e64', pelo: '#2b1d14', camisa: '#c0392b', barba: true },
  'p-02': { fondo: '#dbeafe', piel: '#e2b48c', pelo: '#3b2417', camisa: '#1d4ed8', largo: true },
  'p-03': { fondo: '#e7e5e4', piel: '#a8754f', pelo: '#1c1917', camisa: '#57534e' },
  'p-04': { fondo: '#dcfce7', piel: '#8d5a3b', pelo: '#111111', camisa: '#15803d' },
  'p-05': { fondo: '#fce7f3', piel: '#efc6a2', pelo: '#6b3e1f', camisa: '#be185d', largo: true },
  'p-06': { fondo: '#ecfccb', piel: '#b98458', pelo: '#3f3f46', camisa: '#4d7c0f', barba: true },
  'p-07': { fondo: '#fee2e2', piel: '#d9a67c', pelo: '#1f130c', camisa: '#b91c1c' },
  'p-08': { fondo: '#ede9fe', piel: '#c48f68', pelo: '#2a1a12', camisa: '#6d28d9', largo: true },
  'p-09': { fondo: '#f1f5f9', piel: '#e7bb94', pelo: '#78716c', camisa: '#475569', barba: true },
  'p-10': { fondo: '#e0f2fe', piel: '#a06a45', pelo: '#140c08', camisa: '#0369a1', largo: true },
  'p-11': { fondo: '#f5f5f4', piel: '#d6a07a', pelo: '#292524', camisa: '#44403c' },
  'p-12': { fondo: '#fef3c7', piel: '#c38b5f', pelo: '#3b2a1e', camisa: '#b45309' },
  'k-01': { fondo: '#e0e7ff', piel: '#b07a52', pelo: '#a8a29e', camisa: '#3730a3', barba: true },
  'k-02': { fondo: '#cffafe', piel: '#dcae86', pelo: '#262626', camisa: '#0e7490' },
  'k-03': { fondo: '#fef9c3', piel: '#9c6844', pelo: '#1c1410', camisa: '#a16207', largo: true },
  'k-04': { fondo: '#fee2e2', piel: '#c68e62', pelo: '#3f2a1d', camisa: '#991b1b', barba: true },
}

export function retrato(prestadorId: string): string | undefined {
  const r = RASGOS[prestadorId]
  if (!r) return undefined
  const pelo = r.largo
    ? `<path d="M26 50c-4-22 8-34 24-34s28 12 24 34c2 14 0 26-4 32H30c-4-6-6-18-4-32z" fill="${r.pelo}"/>`
    : `<path d="M30 44c0-16 9-24 20-24s20 8 20 24c-3-6-9-9-20-9s-17 3-20 9z" fill="${r.pelo}"/>`
  const barba = r.barba ? `<path d="M36 52c2 12 8 16 14 16s12-4 14-16c-3 5-8 7-14 7s-11-2-14-7z" fill="${r.pelo}" opacity=".85"/>` : ''
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    `<rect width="100" height="100" fill="${r.fondo}"/>${r.largo ? pelo : ''}` +
    `<path d="M14 100c2-20 16-30 36-30s34 10 36 30z" fill="${r.camisa}"/>` +
    `<rect x="43" y="56" width="14" height="16" rx="6" fill="${r.piel}"/>` +
    `<ellipse cx="50" cy="46" rx="18" ry="21" fill="${r.piel}"/>${r.largo ? '' : pelo}${barba}` +
    `<circle cx="43" cy="46" r="2.2" fill="#1c1917"/><circle cx="57" cy="46" r="2.2" fill="#1c1917"/>` +
    `<path d="M44 56q6 4 12 0" stroke="#7c2d12" stroke-width="2" fill="none" stroke-linecap="round"/>` +
    `</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** Pone el retrato a los domiciliarios de prueba que no tienen foto. */
export function ponerRetratos(prestadores: { id: string; foto?: string }[]): void {
  for (const p of prestadores) if (!p.foto) p.foto = retrato(p.id)
}
