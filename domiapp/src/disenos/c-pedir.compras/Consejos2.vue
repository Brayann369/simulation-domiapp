<script setup lang="ts">
// Diseño 2: consejos en una tarjeta.
import { useId, type Component } from 'vue'

defineProps<{ titulo: string; consejos: { icono: Component; titulo: string; texto: string }[] }>()
const id = useId()
</script>

<template>
  <section class="rounded-tarjeta bg-marca-50 p-4 ring-1 ring-marca-200" :aria-labelledby="id">
    <h3 :id="id" class="font-bold text-marca-800">{{ titulo }}</h3>
    <ul class="mt-3 flex flex-col gap-3">
      <li v-for="c in consejos" :key="c.titulo" class="flex items-start gap-3">
        <component :is="c.icono" class="mt-0.5 size-5 shrink-0 text-marca-600" aria-hidden="true" />
        <p class="min-w-0 flex-1 text-sm"><b class="block text-tinta">{{ c.titulo }}</b><span class="text-stone-600">{{ c.texto }}</span></p>
      </li>
    </ul>
  </section>
</template>
