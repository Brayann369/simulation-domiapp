// RN-13: códigos de recogida y de entrega del servicio. Funciones puras.
import { CONFIG } from '@/domain/config'
import type { Servicio } from '@/domain/types'
import { etapaCodigo } from './tipos'

const LARGO = CONFIG.codigoServicioLongitud

function uno(rand: () => number): string {
  return String(Math.floor(rand() * 10 ** LARGO)).padStart(LARGO, '0').slice(0, LARGO)
}

/** Dos códigos de 4 dígitos, distintos entre sí. */
export function generarCodigos(rand: () => number = Math.random): { recogida: string; entrega: string } {
  const recogida = uno(rand)
  let entrega = uno(rand)
  for (let i = 0; entrega === recogida; i++) {
    // Si el generador insiste en repetir, se corre un dígito.
    entrega = i < 10 ? uno(rand) : String((Number(recogida) + 1) % 10 ** LARGO).padStart(LARGO, '0')
  }
  return { recogida, entrega }
}

/** Qué código toca validar ahora, o null si no toca ninguno (depende del tipo: ver tipos.ts). */
export function etapaActual(s: Servicio): 'recogida' | 'entrega' | null {
  return etapaCodigo(s)
}

/**
 * Código que se espera en una etapa. En una ruta compartida (CU-71) la entrega se valida con el
 * código de la parada en curso, no con `codigos.entrega`.
 */
export function codigoEsperado(s: Servicio, etapa: 'recogida' | 'entrega'): string {
  if (etapa === 'entrega' && s.entregas?.length) return s.entregas[s.entregaActual ?? 0]?.codigo ?? ''
  return s.codigos[etapa]
}

/** true si `codigo` es el de la etapa actual (ignora espacios). */
export function codigoCorrecto(s: Servicio, codigo: string): boolean {
  const etapa = etapaActual(s)
  if (!etapa) return false
  const esperado = codigoEsperado(s, etapa)
  return Boolean(esperado) && codigo.replace(/\s/g, '') === esperado
}
