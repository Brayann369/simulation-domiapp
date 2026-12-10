import { _limpiarParaPruebas } from '@/mock/db'
import { admin } from '@/mock/server/admin'

/** Base limpia, sin latencia, y una pestaña nueva (sessionStorage vacío). */
export function baseLimpia(): void {
  _limpiarParaPruebas()
  sessionStorage.clear()
  admin.configurar({ latencia: false })
}

/** Simula cambiar de "teléfono": otra pestaña con su propio sessionStorage. */
export function otroTelefono(): void {
  sessionStorage.clear()
}
