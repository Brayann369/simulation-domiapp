<script setup lang="ts">
// CU-85 "Avísame": cuando la búsqueda no encuentra trabajadores, avisa si alguien registra ese oficio
// en el municipio o en uno cercano. Dura 30 días (decisión 13).
import { BellRing } from 'lucide-vue-next'
import { api, type AlertaTrabajoVista } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { CONFIG } from '@/domain/config'
import { useAccion } from '@/composables/useAccion'

const props = defineProps<{ oficio: { id: string; nombre: string }; municipio: string }>()
const abierto = defineModel<boolean>({ default: false })
const emit = defineEmits<{ creada: [AlertaTrabajoVista] }>()
const { cargando, error, ejecutar } = useAccion()

async function crear() {
  const r = await ejecutar(() => api.trabajos.crearAlerta(props.oficio.id), { exito: 'Listo: te avisamos' })
  if (!r) return
  abierto.value = false
  emit('creada', r)
}
</script>

<template>
  <UiBottomSheet v-model="abierto" titulo="Te avisamos">
    <div class="flex items-start gap-3">
      <span class="grid size-12 shrink-0 place-items-center rounded-2xl bg-marca-50 text-marca-600"><BellRing class="size-6" aria-hidden="true" /></span>
      <p class="text-stone-700">
        Cuando alguien registre <strong>{{ oficio.nombre }}</strong> en {{ municipio }} o en un municipio cercano, te llega un aviso.
        La alerta dura {{ CONFIG.trabajos.alertaVigenciaDias }} días.
      </p>
    </div>
    <p v-if="error" class="mt-3 text-sm text-peligro" role="alert">{{ error }}</p>
    <UiButton bloque class="mt-5" :cargando="cargando" @click="crear">Avísame</UiButton>
  </UiBottomSheet>
</template>
