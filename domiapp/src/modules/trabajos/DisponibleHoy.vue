<script setup lang="ts">
// CU-74 "Disponible hoy": dura hasta la medianoche o hasta apagarlo (RN-54).
import { api, type MiPerfilTrabajador } from '@/api'
import UiSwitchGrande from '@/design/UiSwitchGrande.vue'
import { useAccion } from '@/composables/useAccion'

const props = defineProps<{ perfil: MiPerfilTrabajador }>()
const emit = defineEmits<{ actualizado: [MiPerfilTrabajador] }>()
const { cargando, ejecutar } = useAccion()

async function cambiar() {
  const activo = !props.perfil.disponibleHoy
  const r = await ejecutar(() => api.trabajos.disponibleHoy(activo), { exito: activo ? 'Disponible hasta la medianoche' : 'Ya no sales como disponible hoy', toastError: true })
  if (r) emit('actualizado', r)
}
</script>

<template>
  <UiSwitchGrande
    :encendido="perfil.disponibleHoy"
    :cargando="cargando"
    texto-apagado="Estoy disponible hoy"
    texto-encendido="Disponible hoy"
    :detalle="perfil.disponibleHoy ? 'Hasta las 12 de la noche' : 'Sales primero en la lista'"
    @cambiar="cambiar"
  />
</template>
