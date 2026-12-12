<script setup lang="ts">
// Guardar la dirección con su referencia como acceso rápido (Casa, Trabajo, Casa de mi mamá…).
import { computed, ref, watch } from 'vue'
import { api } from '@/api'
import { useAccion } from '@/composables/useAccion'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import { lugarDeGuardada } from '@/domain/rules/llevarme'
import type { Lugar } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { useSesion } from '@/stores/sesion'

const props = defineProps<{ tema?: string }>()
const abierta = defineModel<boolean>({ default: false })
const lugar = defineModel<Lugar | null>('lugar', { default: null })

const sesion = useSesion()
const { cargando, error, ejecutar } = useAccion()
const SUGERIDAS = ['Casa', 'Trabajo', 'Casa de mi mamá']
const nombre = ref('')
watch(abierta, (v) => {
  if (!v) return
  nombre.value = ''
  error.value = null
})
const repetida = computed(() => sesion.cliente?.direcciones.find((d) => d.etiqueta.toLowerCase() === nombre.value.trim().toLowerCase()))

async function guardar() {
  const l = lugar.value
  const etiqueta = nombre.value.trim()
  if (!l || !etiqueta) return
  const { texto: referencia, ...adjuntos } = l.referencia ?? {}
  const usuario = await ejecutar(
    () =>
      api.perfil.guardarDireccion({
        id: repetida.value?.id,
        etiqueta,
        texto: l.texto,
        referencia: referencia?.trim() || undefined,
        punto: l.punto,
        sinPunto: Boolean(l.sinPunto),
        adjuntos,
      }),
    { exito: `Guardada como "${etiqueta}"` },
  )
  if (!usuario) return
  await sesion.refrescar()
  const g = esCliente(usuario) && usuario.direcciones.find((d) => d.etiqueta === etiqueta)
  if (g) lugar.value = lugarDeGuardada(g)
  abierta.value = false
}
</script>

<template>
  <UiBottomSheet v-model="abierta" titulo="Guardar esta dirección">
    <form class="flex flex-col gap-4" :class="props.tema" @submit.prevent="guardar">
      <p class="text-sm break-words text-stone-600">{{ lugar?.texto }}</p>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="s in SUGERIDAS"
          :key="s"
          type="button"
          class="min-h-11 rounded-full px-4 text-sm font-semibold ring-1"
          :class="nombre === s ? 'bg-marca-500 text-white ring-marca-500' : 'bg-white text-stone-700 ring-stone-200'"
          :aria-pressed="nombre === s"
          @click="nombre = s"
        >
          {{ s }}
        </button>
      </div>
      <UiInput v-model="nombre" etiqueta="Nombre" placeholder="Ej. Finca de mi tío" :maxlength="30" autocomplete="off" :error="error" />
      <p v-if="repetida" class="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">
        Ya tienes guardada "{{ repetida.etiqueta }}" ({{ repetida.texto }}). Si continúas, la reemplazas.
      </p>
      <p class="text-sm text-stone-500">Se guarda también la referencia. La próxima vez la eliges con un toque.</p>
      <UiButton tipo="submit" bloque :cargando="cargando" :deshabilitado="!nombre.trim()">{{ repetida ? 'Reemplazar' : 'Guardar' }}</UiButton>
    </form>
  </UiBottomSheet>
</template>
