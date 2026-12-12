<script setup lang="ts">
// RN-26: para pedir un traslado o un pago hay que verificar la identidad.
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ShieldAlert } from 'lucide-vue-next'
import UiButton from '@/design/UiButton.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import { useSesion } from '@/stores/sesion'

withDefaults(defineProps<{ para?: string }>(), { para: 'traslados' })
const router = useRouter()
const sesion = useSesion()
const pendiente = computed(() => sesion.cliente?.verificacion.estado === 'pendiente')
</script>

<template>
  <UiEmptyState
    :icono="ShieldAlert"
    :titulo="pendiente ? 'Estamos revisando tu identidad' : 'Primero verifica tu identidad'"
    :texto="pendiente ? 'Te avisamos cuando esté lista. Luego podrás pedir este servicio.' : `Para pedir ${para} necesitas verificar tu identidad con tu cédula y una selfie. Así cuidamos a todos.`"
  >
    <div class="flex flex-col gap-2">
      <UiButton v-if="!pendiente" @click="router.push('/c/verificar')">Verificarme ahora</UiButton>
      <UiButton variante="fantasma" @click="router.replace('/c/inicio')">Volver al inicio</UiButton>
    </div>
  </UiEmptyState>
</template>
