<script setup lang="ts">
/**
 * Error de carga con botón *Reintentar* (errores de red simulados desde /sim o reales).
 *
 * Uso con `useDatos` (src/composables/useDatos.ts), que ya expone `error` y `reintentar`:
 *
 *   const { datos, cargando, error, reintentar } = useDatos(() => api.servicios.historial())
 *
 *   <UiSkeleton v-if="cargando" alto="4rem" />
 *   <UiErrorReintentar v-else-if="error" :mensaje="error" @reintentar="reintentar" />
 *   <Lista v-else :items="datos" />
 *
 * O todo junto con `UiCarga` (mismo directorio). `compacto` lo muestra en una línea, para
 * tarjetas o secciones pequeñas dentro de una pantalla.
 */
import { ref } from 'vue'
import { CloudOff, RotateCw } from 'lucide-vue-next'
import UiButton from './UiButton.vue'

const props = withDefaults(
  defineProps<{ mensaje?: string | null; titulo?: string; compacto?: boolean; reintentar?: () => unknown }>(),
  { titulo: 'No pudimos cargar esto', mensaje: null },
)
const emit = defineEmits<{ reintentar: [] }>()
const ocupado = ref(false)

async function alReintentar() {
  emit('reintentar')
  if (!props.reintentar) return
  ocupado.value = true
  try {
    await props.reintentar()
  } finally {
    ocupado.value = false
  }
}
</script>

<template>
  <div
    v-if="compacto"
    role="alert"
    class="flex items-center gap-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-rose-200 ring-inset"
  >
    <CloudOff class="size-5 shrink-0" aria-hidden="true" />
    <p class="min-w-0 flex-1">{{ mensaje || titulo }}</p>
    <UiButton tamano="sm" variante="fantasma" :cargando="ocupado" @click="alReintentar">
      <RotateCw v-if="!ocupado" class="size-4" aria-hidden="true" /> Reintentar
    </UiButton>
  </div>
  <div v-else role="alert" class="flex flex-col items-center px-8 py-12 text-center">
    <div class="mb-4 flex size-20 items-center justify-center rounded-full bg-rose-50 text-peligro">
      <CloudOff class="size-9" aria-hidden="true" />
    </div>
    <h2 class="text-lg font-bold">{{ titulo }}</h2>
    <p class="mt-1 text-stone-500">{{ mensaje || 'Revisa tu conexión e inténtalo de nuevo.' }}</p>
    <UiButton class="mt-5" tamano="md" :cargando="ocupado" @click="alReintentar">
      <RotateCw v-if="!ocupado" class="size-5" aria-hidden="true" /> Reintentar
    </UiButton>
  </div>
</template>
