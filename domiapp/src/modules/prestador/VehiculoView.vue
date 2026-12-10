<script setup lang="ts">
// CU-05 paso 3: cambiar el vehículo devuelve la cuenta a revisión del administrador (CU-10).
import { computed, reactive, ref } from 'vue'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiInput from '@/design/UiInput.vue'
import UiButton from '@/design/UiButton.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import { NOMBRE_DOCUMENTO, NOMBRE_VEHICULO, VEHICULOS_POR_TIPO } from '@/domain/config'
import { formatoPlacaEjemplo, normalizarPlaca, placaValida } from '@/domain/rules/validacion'
import type { TipoVehiculo } from '@/domain/types'
import { useSesion } from '@/stores/sesion'
import { useAccion } from '@/composables/useAccion'

const sesion = useSesion()
const p = computed(() => sesion.prestador!)
const v = reactive({ ...p.value.vehiculo })
const fotos = reactive<{ tarjeta_propiedad?: string; soat?: string; tecnomecanica?: string }>({})
const confirmar = ref(false)
const errorPlaca = ref<string | null>(null)
const { cargando, error, ejecutar } = useAccion()

const cambio = computed(() => JSON.stringify(v) !== JSON.stringify(p.value.vehiculo))
const DOCS = ['tarjeta_propiedad', 'soat', 'tecnomecanica'] as const
const completo = computed(() => DOCS.every((d) => fotos[d]))

function revisar() {
  errorPlaca.value = placaValida(v.tipo, v.placa) ? null : `Escribe la placa así: ${formatoPlacaEjemplo(v.tipo)}`
  if (!errorPlaca.value) confirmar.value = true
}

async function enviar() {
  confirmar.value = false
  await ejecutar(
    () => api.perfil.actualizarDocumentos({ vehiculo: { ...v }, documentos: DOCS.map((d) => ({ tipo: d, foto: fotos[d]! })) }),
    { exito: 'Enviamos el cambio de vehículo a revisión' },
  )
}
</script>

<template>
  <UiTopBar titulo="Vehículo" atras="/p/perfil" />
  <main v-if="sesion.prestador" class="flex flex-col gap-5 px-5 py-5">
    <div>
      <p class="mb-2 text-sm font-medium text-stone-700">Tipo de vehículo</p>
      <div class="grid grid-cols-3 gap-2">
        <button
          v-for="t in VEHICULOS_POR_TIPO[p.rol]"
          :key="t"
          class="rounded-2xl px-2 py-3 text-sm font-semibold ring-2"
          :class="v.tipo === t ? 'bg-marca-50 text-marca-700 ring-marca-400' : 'bg-stone-100 ring-transparent'"
          @click="v.tipo = t as TipoVehiculo"
        >
          {{ NOMBRE_VEHICULO[t] }}
        </button>
      </div>
    </div>
    <UiInput :model-value="v.placa" etiqueta="Placa" :maxlength="7" :error="errorPlaca" @update:model-value="v.placa = normalizarPlaca($event)" />
    <UiInput v-model="v.marca" etiqueta="Marca y referencia" />
    <UiInput v-model="v.color" etiqueta="Color" />

    <template v-if="cambio">
      <div class="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
        Si cambias de vehículo, tu cuenta vuelve a revisión y no podrás trabajar hasta que la aprueben. Sube los papeles del vehículo nuevo.
      </div>
      <UiPhotoPicker v-for="d in DOCS" :key="d" v-model="fotos[d]" :etiqueta="NOMBRE_DOCUMENTO[d]!" />
      <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
      <UiButton bloque :deshabilitado="!completo" :cargando="cargando" @click="revisar">Enviar a revisión</UiButton>
    </template>
  </main>

  <UiBottomSheet v-model="confirmar" titulo="¿Enviar el cambio?">
    <p class="text-stone-600">Tu cuenta quedará en revisión. Mientras tanto no podrás iniciar turno ni recibir servicios.</p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque @click="enviar">Sí, enviar a revisión</UiButton>
      <UiButton bloque variante="fantasma" @click="confirmar = false">Cancelar</UiButton>
    </div>
  </UiBottomSheet>
</template>
