// CU-53 / CU-54: calificaciones. Funciones puras.

/** Estrellas válidas: entero de 1 a 5. */
export function estrellasValidas(e: number): boolean {
  return Number.isInteger(e) && e >= 1 && e <= 5
}

/** Nuevo promedio (con 2 decimales) al sumar una calificación. */
export function sumarCalificacion(promedio: number, total: number, estrellas: number): { calificacion: number; totalCalificaciones: number } {
  const n = Math.max(0, total)
  const nuevo = (promedio * n + estrellas) / (n + 1)
  return { calificacion: Math.round(nuevo * 100) / 100, totalCalificaciones: n + 1 }
}
