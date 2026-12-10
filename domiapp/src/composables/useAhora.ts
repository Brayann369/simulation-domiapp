import { onBeforeUnmount, ref } from 'vue'
import { api } from '@/api'

/** Hora del reloj simulado, actualizada cada segundo. */
export function useAhora(cadaMs = 1000) {
  const ahora = ref(api.reloj.ahora())
  const id = setInterval(() => (ahora.value = api.reloj.ahora()), cadaMs)
  onBeforeUnmount(() => clearInterval(id))
  return ahora
}
