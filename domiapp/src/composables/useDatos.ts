import { onUnmounted, ref, shallowRef, type Ref } from 'vue'
import { api, mensajeDe } from '@/api'

/**
 * Carga datos de la API y los vuelve a pedir cada vez que llega un evento 'cambio' de tiempo real.
 * `cargando` solo es true en la primera carga (para mostrar skeleton sin parpadeos al refrescar).
 */
export function useDatos<T>(fn: () => Promise<T>) {
  const datos = shallowRef<T | null>(null) as Ref<T | null>
  const cargando = ref(true)
  const error = ref<string | null>(null)

  async function cargar() {
    try {
      datos.value = await fn()
      error.value = null
    } catch (e) {
      error.value = mensajeDe(e)
    } finally {
      cargando.value = false
    }
  }

  async function reintentar() {
    cargando.value = true
    error.value = null
    await cargar()
  }

  const quitar = api.tiempoReal.escuchar((e) => {
    if (e.tipo === 'cambio') void cargar()
  })
  onUnmounted(quitar)
  void cargar()

  return { datos, cargando, error, cargar, reintentar }
}
