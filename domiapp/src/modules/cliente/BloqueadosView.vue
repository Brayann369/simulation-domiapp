<script setup lang="ts">
// CU-57 / RN-24: domiciliarios que el cliente bloqueó (sin datos del prestador, RN-23) y desbloquear.
import { computed, ref } from 'vue'
import { AlertTriangle, Ban, UserX } from 'lucide-vue-next'
import { api, mensajeDe, type BloqueoVista } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import { useDatos } from '@/composables/useDatos'
import { useToasts } from '@/stores/toasts'
import { fecha } from '@/domain/formato'

const toasts = useToasts()
const { datos, cargando, error, cargar, reintentar } = useDatos(() => api.moderacion.bloqueados())
const lista = computed(() => [...(datos.value ?? [])].sort((a, b) => b.desde - a.desde))

const elegido = ref<BloqueoVista | null>(null)
const hoja = computed({
  get: () => elegido.value !== null,
  set: (v) => {
    if (!v) elegido.value = null
  },
})
const desbloqueando = ref(false)
async function desbloquear() {
  if (!elegido.value) return
  desbloqueando.value = true
  try {
    await api.moderacion.desbloquear(elegido.value.prestadorId)
    datos.value = (datos.value ?? []).filter((b) => b.prestadorId !== elegido.value?.prestadorId)
    elegido.value = null
    toasts.exito('Desbloqueado: te lo podremos volver a asignar')
    void cargar()
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    desbloqueando.value = false
  }
}
</script>

<template>
  <UiTopBar titulo="Domiciliarios bloqueados" :atras="true" />
  <main class="flex min-w-0 flex-col gap-3 p-4 pb-10">
    <template v-if="cargando">
      <UiSkeleton v-for="i in 2" :key="i" alto="5rem" />
    </template>

    <UiEmptyState v-else-if="error && !datos" :icono="AlertTriangle" titulo="No pudimos cargar la lista" :texto="error">
      <UiButton @click="reintentar">Reintentar</UiButton>
    </UiEmptyState>

    <UiEmptyState
      v-else-if="!lista.length"
      :icono="UserX"
      titulo="No has bloqueado a nadie"
      texto="Si no quieres que un domiciliario te vuelva a atender, ábrelo desde el servicio terminado en Actividad."
    />

    <template v-else>
      <p class="text-sm text-stone-500">No te asignaremos a estas personas en ningún servicio.</p>
      <ul class="tarjeta divide-y divide-stone-100 overflow-hidden">
        <li v-for="b in lista" :key="b.prestadorId" class="flex min-h-16 items-center gap-3 px-4 py-3">
          <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-peligro">
            <Ban class="size-5" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block font-medium break-words">{{ b.etiqueta }}</span>
            <span class="block text-xs text-stone-500">Desde el {{ fecha(b.desde) }}</span>
            <span v-if="b.motivo" class="block text-sm break-words text-stone-600">«{{ b.motivo }}»</span>
          </span>
          <UiButton tamano="md" variante="secundario" class="shrink-0" @click="elegido = b">Desbloquear</UiButton>
        </li>
      </ul>
    </template>
  </main>

  <UiBottomSheet v-model="hoja" titulo="¿Desbloquear?">
    <p class="text-stone-600">{{ elegido?.etiqueta }} podrá volver a recibir tus servicios.</p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque :cargando="desbloqueando" @click="desbloquear">Sí, desbloquear</UiButton>
      <UiButton bloque variante="fantasma" @click="elegido = null">No, dejarlo bloqueado</UiButton>
    </div>
  </UiBottomSheet>
</template>
