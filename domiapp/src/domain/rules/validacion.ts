import { z } from 'zod'
import type { TipoVehiculo } from '../types'

/** Celular colombiano: 10 dígitos que empiezan por 3. */
export const celularSchema = z
  .string()
  .transform((v) => v.replace(/\D/g, ''))
  .pipe(z.string().regex(/^3\d{9}$/, 'Escribe un celular de 10 dígitos que empiece por 3'))

export const nombreSchema = z
  .string()
  .trim()
  .min(3, 'Escribe tu nombre completo')
  .max(60, 'El nombre es muy largo')
  .refine((v) => v.split(/\s+/).length >= 2, 'Escribe nombre y apellido')

export const correoOpcionalSchema = z
  .string()
  .trim()
  .refine((v) => v === '' || z.email().safeParse(v).success, 'El correo no es válido')

export const cedulaSchema = z
  .string()
  .transform((v) => v.replace(/\D/g, ''))
  .pipe(z.string().regex(/^\d{6,10}$/, 'La cédula debe tener entre 6 y 10 dígitos'))

const PLACA_CARRO = /^[A-Z]{3}\d{3}$/
const PLACA_MOTO = /^[A-Z]{3}\d{2}[A-Z]?$/

export function normalizarPlaca(placa: string): string {
  return placa.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** Carros, camionetas y camiones: AAA123. Motos y motocarros: AAA12A. */
export function placaValida(tipo: TipoVehiculo, placa: string): boolean {
  const p = normalizarPlaca(placa)
  return tipo === 'moto' || tipo === 'motocarro' || tipo === 'motocarro_carga'
    ? PLACA_MOTO.test(p)
    : PLACA_CARRO.test(p)
}

export function formatoPlacaEjemplo(tipo: TipoVehiculo): string {
  return tipo === 'moto' || tipo === 'motocarro' || tipo === 'motocarro_carga' ? 'ABC12D' : 'ABC123'
}

/** Devuelve el primer mensaje de error de zod, o null si es válido. */
export function errorDe(schema: z.ZodType, valor: unknown): string | null {
  const r = schema.safeParse(valor)
  return r.success ? null : (r.error.issues[0]?.message ?? 'Dato no válido')
}

export function formatearCelular(c: string): string {
  const d = c.replace(/\D/g, '')
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : c
}

export function enmascararCelular(c: string): string {
  const d = c.replace(/\D/g, '')
  return d.length === 10 ? `${d.slice(0, 3)} *** ${d.slice(6)}` : c
}
