<script setup lang="ts">
// V10 (P13, sección 1): un muro por municipio, con opción de ver los demás.
import { Check, MapPin } from 'lucide-vue-next'
import type { Municipio } from '@/domain/types'
import UiBottomSheet from '@/design/UiBottomSheet.vue'

defineProps<{ municipios: Municipio[]; actual: string; propio?: string }>()
const abierto = defineModel<boolean>({ default: false })
const emit = defineEmits<{ elegir: [id: string] }>()

function elegir(id: string) {
  emit('elegir', id)
  abierto.value = false
}
</script>

<template>
  <UiBottomSheet v-model="abierto" titulo="¿De qué municipio?">
    <ul class="flex flex-col">
      <li v-for="m in municipios" :key="m.id">
        <button type="button" class="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left active:bg-stone-100" :aria-pressed="m.id === actual" @click="elegir(m.id)">
          <MapPin class="size-5 text-stone-500" aria-hidden="true" />
          <span class="flex-1 font-medium">{{ m.nombre }}<span v-if="m.id === propio" class="text-sm font-normal text-stone-500"> · tu municipio</span></span>
          <Check v-if="m.id === actual" class="size-5 text-marca-600" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </UiBottomSheet>
</template>
