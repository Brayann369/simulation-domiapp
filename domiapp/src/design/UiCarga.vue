<script setup lang="ts">
/**
 * Envoltorio de los tres estados de una carga: skeleton, error con *Reintentar* y contenido.
 *
 *   const { datos, cargando, error, reintentar } = useDatos(() => api.quejas.misQuejas())
 *
 *   <UiCarga :cargando="cargando" :error="error" :reintentar="reintentar">
 *     <ListaQuejas :quejas="datos!" />
 *   </UiCarga>
 *
 * Slots opcionales: `#cargando` (skeleton propio) y `#vacio` con la prop `vacio` (estado vacío).
 */
import UiErrorReintentar from './UiErrorReintentar.vue'
import UiSkeleton from './UiSkeleton.vue'

withDefaults(
  defineProps<{
    cargando: boolean
    error?: string | null
    reintentar?: () => unknown
    vacio?: boolean
    /** Filas de skeleton por defecto. */
    filas?: number
  }>(),
  { error: null, filas: 3 },
)
</script>

<template>
  <div v-if="cargando" aria-busy="true" aria-label="Cargando" class="flex flex-col gap-3">
    <slot name="cargando">
      <UiSkeleton v-for="i in filas" :key="i" alto="4.5rem" />
    </slot>
  </div>
  <UiErrorReintentar v-else-if="error" :mensaje="error" :reintentar="reintentar" />
  <slot v-else-if="vacio" name="vacio" />
  <slot v-else />
</template>
