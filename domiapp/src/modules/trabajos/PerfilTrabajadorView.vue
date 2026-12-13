<script setup lang="ts">
// CU-76 Ver perfil y reseñas de un trabajador, con "Escribir" (CU-77). El teléfono no aparece
// (RN-51). "Reportar perfil" (CU-86, entrega 6).
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Flag, MessageCircle, UserX } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import PerfilPublicoTrabajador from './PerfilPublicoTrabajador.vue'
import HojaReportar from './HojaReportar.vue'

const route = useRoute()
const router = useRouter()
const id = String(route.params.id)
const { datos: t, cargando, error } = useDatos(() => api.trabajos.perfilTrabajador(id))
const { cargando: abriendo, ejecutar } = useAccion()
const hojaReportar = ref(false)

async function escribir() {
  if (t.value?.chatId) return void router.push({ name: 'trabajos-chat', params: { id: t.value.chatId } })
  const r = await ejecutar(() => api.trabajos.abrirChat(id), { toastError: true })
  if (r) await router.push({ name: 'trabajos-chat', params: { id: r.chatId } })
}
</script>

<template>
  <UiTopBar atras titulo="" />
  <main class="px-4" :class="t && !t.esYo ? 'pb-32' : 'pb-seguro'">
    <div v-if="cargando" class="flex flex-col items-center gap-3 pt-4"><UiSkeleton alto="5rem" class="w-20 rounded-full" /><UiSkeleton alto="1.5rem" class="w-1/2" /><UiSkeleton alto="12rem" class="w-full" /></div>
    <UiEmptyState v-else-if="error || !t" :icono="UserX" titulo="Este perfil no está disponible" :texto="error ?? undefined">
      <UiButton variante="secundario" @click="router.replace({ name: 'c-trabajos' })">Buscar otro trabajador</UiButton>
    </UiEmptyState>
    <template v-else>
      <p v-if="t.esYo" class="mb-4 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">Este es tu perfil, como lo ven los demás.</p>
      <PerfilPublicoTrabajador :t="t" />
      <button v-if="!t.esYo" type="button" class="mt-6 flex min-h-11 items-center gap-2 text-sm font-medium text-stone-500 active:text-peligro" @click="hojaReportar = true">
        <Flag class="size-4" aria-hidden="true" />Reportar perfil
      </button>
    </template>
  </main>

  <div v-if="t && !t.esYo" class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white/95 px-4 pt-3 backdrop-blur">
    <UiButton bloque :cargando="abriendo" class="mb-3" @click="escribir">
      <MessageCircle class="size-5" aria-hidden="true" />{{ t.chatId ? 'Ver el chat' : `Escribirle a ${t.nombre.split(' ')[0]}` }}
    </UiButton>
  </div>

  <HojaReportar v-model="hojaReportar" :objetivo="{ tipo: 'perfil', id }" @listo="router.replace({ name: 'c-trabajos' })" />
</template>
