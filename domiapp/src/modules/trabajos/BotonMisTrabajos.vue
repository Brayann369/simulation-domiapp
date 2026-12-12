<script setup lang="ts">
// Entrada a "Mis trabajos" (CU-82, CU-84) en la barra de la pestaña Trabajos, con cuántos esperan
// algo de quien tiene la sesión: aceptar un "Contraté a" o calificar.
import { computed } from 'vue'
import { Handshake } from 'lucide-vue-next'
import { api } from '@/api'
import { useDatos } from '@/composables/useDatos'

const { datos } = useDatos(() => api.trabajos.misTrabajos())
const porHacer = computed(() => (datos.value ?? []).filter((a) => (a.estado === 'propuesto' && a.soyTrabajador) || a.puedoCalificar).length)
</script>

<template>
  <RouterLink
    to="/trabajos/acuerdos"
    class="relative flex size-11 items-center justify-center rounded-full text-stone-700 active:bg-stone-100"
    :aria-label="porHacer ? `Mis trabajos, ${porHacer} por responder` : 'Mis trabajos'"
  >
    <Handshake class="size-6" aria-hidden="true" />
    <span v-if="porHacer" class="absolute top-1 right-1 grid min-w-5 place-items-center rounded-full bg-peligro px-1 text-[10px] font-bold text-white" aria-hidden="true">{{ porHacer }}</span>
  </RouterLink>
</template>
