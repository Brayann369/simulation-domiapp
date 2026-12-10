<script setup lang="ts">
// CU-05 paso 2: contacto de confianza que recibe las alertas del botón de emergencia (CU-64).
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { HeartHandshake } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiInput from '@/design/UiInput.vue'
import UiButton from '@/design/UiButton.vue'
import { celularSchema, errorDe, nombreSchema } from '@/domain/rules/validacion'
import { useSesion } from '@/stores/sesion'
import { useAccion } from '@/composables/useAccion'

const sesion = useSesion()
const router = useRouter()
const actual = computed(() => sesion.cliente?.contactoConfianza)
const nombre = ref(actual.value?.nombre ?? '')
const celular = ref(actual.value?.celular ?? '')
const errores = ref<Record<string, string | null>>({})
const { cargando, error, ejecutar } = useAccion()

async function guardar() {
  errores.value = { nombre: errorDe(nombreSchema, nombre.value), celular: errorDe(celularSchema, celular.value) }
  if (Object.values(errores.value).some(Boolean)) return
  const ok = await ejecutar(() => api.perfil.guardarContactoConfianza({ nombre: nombre.value, celular: celular.value }), { exito: 'Contacto guardado' })
  if (ok) await router.replace('/c/perfil')
}

async function quitar() {
  const ok = await ejecutar(() => api.perfil.guardarContactoConfianza(null), { exito: 'Contacto eliminado' })
  if (ok) await router.replace('/c/perfil')
}
</script>

<template>
  <UiTopBar titulo="Contacto de confianza" atras="/c/perfil" />
  <main class="flex flex-col gap-5 px-5 py-5">
    <div class="flex items-start gap-3 rounded-2xl bg-marca-50 p-4">
      <HeartHandshake class="size-7 shrink-0 text-marca-600" />
      <p class="text-sm text-marca-900">
        Si activas el botón de emergencia durante un traslado, a esta persona le llega una alerta con tu ubicación en tiempo real.
      </p>
    </div>
    <UiInput v-model="nombre" etiqueta="Nombre y apellido" :error="errores.nombre" />
    <UiInput v-model="celular" etiqueta="Celular" prefijo="+57" inputmode="tel" :maxlength="12" :error="errores.celular" />
    <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
    <UiButton bloque :cargando="cargando" @click="guardar">Guardar</UiButton>
    <UiButton v-if="actual" bloque variante="fantasma" @click="quitar">Quitar contacto</UiButton>
  </main>
</template>
