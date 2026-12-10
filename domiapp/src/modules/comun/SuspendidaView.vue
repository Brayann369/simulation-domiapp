<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Ban } from 'lucide-vue-next'
import UiButton from '@/design/UiButton.vue'
import { useSesion } from '@/stores/sesion'
import { useAhora } from '@/composables/useAhora'
import { fechaHora } from '@/domain/formato'
import { TIEMPO } from '@/domain/config'

const sesion = useSesion()
const router = useRouter()
const ahora = useAhora()
const hasta = computed(() => sesion.usuario?.suspendidaHasta ?? 0)
const restante = computed(() => {
  const ms = Math.max(0, hasta.value - ahora.value)
  const d = Math.floor(ms / TIEMPO.DIA)
  const h = Math.floor((ms % TIEMPO.DIA) / TIEMPO.HORA)
  const m = Math.floor((ms % TIEMPO.HORA) / TIEMPO.MIN)
  return d ? `${d} d ${h} h` : `${h} h ${m} min`
})

async function salir() {
  await sesion.cerrarSesion()
  await router.replace({ name: 'bienvenida' })
}
</script>

<template>
  <main class="pt-seguro pb-seguro flex min-h-dvh flex-col items-center justify-center px-6 text-center">
    <div class="flex size-24 items-center justify-center rounded-full bg-rose-50 text-peligro"><Ban class="size-12" aria-hidden="true" /></div>
    <h1 class="mt-6 text-2xl font-extrabold">Tu cuenta está suspendida</h1>
    <p class="mt-2 text-stone-600">
      Mientras dure la suspensión no puedes {{ sesion.cliente ? 'pedir servicios' : 'prestar servicios' }}.
    </p>
    <div class="tarjeta mt-6 w-full p-5">
      <p class="text-sm text-stone-500">Se levanta el</p>
      <p class="text-xl font-bold">{{ fechaHora(hasta) }}</p>
      <p class="mt-1 text-sm text-stone-500">Faltan {{ restante }}</p>
    </div>
    <p class="mt-6 text-sm text-stone-500">Si crees que es un error, escribe a atención al cliente.</p>
    <UiButton class="mt-6" variante="fantasma" @click="salir">Cerrar sesión</UiButton>
  </main>
</template>
