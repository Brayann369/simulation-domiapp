<script setup lang="ts">
import { computed } from 'vue'
import { Smartphone } from 'lucide-vue-next'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { useSesion } from '@/stores/sesion'

const sesion = useSesion()
const abierto = computed({
  get: () => Boolean(sesion.avisoCierre),
  set: (v) => {
    if (!v) sesion.avisoCierre = null
  },
})
</script>

<template>
  <UiBottomSheet v-model="abierto" titulo="Sesión cerrada">
    <div class="flex flex-col items-center gap-3 text-center">
      <div class="flex size-16 items-center justify-center rounded-full bg-amber-50 text-alerta"><Smartphone class="size-8" aria-hidden="true" /></div>
      <p class="text-stone-600">{{ sesion.avisoCierre }}</p>
      <p class="text-sm text-stone-500">Por seguridad, un prestador solo puede tener la sesión abierta en un celular.</p>
      <UiButton bloque @click="abierto = false">Entendido</UiButton>
    </div>
  </UiBottomSheet>
</template>
