<script setup lang="ts">
// V10 (P13, CU-91): hoja para aceptar las reglas de La Plaza, una vez, antes de la primera publicación.
import { api } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { useAccion } from '@/composables/useAccion'
import ReglasPlaza from './ReglasPlaza.vue'
import { REGLAS_PLAZA } from './textos'

const abierta = defineModel<boolean>({ default: false })
const emit = defineEmits<{ aceptadas: [] }>()

const accion = useAccion()
async function aceptar() {
  const ok = await accion.ejecutar(() => api.plaza.aceptarReglas(), { toastError: true })
  if (!ok) return
  abierta.value = false
  emit('aceptadas')
}
</script>

<template>
  <UiBottomSheet v-model="abierta" :titulo="REGLAS_PLAZA.titulo">
    <div class="flex max-h-[60dvh] flex-col gap-4 overflow-y-auto">
      <ReglasPlaza />
    </div>
    <div class="mt-4 flex flex-col gap-2">
      <UiButton bloque :cargando="accion.cargando.value" @click="aceptar">Acepto las reglas</UiButton>
      <UiButton variante="secundario" bloque @click="abierta = false">Ahora no</UiButton>
    </div>
  </UiBottomSheet>
</template>
