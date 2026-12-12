<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Bell, Car, FileText, Headset, History, LogOut, MessageSquareWarning, ShieldAlert, UserPen } from 'lucide-vue-next'
import UiAvatar from '@/design/UiAvatar.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiRating from '@/design/UiRating.vue'
import UiListItem from '@/design/UiListItem.vue'
import EntradaTrabajos from '@/modules/trabajos/EntradaTrabajos.vue'
import { useSesion } from '@/stores/sesion'
import { useAhora } from '@/composables/useAhora'
import { useDatos } from '@/composables/useDatos'
import { api } from '@/api'
import { NOMBRE_VEHICULO } from '@/domain/config'
import { antiguedad } from '@/domain/formato'
import { formatearCelular } from '@/domain/rules/validacion'

const sesion = useSesion()
const router = useRouter()
const ahora = useAhora(60_000)
const p = computed(() => sesion.prestador!)
const { datos: quejas } = useDatos(async () => {
  try {
    return await api.moderacion.quejasRecibidas()
  } catch {
    return null
  }
})
const textoQuejas = computed(() => (quejas.value ? `${quejas.value.delMes} de ${quejas.value.maximo} este mes` : 'Las de este mes'))

async function salir() {
  await sesion.cerrarSesion()
  await router.replace({ name: 'bienvenida' })
}
</script>

<template>
  <main v-if="sesion.prestador" class="pt-seguro pb-4">
    <header class="flex flex-col items-center px-5 pt-8 pb-6 text-center">
      <UiAvatar :nombre="p.nombre" :foto="p.foto" :tamano="88" />
      <h1 class="mt-3 text-xl font-extrabold">{{ p.nombre }}</h1>
      <p class="text-stone-500">{{ formatearCelular(p.celular) }}</p>
      <div class="mt-2 flex flex-wrap justify-center gap-2">
        <UiBadge :tono="p.rol === 'conductor_carga' ? 'info' : 'marca'">{{ p.rol === 'conductor_carga' ? 'Conductor de carga' : 'Domiciliario' }}</UiBadge>
        <UiBadge v-if="p.responsable" tono="exito">Domiciliario responsable</UiBadge>
      </div>
      <div class="mt-4 grid w-full grid-cols-3 gap-2">
        <div class="tarjeta p-3"><UiRating :valor="p.calificacion" /><p class="text-xs text-stone-500">Calificación</p></div>
        <div class="tarjeta p-3"><p class="font-bold">{{ p.totalServicios }}</p><p class="text-xs text-stone-500">Servicios</p></div>
        <div class="tarjeta p-3"><p class="font-bold">{{ antiguedad(p.creadoEn, ahora) }}</p><p class="text-xs text-stone-500">En DomiApp</p></div>
      </div>
    </header>

    <div class="tarjeta mx-4 divide-y divide-stone-100 overflow-hidden">
      <UiListItem :icono="UserPen" titulo="Mis datos" subtitulo="Foto, nombre y correo" to="/p/perfil/datos" />
      <UiListItem :icono="Car" titulo="Vehículo" :subtitulo="`${NOMBRE_VEHICULO[p.vehiculo.tipo]} · ${p.vehiculo.placa}`" to="/p/perfil/vehiculo" />
      <UiListItem :icono="FileText" titulo="Documentos" subtitulo="Cédula, licencia y papeles del vehículo" to="/p/perfil/documentos" />
    </div>
    <!-- V9: Trabajos (CU-72, CU-73, RN-64; decisión 2: también conductores de carga) -->
    <EntradaTrabajos />
    <!-- V8: historial, quejas y avisos -->
    <div class="tarjeta mx-4 mt-4 divide-y divide-stone-100 overflow-hidden">
      <UiListItem :icono="Bell" titulo="Notificaciones" subtitulo="Avisos, sonido y vibración" to="/notificaciones" />
      <UiListItem :icono="History" titulo="Historial" subtitulo="Servicios terminados y lo cobrado por día" to="/p/historial" />
      <UiListItem :icono="ShieldAlert" titulo="Quejas recibidas" :subtitulo="textoQuejas" to="/p/quejas" />
      <UiListItem :icono="MessageSquareWarning" titulo="Mis quejas" subtitulo="Las que presentaste sobre clientes" to="/quejas" />
      <UiListItem :icono="Headset" titulo="Atención al cliente" subtitulo="Casos en revisión" to="/casos" />
    </div>
    <div class="tarjeta mx-4 mt-4 overflow-hidden">
      <UiListItem :icono="LogOut" titulo="Cerrar sesión" peligro @click="salir" />
    </div>
  </main>
</template>
