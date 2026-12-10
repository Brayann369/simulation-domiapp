// Elección de pestaña líder: solo una corre el "servidor" (temporizadores y bots), para que
// no se dupliquen. Usa Web Locks: cuando la líder se cierra, otra toma el candado.
import { ref } from 'vue'

export const esLider = ref(false)

export function iniciarLiderazgo(alSerLider: () => void): void {
  if (typeof navigator === 'undefined' || !('locks' in navigator)) {
    esLider.value = true
    alSerLider()
    return
  }
  void navigator.locks.request('domiapp-servidor', () => {
    esLider.value = true
    alSerLider()
    return new Promise<void>(() => {}) // se mantiene mientras viva la pestaña
  })
}
