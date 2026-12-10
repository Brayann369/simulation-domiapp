import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api } from '@/api'
import type { Usuario } from '@/domain/types'
import { esCliente, esPrestador } from '@/domain/types'

export const useSesion = defineStore('sesion', () => {
  const usuario = ref<Usuario | null>(null)
  const cargada = ref(false)
  /** Mensaje cuando la sesión se cerró desde fuera (otro celular). */
  const avisoCierre = ref<string | null>(null)

  async function refrescar() {
    const { sesion, cerradaPorOtroCelular } = api.auth.estadoSesion()
    if (!sesion && cerradaPorOtroCelular) {
      avisoCierre.value = 'Tu cuenta se abrió en otro celular, así que cerramos la sesión aquí.'
    }
    usuario.value = sesion ? await api.auth.usuarioActual() : null
    cargada.value = true
  }

  async function asegurarCargada() {
    if (!cargada.value) await refrescar()
  }

  async function cerrarSesion() {
    await api.auth.cerrarSesion()
    usuario.value = null
  }

  const cliente = computed(() => (usuario.value && esCliente(usuario.value) ? usuario.value : null))
  const prestador = computed(() => (usuario.value && esPrestador(usuario.value) ? usuario.value : null))

  return { usuario, cargada, avisoCierre, cliente, prestador, refrescar, asegurarCargada, cerrarSesion }
})
