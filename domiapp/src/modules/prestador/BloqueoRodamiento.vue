<script setup lang="ts">
// CU-52: el prestador que debe rodamiento no puede iniciar turno ni activarse.
import { Lock } from 'lucide-vue-next'
import UiButton from '@/design/UiButton.vue'
import { dinero } from '@/domain/formato'

defineProps<{ deuda: number; accion: string }>()
</script>

<template>
  <div class="rounded-tarjeta bg-rose-50 p-4 ring-1 ring-rose-200" role="alert">
    <div class="flex items-start gap-3">
      <div class="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-peligro"><Lock class="size-5" /></div>
      <div class="min-w-0 flex-1">
        <p class="font-bold text-rose-900">
          <template v-if="deuda > 0">Debes {{ dinero(deuda) }} de rodamiento</template>
          <template v-else>Tienes rodamiento pendiente</template>
        </p>
        <p class="text-sm text-rose-800">Págalo para {{ accion }}.</p>
      </div>
    </div>
    <UiButton class="mt-3" bloque tamano="md" @click="$router.push({ name: 'p-pagar-rodamiento' })">Pagar rodamiento</UiButton>
  </div>
</template>
