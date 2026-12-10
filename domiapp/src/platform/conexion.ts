// Estado de la conexión del teléfono. En web usa navigator.onLine y los eventos online/offline;
// en Capacitor se cambia por @capacitor/network (Network.getStatus y el evento networkStatusChange).
import { onBeforeUnmount, onMounted, readonly, ref, type Ref } from 'vue'

export function estaEnLinea(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine
}

/** Escucha los cambios de conexión. Devuelve la función para dejar de escuchar. */
export function escucharConexion(oyente: (enLinea: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const on = () => oyente(true)
  const off = () => oyente(false)
  window.addEventListener('online', on)
  window.addEventListener('offline', off)
  return () => {
    window.removeEventListener('online', on)
    window.removeEventListener('offline', off)
  }
}

/** Composable: `enLinea` reactivo mientras el componente está montado. */
export function useConexion(): { enLinea: Readonly<Ref<boolean>> } {
  const enLinea = ref(estaEnLinea())
  let quitar = () => {}
  onMounted(() => {
    enLinea.value = estaEnLinea()
    quitar = escucharConexion((v) => (enLinea.value = v))
  })
  onBeforeUnmount(() => quitar())
  return { enLinea: readonly(enLinea) }
}
