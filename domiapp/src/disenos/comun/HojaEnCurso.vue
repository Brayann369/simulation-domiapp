<script setup lang="ts">
// Ya hay un servicio sin terminar: lleva a él.
import { useRouter } from 'vue-router'
import { api, mensajeDe } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { useToasts } from '@/stores/toasts'

defineProps<{ tema?: string }>()
const abierta = defineModel<boolean>({ default: false })
const router = useRouter()
const toasts = useToasts()

async function irAlActivo() {
  abierta.value = false
  try {
    const v = await api.servicios.activo()
    await router.replace(v ? `/c/servicio/${v.servicio.id}` : '/c/actividad')
  } catch (e) {
    toasts.error(mensajeDe(e))
  }
}
</script>

<template>
  <UiBottomSheet v-model="abierta" titulo="Ya tienes un servicio en curso">
    <div :class="tema">
      <p class="text-stone-600">Termínalo o cancélalo antes de pedir otro.</p>
      <div class="mt-5 flex flex-col gap-2">
        <UiButton bloque @click="irAlActivo">Ver mi servicio</UiButton>
        <UiButton bloque variante="fantasma" @click="abierta = false">Cerrar</UiButton>
      </div>
    </div>
  </UiBottomSheet>
</template>
