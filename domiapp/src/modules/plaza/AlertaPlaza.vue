<script setup lang="ts">
// V10, La Plaza (CU-109, RN-75): alerta de una noticia urgente. Va montada una sola vez en App.vue y la
// ve cualquier pestaña con sesión en el municipio de la noticia, esté en la pantalla que esté (P13,
// sección 2: "Alerta a todo el municipio"). Quien la publicó no la recibe. La notificación de la campana
// la deja el servidor; aquí va el aviso inmediato, con sonido y vibración según las preferencias.
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { TriangleAlert } from 'lucide-vue-next'
import { api } from '@/api'
import type { AlertaPlaza } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { useSesion } from '@/stores/sesion'
import { sonar, vibrar } from '@/platform/notifier'

const sesion = useSesion()
const router = useRouter()
const alerta = ref<AlertaPlaza | null>(null)

const quitar = api.tiempoReal.escuchar((e) => {
  if (e.tipo !== 'plaza:alerta') return
  const u = sesion.usuario
  if (!u || u.municipioId !== e.alerta.municipioId || u.id === e.alerta.autorUsuarioId) return
  alerta.value = e.alerta
  vibrar([200, 100, 200])
  sonar(660, 300)
})
onBeforeUnmount(quitar)

const abierta = computed({
  get: () => alerta.value !== null,
  set: (v) => {
    if (!v) alerta.value = null
  },
})

function ver() {
  const id = alerta.value?.publicacionId
  alerta.value = null
  if (id) void router.push({ name: 'plaza-publicacion', params: { id } })
}
</script>

<template>
  <UiBottomSheet v-model="abierta" :titulo="alerta?.titulo ?? 'Alerta'">
    <div v-if="alerta" class="flex flex-col items-center gap-3 text-center">
      <div class="flex size-16 items-center justify-center rounded-full bg-rose-50 text-peligro"><TriangleAlert class="size-8" aria-hidden="true" /></div>
      <p class="text-stone-700">{{ alerta.texto }}</p>
      <p class="text-sm text-stone-500">Noticia urgente de La Plaza</p>
      <UiButton bloque variante="peligro" @click="ver">Ver la noticia</UiButton>
      <UiButton bloque variante="fantasma" @click="abierta = false">Entendido</UiButton>
    </div>
  </UiBottomSheet>
</template>
