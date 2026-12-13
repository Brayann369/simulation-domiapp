<script setup lang="ts">
// V10, La Plaza, Fase 5 (CU-101, CU-102): encabezado de una conversación del Mercado dentro del chat de
// Trabajos. "Conversación sobre: título" lleva a la publicación; debajo, la recogida o el botón para
// pedirla (solo el comprador, en la app de clientes).
import { ChevronRight, ShoppingBag } from 'lucide-vue-next'
import { api, type VistaChatTrabajo } from '@/api'
import UiButton from '@/design/UiButton.vue'
import { useAccion } from '@/composables/useAccion'
import { useSesion } from '@/stores/sesion'
import EstadoRecogidaPlaza from './EstadoRecogidaPlaza.vue'

const props = defineProps<{ chat: VistaChatTrabajo }>()
const emit = defineEmits<{ cambio: [] }>()
const sesion = useSesion()
const accion = useAccion()

async function pedir() {
  const plaza = props.chat.plaza
  if (!plaza) return
  const r = await accion.ejecutar(() => api.plaza.pedirQueMeLoTraigan(plaza.publicacionId), { exito: 'Le avisamos al vendedor', toastError: true })
  if (r) emit('cambio')
}
</script>

<template>
  <div v-if="chat.plaza" class="flex flex-col gap-2 border-b border-stone-100 bg-white px-4 py-2">
    <RouterLink :to="{ name: 'plaza-publicacion', params: { id: chat.plaza.publicacionId } }" class="flex min-h-11 items-center gap-2 text-sm text-stone-600 active:bg-stone-50">
      <ShoppingBag class="size-4 shrink-0 text-marca-600" aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate">Conversación sobre: <span class="font-semibold">{{ chat.plaza.titulo }}</span></span>
      <ChevronRight class="size-4 shrink-0" aria-hidden="true" />
    </RouterLink>
    <EstadoRecogidaPlaza v-if="chat.recogida && (chat.recogida.estado !== 'rechazada' || chat.plaza.soyVendedor)" :r="chat.recogida" @cambio="emit('cambio')" />
    <template v-if="!chat.plaza.soyVendedor && sesion.cliente && chat.abierto && (!chat.recogida || chat.recogida.estado === 'rechazada')">
      <EstadoRecogidaPlaza v-if="chat.recogida" :r="chat.recogida" />
      <UiButton bloque tamano="sm" variante="secundario" :cargando="accion.cargando.value" @click="pedir">Pedir que me lo traigan</UiButton>
    </template>
  </div>
</template>
