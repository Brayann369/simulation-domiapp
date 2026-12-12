<script setup lang="ts">
// V9 (CU-72): al crear la cuenta, casilla opcional para registrar oficios justo después.
import { Hammer } from 'lucide-vue-next'

const marcada = defineModel<boolean>({ default: false })
</script>

<template>
  <label class="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl bg-marca-50 p-4 ring-1 ring-marca-200">
    <input v-model="marcada" type="checkbox" class="size-6 shrink-0 accent-marca-500" />
    <span class="flex-1">
      <span class="block font-semibold">Además tengo un oficio</span>
      <span class="text-sm text-stone-600">Albañil, aseo, cosecha… Opcional: lo registras al terminar.</span>
    </span>
    <Hammer class="size-6 shrink-0 text-marca-600" aria-hidden="true" />
  </label>
</template>
