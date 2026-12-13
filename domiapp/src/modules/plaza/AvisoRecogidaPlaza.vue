<script setup lang="ts">
// V10, La Plaza, Fase 5 (CU-102, RN-88): reemplaza el campo de origen en "Recoger un paquete" cuando el
// mandado es para una compra del Mercado. El comprador no ve la dirección del vendedor.
import { ShoppingBag } from 'lucide-vue-next'
import type { RecogidaPlazaVista } from '@/api'
import UiSkeleton from '@/design/UiSkeleton.vue'

defineProps<{ etiqueta: string; recogida: RecogidaPlazaVista | null; error: string | null }>()
</script>

<template>
  <div class="flex flex-col gap-2">
    <p class="text-sm font-medium text-stone-700">{{ etiqueta }}</p>
    <p v-if="error" class="rounded-2xl bg-rose-50 p-3 text-sm text-rose-900" role="alert">{{ error }}</p>
    <UiSkeleton v-else-if="!recogida" alto="4.5rem" />
    <div v-else class="flex items-start gap-3 rounded-2xl bg-white p-3 ring-1 ring-stone-200">
      <span class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-green-600 text-sm font-bold text-white" aria-hidden="true">A</span>
      <div class="min-w-0 flex-1">
        <p class="font-medium break-words">Donde {{ recogida.otro }}, el vendedor</p>
        <p class="flex items-center gap-1 text-sm text-stone-600"><ShoppingBag class="size-4 shrink-0 text-marca-600" aria-hidden="true" /><span class="truncate">{{ recogida.publicacion.titulo }} · La Plaza</span></p>
        <p class="mt-1 text-xs text-stone-500">Su dirección solo la verá el domiciliario que acepte.</p>
        <p v-if="!recogida.puedePedirDomicilio" class="mt-1 text-sm font-semibold text-amber-700" role="status">
          {{ recogida.servicioId ? 'Ya pediste el domicilio de esta compra.' : 'El vendedor todavía no confirma la recogida.' }}
        </p>
      </div>
    </div>
  </div>
</template>
