<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Ban, BadgeCheck, Bell, Headset, Heart, HeartHandshake, LogOut, MapPin, MessageSquareWarning, ShieldCheck, UserPen } from 'lucide-vue-next'
import UiAvatar from '@/design/UiAvatar.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiListItem from '@/design/UiListItem.vue'
import EntradaTrabajos from '@/modules/trabajos/EntradaTrabajos.vue'
import { useSesion } from '@/stores/sesion'
import { formatearCelular } from '@/domain/rules/validacion'

const sesion = useSesion()
const router = useRouter()
const c = computed(() => sesion.cliente!)

const verificacion = computed(() => {
  const e = c.value.verificacion.estado
  if (c.value.nivel === 'verificado') return 'Cliente verificado'
  return { pendiente: 'En revisión', rechazada: 'Rechazada: inténtalo de nuevo', ninguna: 'Necesaria para traslados', aprobada: 'Verificado' }[e]
})

async function salir() {
  await sesion.cerrarSesion()
  await router.replace({ name: 'bienvenida' })
}
</script>

<template>
  <main v-if="sesion.cliente" class="pt-seguro pb-4">
    <header class="flex flex-col items-center px-5 pt-8 pb-6 text-center">
      <UiAvatar :nombre="c.nombre" :foto="c.foto" :tamano="88" />
      <h1 class="mt-3 text-xl font-extrabold">{{ c.nombre }}</h1>
      <p class="text-stone-500">{{ formatearCelular(c.celular) }}</p>
      <UiBadge v-if="c.nivel === 'verificado'" tono="exito" class="mt-2"><BadgeCheck class="size-3.5" />Cliente verificado</UiBadge>
      <UiBadge v-else class="mt-2">Cuenta básica</UiBadge>
    </header>

    <div class="tarjeta mx-4 divide-y divide-stone-100 overflow-hidden">
      <UiListItem :icono="UserPen" titulo="Mis datos" subtitulo="Foto, nombre y correo" to="/c/perfil/datos" />
      <UiListItem :icono="MapPin" titulo="Mis direcciones" :subtitulo="c.direcciones.length ? `${c.direcciones.length} guardadas` : 'Casa, trabajo…'" to="/c/perfil/direcciones" />
      <UiListItem :icono="Heart" titulo="Negocios favoritos" subtitulo="Tus negocios a la mano" to="/c/favoritos" />
      <UiListItem :icono="HeartHandshake" titulo="Contacto de confianza" :subtitulo="c.contactoConfianza?.nombre ?? 'Recibe tus alertas de emergencia'" to="/c/perfil/contacto" />
      <UiListItem :icono="ShieldCheck" titulo="Verificar identidad" :subtitulo="verificacion" to="/c/verificar" />
    </div>
    <!-- V9: Trabajos (CU-72, CU-73, RN-64) -->
    <EntradaTrabajos />
    <!-- V8: moderación y avisos -->
    <div class="tarjeta mx-4 mt-4 divide-y divide-stone-100 overflow-hidden">
      <UiListItem :icono="Bell" titulo="Notificaciones" subtitulo="Avisos, sonido y vibración" to="/notificaciones" />
      <UiListItem :icono="MessageSquareWarning" titulo="Mis quejas" subtitulo="Estado y respuestas" to="/quejas" />
      <UiListItem :icono="Headset" titulo="Atención al cliente" subtitulo="Casos en revisión" to="/casos" />
      <UiListItem :icono="Ban" titulo="Domiciliarios bloqueados" subtitulo="No te los volvemos a asignar" to="/c/bloqueados" />
    </div>
    <div class="tarjeta mx-4 mt-4 overflow-hidden">
      <UiListItem :icono="LogOut" titulo="Cerrar sesión" peligro @click="salir" />
    </div>
  </main>
</template>
