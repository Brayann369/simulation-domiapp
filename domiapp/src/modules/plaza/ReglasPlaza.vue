<script setup lang="ts">
// V10 (P13, sección 16): el texto de las reglas de La Plaza. Lo usan la hoja de aceptar (CU-91) y la
// pantalla para releerlas.
import { REGLAS_PLAZA } from './textos'
</script>

<template>
  <div class="flex flex-col gap-3 text-sm text-stone-700">
    <p>{{ REGLAS_PLAZA.intro }}</p>
    <ol class="flex list-decimal flex-col gap-2 pl-5">
      <li v-for="(r, i) in REGLAS_PLAZA.reglas" :key="i">{{ r }}</li>
    </ol>
    <p class="font-semibold">{{ REGLAS_PLAZA.cierre }}</p>
  </div>
</template>
