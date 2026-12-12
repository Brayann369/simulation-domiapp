// CU-77 paso 3: grabar una nota de voz para el chat de Trabajos. El audio se guarda en
// platform/archivos (IndexedDB) y en el mensaje va solo su identificador y su duración.
import { computed, onBeforeUnmount, ref } from 'vue'
import type { ArchivoGuardado } from '@/domain/types'
import { CONFIG } from '@/domain/config'
import { guardarArchivo } from '@/platform/archivos'
import { ErrorMedio } from '@/platform/camera'
import { audioDeEjemplo, grabarAudio, type Grabacion } from '@/platform/microfono'
import { useToasts } from '@/stores/toasts'

export function useNotaDeVoz(alTerminar: (audio: ArchivoGuardado) => unknown) {
  const toasts = useToasts()
  const grabando = ref(false)
  const preparando = ref(false)
  const segundos = ref(0)
  let grabacion: Grabacion | null = null
  let reloj: ReturnType<typeof setInterval> | undefined
  let desmontado = false

  function soltar() {
    clearInterval(reloj)
    grabacion = null
    grabando.value = false
  }

  async function empezar() {
    if (grabando.value || preparando.value) return
    preparando.value = true
    try {
      const g = await grabarAudio()
      if (desmontado) return g.cancelar()
      grabacion = g
      grabando.value = true
      segundos.value = 0
      reloj = setInterval(() => {
        segundos.value++
        if (segundos.value >= CONFIG.referencia.audioSeg) void terminar()
      }, 1000)
    } catch (e) {
      toasts.error(e instanceof ErrorMedio ? e.message : 'No pudimos grabar. Intenta de nuevo')
    } finally {
      preparando.value = false
    }
  }

  async function guardar(m: { archivo: Blob; segundos: number }) {
    await alTerminar({ id: await guardarArchivo(m.archivo), segundos: m.segundos })
  }

  async function terminar() {
    const g = grabacion
    if (!g) return
    soltar()
    try {
      await guardar(await g.terminar())
    } catch (e) {
      toasts.error(e instanceof ErrorMedio ? e.message : 'No pudimos guardar la nota de voz')
    }
  }

  function cancelar() {
    grabacion?.cancelar()
    soltar()
  }

  /** Atajo de desarrollo, como la foto simulada. */
  const simular = () => guardar(audioDeEjemplo())

  onBeforeUnmount(() => {
    desmontado = true
    cancelar()
  })

  const tiempo = computed(() => `${Math.floor(segundos.value / 60)}:${String(segundos.value % 60).padStart(2, '0')}`)
  return { grabando, preparando, tiempo, empezar, terminar, cancelar, simular }
}
