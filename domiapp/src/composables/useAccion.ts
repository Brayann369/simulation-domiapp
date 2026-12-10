import { ref } from 'vue'
import { mensajeDe } from '@/api'
import { useToasts } from '@/stores/toasts'

/** Ejecuta una llamada a la API con estado de carga y error legible. */
export function useAccion() {
  const cargando = ref(false)
  const error = ref<string | null>(null)
  const toasts = useToasts()

  async function ejecutar<T>(fn: () => Promise<T>, opciones: { exito?: string; toastError?: boolean } = {}): Promise<T | undefined> {
    cargando.value = true
    error.value = null
    try {
      const r = await fn()
      if (opciones.exito) toasts.exito(opciones.exito)
      return r
    } catch (e) {
      error.value = mensajeDe(e)
      if (opciones.toastError) toasts.error(error.value)
      return undefined
    } finally {
      cargando.value = false
    }
  }

  return { cargando, error, ejecutar }
}
