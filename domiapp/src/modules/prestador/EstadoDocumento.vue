<script setup lang="ts">
import UiBadge from '@/design/UiBadge.vue'
import type { EstadoDocumento } from '@/domain/types'
defineProps<{ estado: EstadoDocumento }>()
</script>

<template>
  <UiBadge :tono="estado === 'aprobado' ? 'exito' : estado === 'rechazado' ? 'peligro' : 'alerta'">
    {{ estado === 'aprobado' ? 'Aprobado' : estado === 'rechazado' ? 'Rechazado' : 'En revisión' }}
  </UiBadge>
</template>
