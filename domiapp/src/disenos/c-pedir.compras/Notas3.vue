<script setup lang="ts">
// Diseño 3: consejos como notas pegadas en la hoja.
import type { Component } from 'vue'

defineProps<{ titulo: string; consejos: { icono: Component; titulo: string; texto: string }[] }>()
</script>

<template>
  <section :aria-label="titulo">
    <h2 class="mb-3 text-lg font-extrabold">{{ titulo }}</h2>
    <ul class="grid grid-cols-2 gap-3">
      <li v-for="c in consejos" :key="c.titulo" class="libreta-nota">
        <component :is="c.icono" class="size-5" aria-hidden="true" />
        <b class="mt-1.5 block">{{ c.titulo }}</b>
        <span class="mt-1 block">{{ c.texto }}</span>
      </li>
    </ul>
  </section>
</template>
