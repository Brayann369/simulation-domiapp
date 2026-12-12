// Ayudas para explicar un lugar (o quién viaja): foto, video y audio. El texto lo edita cada pantalla.
// Los archivos quitados no se borran: pueden estar también en una dirección guardada. En la demo se
// limpian al reiniciar los datos; con backend los borra el servidor cuando nadie los use.
import { computed, onBeforeUnmount, ref, type Ref } from 'vue'
import { CONFIG } from '@/domain/config'
import type { Referencia } from '@/domain/types'
import { guardarArchivo } from '@/platform/archivos'
import { elegirVideo, ErrorMedio, fotoDeEjemplo, tomarFoto, videoDeEjemplo } from '@/platform/camera'
import { audioDeEjemplo, grabarAudio, type Grabacion } from '@/platform/microfono'
import { useToasts } from '@/stores/toasts'

/** Hay una grabación en marcha en la pantalla: no se puede empezar otra ni cambiar de paso. */
export const grabandoAhora = ref(false)

export function useReferencia(referencia: Ref<Referencia | undefined>, titulo: () => string) {
  const toasts = useToasts()
  const ocupado = ref<'foto' | 'video' | 'audio' | null>(null)
  const grabando = ref(false)
  const segundos = ref(0)
  let grabacion: Grabacion | null = null
  let reloj: ReturnType<typeof setInterval> | undefined
  let desmontado = false

  function poner(cambio: Partial<Referencia>) {
    referencia.value = { ...referencia.value, ...cambio }
  }
  const texto = computed({ get: () => referencia.value?.texto ?? '', set: (t) => poner({ texto: t }) })

  async function con(que: 'foto' | 'video' | 'audio', fn: () => Promise<void>) {
    if (ocupado.value || grabandoAhora.value) return
    ocupado.value = que
    try {
      await fn()
    } catch (e) {
      toasts.error(e instanceof ErrorMedio ? e.message : 'No pudimos guardar el archivo. Intenta de nuevo')
    } finally {
      ocupado.value = null
    }
  }
  const guardar = async (tipo: 'video' | 'audio', m: { archivo: Blob; segundos: number } | null) => {
    if (m) poner({ [tipo]: { id: await guardarArchivo(m.archivo), segundos: m.segundos } })
  }

  const foto = () => con('foto', async () => {
    const f = await tomarFoto()
    if (f) poner({ foto: f })
  })
  const video = () => con('video', async () => guardar('video', await elegirVideo(CONFIG.referencia.videoSeg, CONFIG.referencia.videoMaximoBytes)))

  const audio = () => con('audio', async () => {
    const g = await grabarAudio()
    if (desmontado) return g.cancelar()
    grabacion = g
    grabando.value = grabandoAhora.value = true
    segundos.value = 0
    reloj = setInterval(() => {
      segundos.value++
      if (segundos.value >= CONFIG.referencia.audioSeg) void terminar()
    }, 1000)
  })
  function soltar() {
    clearInterval(reloj)
    grabacion = null
    if (grabando.value) grabandoAhora.value = false
    grabando.value = false
  }
  async function terminar() {
    const g = grabacion
    if (!g) return
    soltar()
    await con('audio', async () => guardar('audio', await g.terminar()))
  }
  function cancelar() {
    grabacion?.cancelar()
    soltar()
  }
  onBeforeUnmount(() => {
    desmontado = true
    cancelar()
  })

  /** Atajos de desarrollo, como la foto simulada de la app. */
  const simular = {
    foto: () => con('foto', async () => poner({ foto: fotoDeEjemplo(titulo()) })),
    video: () => con('video', async () => guardar('video', await videoDeEjemplo(titulo()))),
    audio: () => con('audio', async () => guardar('audio', audioDeEjemplo())),
  }

  const tiempo = computed(() => `0:${String(segundos.value).padStart(2, '0')}`.replace('0:60', '1:00'))
  return { texto, ocupado, grabando, tiempo, foto, video, audio, terminar, cancelar, quitar: (q: 'foto' | 'video' | 'audio') => poner({ [q]: undefined }), simular }
}
