<script setup lang="ts">
// CU-81 Ver interesados: quien publicó ve el perfil de cada uno (RN-58), su mensaje y el chat.
// Nunca el número (RN-51).
import { MessageCircle } from 'lucide-vue-next'
import type { InteresadoVista } from '@/api'
import { haceCuanto } from '@/domain/formato'
import { useAhora } from '@/composables/useAhora'
import TarjetaTrabajador from './TarjetaTrabajador.vue'

defineProps<{ interesados: InteresadoVista[] }>()
const ahora = useAhora(60_000)
</script>

<template>
  <ul class="flex flex-col gap-3" aria-label="Interesados">
    <li v-for="i in interesados" :key="i.chatId" class="flex flex-col gap-2">
      <TarjetaTrabajador :t="i.trabajador" :to="`/c/trabajos/trabajador/${i.trabajador.usuarioId}`" />
      <div class="ml-4 rounded-2xl rounded-tl-sm bg-white px-3 py-2 text-sm text-stone-700 ring-1 ring-stone-100">
        <p>«{{ i.mensaje }}»</p>
        <p class="mt-1 text-xs text-stone-400">{{ haceCuanto(i.en, ahora) }}</p>
      </div>
      <RouterLink :to="{ name: 'trabajos-chat', params: { id: i.chatId } }" class="ml-4 flex min-h-11 items-center gap-2 self-start rounded-2xl px-3 font-semibold text-marca-700 active:bg-marca-50">
        <MessageCircle class="size-5" aria-hidden="true" />Abrir el chat
      </RouterLink>
    </li>
  </ul>
</template>
