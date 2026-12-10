<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

const props = withDefaults(defineProps<{ longitud?: number; error?: boolean }>(), { longitud: 6 })
const valor = defineModel<string>({ default: '' })
const emit = defineEmits<{ completo: [codigo: string] }>()
const campo = ref<HTMLInputElement>()
const enfocado = ref(false)

const casillas = computed(() => Array.from({ length: props.longitud }, (_, i) => valor.value[i] ?? ''))

function alEscribir(e: Event) {
  const limpio = (e.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, props.longitud)
  valor.value = limpio
  if (limpio.length === props.longitud) emit('completo', limpio)
}

onMounted(() => campo.value?.focus())
defineExpose({ enfocar: () => campo.value?.focus() })
</script>

<template>
  <div class="relative" @click="campo?.focus()">
    <div class="flex justify-between gap-2" aria-hidden="true">
      <div
        v-for="(c, i) in casillas"
        :key="i"
        class="flex h-14 flex-1 items-center justify-center rounded-2xl bg-stone-100 text-2xl font-bold ring-2 transition"
        :class="[
          error ? 'bg-rose-50 ring-rose-300' : enfocado && i === Math.min(valor.length, longitud - 1) ? 'bg-white ring-marca-400' : 'ring-transparent',
        ]"
      >
        {{ c }}
      </div>
    </div>
    <input
      ref="campo"
      :value="valor"
      inputmode="numeric"
      autocomplete="one-time-code"
      :maxlength="longitud"
      aria-label="Código de verificación"
      class="absolute inset-0 h-full w-full opacity-0"
      @input="alEscribir"
      @focus="enfocado = true"
      @blur="enfocado = false"
    />
  </div>
</template>
