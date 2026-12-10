import { defineStore } from 'pinia'
import { ref } from 'vue'
import { sonar, vibrar } from '@/platform/notifier'

/** SMS simulados que llegan a este "teléfono". */
export const useSms = defineStore('sms', () => {
  const ultimo = ref<{ celular: string; codigo: string; id: number } | null>(null)
  const visible = ref(false)
  /** Código que el usuario pidió autollenar tocando la notificación. */
  const autollenar = ref<{ codigo: string; id: number } | null>(null)
  let n = 0
  let temporizador: ReturnType<typeof setTimeout> | undefined

  function recibir(celular: string, codigo: string) {
    ultimo.value = { celular, codigo, id: ++n }
    visible.value = true
    vibrar([40, 60, 40])
    sonar(1046, 120)
    clearTimeout(temporizador)
    temporizador = setTimeout(() => (visible.value = false), 9000)
  }

  function usar() {
    if (ultimo.value) autollenar.value = { codigo: ultimo.value.codigo, id: ultimo.value.id }
    visible.value = false
  }

  return { ultimo, visible, autollenar, recibir, usar, ocultar: () => (visible.value = false) }
})
