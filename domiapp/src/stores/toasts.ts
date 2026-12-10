import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface Toast {
  id: number
  texto: string
  tono: 'info' | 'exito' | 'error'
}

export const useToasts = defineStore('toasts', () => {
  const lista = ref<Toast[]>([])
  let n = 0
  function mostrar(texto: string, tono: Toast['tono'] = 'info', ms = 3500) {
    const id = ++n
    lista.value.push({ id, texto, tono })
    setTimeout(() => (lista.value = lista.value.filter((t) => t.id !== id)), ms)
  }
  return { lista, mostrar, exito: (t: string) => mostrar(t, 'exito'), error: (t: string) => mostrar(t, 'error', 5000) }
})
