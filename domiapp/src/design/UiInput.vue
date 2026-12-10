<script setup lang="ts">
import { useId } from 'vue'

defineProps<{
  etiqueta: string
  tipo?: string
  placeholder?: string
  error?: string | null
  ayuda?: string
  prefijo?: string
  inputmode?: 'text' | 'numeric' | 'tel' | 'email' | 'search'
  autocomplete?: string
  maxlength?: number
  multilinea?: boolean
}>()
const valor = defineModel<string>({ default: '' })
const id = useId()
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="id" class="text-sm font-medium text-stone-700">{{ etiqueta }}</label>
    <div
      class="flex items-center rounded-2xl bg-stone-100 ring-1 ring-transparent transition focus-within:bg-white focus-within:ring-marca-400"
      :class="error && 'bg-rose-50 ring-rose-300'"
    >
      <span v-if="prefijo" class="pl-4 text-stone-500">{{ prefijo }}</span>
      <textarea
        v-if="multilinea"
        :id="id"
        v-model="valor"
        rows="3"
        :placeholder="placeholder"
        :maxlength="maxlength"
        :aria-invalid="Boolean(error)"
        :aria-describedby="error || ayuda ? `${id}-ayuda` : undefined"
        class="w-full resize-none bg-transparent px-4 py-3 outline-none"
      />
      <input
        v-else
        :id="id"
        v-model="valor"
        :type="tipo ?? 'text'"
        :placeholder="placeholder"
        :inputmode="inputmode"
        :autocomplete="autocomplete"
        :maxlength="maxlength"
        :aria-invalid="Boolean(error)"
        :aria-describedby="error || ayuda ? `${id}-ayuda` : undefined"
        class="min-h-13 w-full bg-transparent px-4 outline-none placeholder:text-stone-400"
      />
      <slot name="derecha" />
    </div>
    <p v-if="error || ayuda" :id="`${id}-ayuda`" :role="error ? 'alert' : undefined" class="text-sm" :class="error ? 'text-peligro' : 'text-stone-500'">
      {{ error || ayuda }}
    </p>
  </div>
</template>
