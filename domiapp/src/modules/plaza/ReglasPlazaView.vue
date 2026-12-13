<script setup lang="ts">
// V10 (P13, sección 16): las reglas de La Plaza para releerlas. Se llega desde Mis publicaciones y desde
// los avisos de moderación. Si la cuenta tiene una sanción vigente, la muestra arriba (RN-85).
import { computed } from 'vue'
import { Ban, CircleCheck } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useDatos } from '@/composables/useDatos'
import { fechaHora } from '@/domain/formato'
import ReglasPlaza from './ReglasPlaza.vue'
import { REGLAS_PLAZA, textoSancion } from './textos'

const { datos: perfil, cargando } = useDatos(() => api.plaza.miPerfil())
const sancion = computed(() => perfil.value?.sancion)
</script>

<template>
  <UiTopBar atras :titulo="REGLAS_PLAZA.titulo" />
  <main class="pb-seguro flex min-w-0 flex-col gap-4 px-4 pt-2">
    <UiSkeleton v-if="cargando" alto="3rem" />
    <p v-else-if="sancion" class="flex gap-2 rounded-2xl bg-rose-50 px-3 py-2.5 text-sm text-rose-900" role="status">
      <Ban class="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{{ textoSancion(sancion) }}</span>
    </p>
    <p v-else-if="perfil?.aceptoReglasEn" class="flex items-center gap-2 text-sm text-stone-500">
      <CircleCheck class="size-4 text-emerald-600" aria-hidden="true" />Las aceptaste el {{ fechaHora(perfil.aceptoReglasEn) }}
    </p>
    <ReglasPlaza />
  </main>
</template>
