<script setup lang="ts">
// RN-64 (decisión 7): otra persona creó el perfil de trabajador de quien tiene la sesión. Lo aprueba
// con el código que le llegó por SMS (y acepta la política si la cuenta también se creó así) o dice
// que no es suyo. Se muestra en los layouts y en "Mi perfil de trabajador".
import { computed, ref, watch } from 'vue'
import { Hammer } from 'lucide-vue-next'
import { api } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiOtpInput from '@/design/UiOtpInput.vue'
import PoliticaDatos from '@/modules/auth/PoliticaDatos.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import { useSesion } from '@/stores/sesion'

const emit = defineEmits<{ resuelto: [] }>()
const sesion = useSesion()
const { datos: pendiente, cargar } = useDatos(() => (sesion.usuario ? api.trabajos.asistidoPendiente() : Promise.resolve(null)))

const abierto = ref(false)
const descartadoPor = ref<string | null>(null)
const codigo = ref('')
const acepta = ref(false)
const { cargando, error, ejecutar } = useAccion()

const clave = computed(() => (pendiente.value ? `${sesion.usuario?.id}:${pendiente.value.porNombre}` : null))
watch(clave, (c) => {
  abierto.value = !!c && c !== descartadoPor.value
}, { immediate: true })
watch(abierto, (a) => {
  if (!a && clave.value) descartadoPor.value = clave.value
})

/** Desde "Mi perfil de trabajador" se vuelve a abrir aunque se haya cerrado. */
function abrir() {
  descartadoPor.value = null
  abierto.value = !!pendiente.value
}
defineExpose({ abrir })

const puede = computed(() => codigo.value.length === 6 && (!pendiente.value?.requierePolitica || acepta.value))

async function aprobar() {
  const r = await ejecutar(() => api.trabajos.confirmarAsistido(codigo.value, acepta.value), { exito: 'Tu perfil de trabajador quedó activo' })
  if (!r) return
  abierto.value = false
  await Promise.all([cargar(), sesion.refrescar()])
  emit('resuelto')
}

async function noEsMio() {
  const r = await ejecutar(async () => {
    await api.trabajos.rechazarAsistido()
    return true
  }, { exito: 'Listo: borramos ese perfil' })
  if (!r) return
  abierto.value = false
  await cargar()
  emit('resuelto')
}
</script>

<template>
  <UiBottomSheet v-if="pendiente" v-model="abierto" titulo="Crearon tu perfil de trabajador">
    <div class="flex items-start gap-3">
      <span class="grid size-12 shrink-0 place-items-center rounded-2xl bg-marca-50 text-marca-600"><Hammer class="size-6" aria-hidden="true" /></span>
      <p class="text-stone-700">
        <strong>{{ pendiente.porNombre }}</strong> creó tu perfil como <strong>{{ pendiente.oficios.join(', ') }}</strong> en {{ pendiente.municipioBase }}.
        Si estás de acuerdo, escribe el código que te llegó por mensaje de texto.
      </p>
    </div>
    <div class="mt-5">
      <UiOtpInput v-model="codigo" :error="!!error" />
    </div>
    <div v-if="pendiente.requierePolitica" class="mt-5">
      <PoliticaDatos v-model="acepta" />
    </div>
    <p v-if="error" class="mt-3 text-sm text-peligro" role="alert">{{ error }}</p>
    <UiButton bloque class="mt-5" :deshabilitado="!puede" :cargando="cargando" @click="aprobar">Aprobar mi perfil</UiButton>
    <UiButton bloque variante="fantasma" class="mt-2" :deshabilitado="cargando" @click="noEsMio">No lo quiero, bórralo</UiButton>
  </UiBottomSheet>
</template>
