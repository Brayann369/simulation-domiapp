// Almacenamiento por "teléfono". Cada pestaña es un teléfono distinto, así que la identidad del
// dispositivo y la sesión viven en sessionStorage. En Capacitor esto pasa a Preferences.

const CLAVE_DEVICE = 'domiapp:deviceId'
const CLAVE_SESION = 'domiapp:sesion'

function almacen(): Storage | null {
  return typeof sessionStorage === 'undefined' ? null : sessionStorage
}

export function deviceId(): string {
  const s = almacen()
  let id = s?.getItem(CLAVE_DEVICE)
  if (!id) {
    id = `tel-${Math.random().toString(36).slice(2, 8)}`
    s?.setItem(CLAVE_DEVICE, id)
  }
  return id
}

export function leerSesionGuardada<T>(): T | null {
  const raw = almacen()?.getItem(CLAVE_SESION)
  return raw ? (JSON.parse(raw) as T) : null
}

export function guardarSesion<T>(sesion: T | null): void {
  const s = almacen()
  if (!s) return
  if (sesion) s.setItem(CLAVE_SESION, JSON.stringify(sesion))
  else s.removeItem(CLAVE_SESION)
}
