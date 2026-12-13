<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/api'
import { useSesion } from '@/stores/sesion'
import { useSms } from '@/stores/sms'
import { resolverAcceso } from '@/router/acceso'
import ToastHost from '@/modules/comun/ToastHost.vue'
import SmsBanner from '@/modules/comun/SmsBanner.vue'
import BotonSimulador from '@/modules/simulador/BotonSimulador.vue'
import BotonDisenos from '@/disenos/BotonDisenos.vue'
import AvisoSesionCerrada from '@/modules/comun/AvisoSesionCerrada.vue'
import AvisoSinConexion from '@/modules/comun/AvisoSinConexion.vue'
import AlertaPlaza from '@/modules/plaza/AlertaPlaza.vue'
import { fijarPreferenciasAviso } from '@/platform/notifier'

const sesion = useSesion()
const sms = useSms()
const router = useRouter()
const route = useRoute()

// Preferencias de sonido y vibración del usuario en caché para platform/notifier.
let pidiendoPreferencias = false
async function cargarPreferencias() {
  if (!sesion.usuario) return fijarPreferenciasAviso(null)
  if (pidiendoPreferencias) return
  pidiendoPreferencias = true
  try {
    fijarPreferenciasAviso(await api.notificaciones.preferencias())
  } catch {
    // sin dato (p. ej. error de red simulado): se conservan las últimas conocidas
  } finally {
    pidiendoPreferencias = false
  }
}
watch(() => sesion.usuario?.id, () => void cargarPreferencias(), { immediate: true })

const quitar = api.tiempoReal.escuchar((e) => {
  if (e.tipo === 'cambio') {
    void sesion.refrescar()
    void cargarPreferencias()
  } else if (e.tipo === 'sms') sms.recibir(e.celular, e.codigo)
  else if (e.tipo === 'sesion:cerrada') {
    sesion.avisoCierre = e.motivo
    void sesion.refrescar()
  }
})
onBeforeUnmount(quitar)

// Si el usuario cambia (aprobado, suspendido, sesión cerrada) se reevalúa la pantalla actual.
watch(
  () => [sesion.usuario?.id, sesion.usuario?.estadoCuenta, sesion.usuario?.rol],
  () => {
    // Sin rutas resueltas aún la primera navegación está en curso: su guard ya decide.
    if (!sesion.cargada || route.matched.length === 0 || route.meta.publica || route.meta.dev) return
    const r = resolverAcceso(route, sesion.usuario)
    if (r !== true) void router.replace(r)
  },
)
const esDev = import.meta.env.DEV
// Aparte, para que la versión compilada no lleve nada del botón de color.
const BotonColor = import.meta.env.DEV ? defineAsyncComponent(() => import('@/disenos/BotonColor.vue')) : null
</script>

<template>
  <div class="contenedor-movil relative min-h-dvh bg-stone-50 shadow-2xl shadow-black/10">
    <RouterView />
    <SmsBanner />
    <ToastHost />
    <AvisoSesionCerrada />
    <AvisoSinConexion />
    <AlertaPlaza />
    <BotonSimulador v-if="esDev" />
    <BotonDisenos v-if="esDev" />
    <component :is="BotonColor" v-if="BotonColor" />
  </div>
</template>
