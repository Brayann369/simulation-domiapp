// Colores de marca para comparar. De un solo color salen los tonos 50 a 900 que usa toda la app.

/** Contraste mínimo del texto blanco sobre el color (WCAG AA). */
export const CONTRASTE_MINIMO = 4.5

export const TONOS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const
export type Paleta = Record<(typeof TONOS)[number], string>

export interface ColorDeMarca {
  nombre: string
  hex: string
  nota?: string
}

/** El color de `estilos.css`. Sus tonos están hechos a mano: con él no se genera nada. */
export const NARANJA = '#c94a0e'

export const COLORES: ColorDeMarca[] = [
  { nombre: 'Naranja', hex: NARANJA },
  { nombre: 'Ladrillo', hex: '#9c3d2a' },
  { nombre: 'Ocre', hex: '#8f6100' },
  { nombre: 'Fucsia', hex: '#b0189b' },
  { nombre: 'Morado', hex: '#6b3fc9' },
  { nombre: 'Azul', hex: '#1b5fd0' },
  { nombre: 'Aguamarina', hex: '#0b7285' },
  { nombre: 'Verde', hex: '#2a7a2f', nota: 'En la app el verde también significa «listo» o «comprado»: se pueden confundir.' },
  { nombre: 'Grafito', hex: '#414a59' },
]

type Rgb = [number, number, number]

export const esHex = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x)

const aRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const aHex = (c: Rgb): string => `#${c.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`

/** Mezcla `hex` con otro color; `cuanto` (0 a 1) es la parte del otro. */
function mezclar(hex: string, otro: string, cuanto: number): string {
  const b = aRgb(otro)
  return aHex(aRgb(hex).map((n, i) => n + (b[i]! - n) * cuanto) as Rgb)
}

function luminancia(hex: string): number {
  const [r, g, b] = aRgb(hex).map((n) => {
    const c = n / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Contraste entre dos colores, de 1 a 21. */
export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** Oscurece el color lo justo para que el texto blanco se lea encima. Si ya se lee, lo deja igual. */
export function legible(hex: string): string {
  let r = hex
  for (let i = 1; contraste(r, '#ffffff') < CONTRASTE_MINIMO && i <= 100; i++) r = mezclar(hex, '#000000', i / 100)
  return r
}

/** Tonos claros y oscuros a partir del color de los botones (500). */
export function paleta(hex: string): Paleta {
  const claro = (n: number) => mezclar(hex, '#ffffff', n)
  const oscuro = (n: number) => mezclar(hex, '#000000', n)
  return {
    50: claro(0.93),
    100: claro(0.85),
    200: claro(0.66),
    300: claro(0.42),
    400: claro(0.16),
    500: hex,
    600: oscuro(0.14),
    700: oscuro(0.28),
    800: oscuro(0.4),
    900: oscuro(0.52),
  }
}
