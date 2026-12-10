<script setup lang="ts">
// Franja fija "Sin conexión" (montada en App.vue). Aparece cuando el teléfono pierde la red y,
// al volver, avisa "Conexión restablecida" por un momento.
import { ref, watch } from 'vue'
import { Wifi, WifiOff } from 'lucide-vue-next'
import { useConexion } from '@/platform/conexion'

const { enLinea } = useConexion()
const recuperada = ref(false)
let espera: ReturnType<typeof setTimeout> | undefined

watch(enLinea, (v, antes) => {
  clearTimeout(espera)
  recuperada.value = v && antes === false
  if (recuperada.value) espera = setTimeout(() => (recuperada.value = false), 2500)
})
</script>

<template>
  <div class="pt-seguro pointer-events-none fixed inset-x-0 top-0 z-[80]" role="status" aria-live="polite">
    <div v-if="!enLinea" class="contenedor-movil px-3 pt-2" data-testid="sin-conexion">
      <p class="flex items-center gap-2 rounded-2xl bg-tinta px-4 py-2.5 text-sm font-medium text-white shadow-lg">
        <WifiOff class="size-4 shrink-0" aria-hidden="true" />
        Sin conexión. Revisa tus datos o el wifi; seguimos intentando.
      </p>
    </div>
    <div v-else-if="recuperada" class="contenedor-movil px-3 pt-2">
      <p class="flex items-center gap-2 rounded-2xl bg-exito px-4 py-2.5 text-sm font-medium text-white shadow-lg">
        <Wifi class="size-4 shrink-0" aria-hidden="true" />
        Conexión restablecida
      </p>
    </div>
  </div>
</template>
