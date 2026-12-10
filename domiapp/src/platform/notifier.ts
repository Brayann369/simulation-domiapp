// Avisos del teléfono: vibración y sonido. En Capacitor se cambian por Haptics y LocalNotifications
// (y las notificaciones push por @capacitor/push-notifications).
//
// Respeta las preferencias de sonido y vibración del usuario (V8). La capa de plataforma no conoce la
// API: App.vue las carga con api.notificaciones.preferencias() al iniciar sesión y en cada evento
// 'cambio', y las deja aquí con fijarPreferenciasAviso(). Sin sesión se usan los valores por defecto.

export interface PreferenciasAviso {
  sonido: boolean
  vibracion: boolean
}

const POR_DEFECTO: PreferenciasAviso = { sonido: true, vibracion: true }
let preferencias: PreferenciasAviso = { ...POR_DEFECTO }

/** Guarda en caché las preferencias del usuario (null = sin sesión: valores por defecto). */
export function fijarPreferenciasAviso(p: PreferenciasAviso | null): void {
  preferencias = p ? { sonido: p.sonido, vibracion: p.vibracion } : { ...POR_DEFECTO }
}

export function preferenciasAviso(): PreferenciasAviso {
  return { ...preferencias }
}

/** Opciones de un aviso. `forzar` ignora las preferencias (p. ej. confirmar el botón de emergencia). */
export interface OpcionesAviso {
  forzar?: boolean
}

export function vibrar(patron: number | number[] = 60, opciones: OpcionesAviso = {}): void {
  if (!preferencias.vibracion && !opciones.forzar) return
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(patron)
}

let audio: AudioContext | null = null

export function sonar(frecuencia = 880, duracionMs = 160, opciones: OpcionesAviso = {}): void {
  if (!preferencias.sonido && !opciones.forzar) return
  try {
    audio ??= new AudioContext()
    const osc = audio.createOscillator()
    const vol = audio.createGain()
    osc.frequency.value = frecuencia
    vol.gain.setValueAtTime(0.15, audio.currentTime)
    vol.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duracionMs / 1000)
    osc.connect(vol).connect(audio.destination)
    osc.start()
    osc.stop(audio.currentTime + duracionMs / 1000)
  } catch {
    // sin audio disponible: no pasa nada
  }
}
