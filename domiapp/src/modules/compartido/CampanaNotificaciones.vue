<script setup lang="ts">
// V8: campana con el número de notificaciones sin leer (se refresca con cada 'cambio').
import { computed } from 'vue'
import { Bell } from 'lucide-vue-next'
import { api } from '@/api'
import { useDatos } from '@/composables/useDatos'

const { datos } = useDatos(async () => {
  try {
    return await api.notificaciones.sinLeer()
  } catch {
    return 0
  }
})
const n = computed(() => datos.value ?? 0)
const etiqueta = computed(() => (n.value ? `Notificaciones: ${n.value} sin leer` : 'Notificaciones'))
</script>

<template>
  <RouterLink
    :to="{ name: 'notificaciones' }"
    class="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-tinta ring-1 ring-stone-200 active:bg-stone-100"
    :aria-label="etiqueta"
  >
    <Bell class="size-5" aria-hidden="true" />
    <span
      v-if="n"
      class="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-peligro px-1 text-[11px] font-bold text-white"
      aria-hidden="true"
    >
      {{ n > 99 ? '99+' : n }}
    </span>
  </RouterLink>
</template>
