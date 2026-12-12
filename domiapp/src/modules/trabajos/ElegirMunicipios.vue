<script setup lang="ts">
// CU-72 paso 3 y CU-73 (RN-53): municipio donde vive y otros a los que va a trabajar.
import { watch } from 'vue'
import { Check } from 'lucide-vue-next'
import type { Municipio } from '@/domain/types'
import { municipiosCercanosDe } from '@/domain/rules/trabajadores'

defineProps<{ municipios: Municipio[]; error?: string | null }>()
const base = defineModel<string>('base', { required: true })
const otros = defineModel<string[]>('otros', { required: true })

// El municipio base no se repite en "otros".
watch(base, (b) => {
  if (otros.value.includes(b)) otros.value = otros.value.filter((m) => m !== b)
})

function alternar(id: string) {
  otros.value = otros.value.includes(id) ? otros.value.filter((m) => m !== id) : [...otros.value, id]
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <fieldset>
      <legend class="text-sm font-semibold text-stone-700">¿En qué municipio vives?</legend>
      <div class="mt-2 grid grid-cols-2 gap-2">
        <label
          v-for="m in municipios"
          :key="m.id"
          class="flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl px-3 ring-1 ring-stone-200 has-checked:bg-marca-50 has-checked:ring-2 has-checked:ring-marca-400"
        >
          <input v-model="base" type="radio" name="municipio-base" :value="m.id" class="size-5 accent-marca-500" />
          <span class="font-medium">{{ m.nombre }}</span>
        </label>
      </div>
    </fieldset>

    <fieldset>
      <legend class="text-sm font-semibold text-stone-700">¿A qué otros municipios vas a trabajar?</legend>
      <p class="text-sm text-stone-500">Opcional. Apareces también para la gente de allá.</p>
      <div class="mt-2 flex flex-col gap-2">
        <button
          v-for="m in municipios.filter((x) => x.id !== base)"
          :key="m.id"
          type="button"
          class="flex min-h-12 items-center gap-3 rounded-2xl px-3 text-left ring-1"
          :class="otros.includes(m.id) ? 'bg-marca-50 ring-2 ring-marca-400' : 'ring-stone-200'"
          :aria-pressed="otros.includes(m.id)"
          @click="alternar(m.id)"
        >
          <span class="grid size-6 place-items-center rounded-md ring-1" :class="otros.includes(m.id) ? 'bg-marca-500 text-white ring-marca-500' : 'ring-stone-300'">
            <Check v-if="otros.includes(m.id)" class="size-4" aria-hidden="true" />
          </span>
          <span class="flex-1 font-medium">{{ m.nombre }}</span>
          <span v-if="municipiosCercanosDe(base).includes(m.id)" class="text-xs text-stone-500">Cerca de ti</span>
        </button>
      </div>
    </fieldset>
    <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
  </div>
</template>
