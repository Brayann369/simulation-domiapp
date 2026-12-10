<script setup lang="ts">
// CU-05 paso 3: cambiar la cédula u otro documento devuelve la cuenta a revisión.
import { computed, ref } from 'vue'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import { NOMBRE_DOCUMENTO } from '@/domain/config'
import { cedulaSchema, errorDe } from '@/domain/rules/validacion'
import type { TipoDocumento } from '@/domain/types'
import { useSesion } from '@/stores/sesion'
import { useAccion } from '@/composables/useAccion'
import EstadoDocumento from './EstadoDocumento.vue'

const sesion = useSesion()
const p = computed(() => sesion.prestador!)
const cambiando = ref<TipoDocumento | null>(null)
const foto = ref<string>()
const cedula = ref('')
const errorCedula = ref<string | null>(null)
const { cargando, error, ejecutar } = useAccion()

function abrir(t: TipoDocumento) {
  cambiando.value = t
  foto.value = undefined
  cedula.value = p.value.cedula
}

async function enviar() {
  if (!cambiando.value || !foto.value) return
  if (cambiando.value === 'cedula') {
    errorCedula.value = errorDe(cedulaSchema, cedula.value)
    if (errorCedula.value) return
  }
  const t = cambiando.value
  const ok = await ejecutar(
    () => api.perfil.actualizarDocumentos({ cedula: t === 'cedula' ? cedula.value : undefined, documentos: [{ tipo: t, foto: foto.value! }] }),
    { exito: 'Documento enviado a revisión' },
  )
  if (ok) cambiando.value = null
}
</script>

<template>
  <UiTopBar titulo="Documentos" atras="/p/perfil" />
  <main v-if="sesion.prestador" class="px-4 py-5">
    <ul class="tarjeta divide-y divide-stone-100">
      <li v-for="d in p.documentos" :key="d.tipo" class="flex items-center gap-3 p-4">
        <img v-if="d.foto" :src="d.foto" alt="" class="size-12 rounded-lg object-cover" />
        <div v-else class="flex size-12 items-center justify-center rounded-lg bg-stone-100 text-xl">📄</div>
        <div class="flex-1">
          <p class="font-medium">{{ NOMBRE_DOCUMENTO[d.tipo] }}</p>
          <EstadoDocumento :estado="d.estado" />
        </div>
        <UiButton tamano="sm" variante="secundario" @click="abrir(d.tipo)">Actualizar</UiButton>
      </li>
    </ul>
    <p class="mt-4 px-2 text-sm text-stone-500">Al actualizar un documento tu cuenta vuelve a revisión hasta que el equipo de DomiApp lo apruebe.</p>
  </main>

  <UiBottomSheet :model-value="Boolean(cambiando)" :titulo="cambiando ? `Actualizar ${NOMBRE_DOCUMENTO[cambiando]}` : ''" @update:model-value="cambiando = null">
    <div class="flex flex-col gap-4">
      <UiInput v-if="cambiando === 'cedula'" v-model="cedula" etiqueta="Número de cédula" inputmode="numeric" :error="errorCedula" />
      <UiPhotoPicker v-if="cambiando" v-model="foto" :etiqueta="NOMBRE_DOCUMENTO[cambiando]!" />
      <p v-if="error" class="text-sm text-peligro">{{ error }}</p>
      <UiButton bloque :deshabilitado="!foto" :cargando="cargando" @click="enviar">Enviar a revisión</UiButton>
    </div>
  </UiBottomSheet>
</template>
