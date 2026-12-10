<script setup lang="ts">
// CU-05 Editar perfil: foto, nombre y correo (cliente y prestador).
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiInput from '@/design/UiInput.vue'
import UiButton from '@/design/UiButton.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import { correoOpcionalSchema, errorDe, formatearCelular, nombreSchema } from '@/domain/rules/validacion'
import { useSesion } from '@/stores/sesion'
import { useAccion } from '@/composables/useAccion'

const sesion = useSesion()
const router = useRouter()
const u = computed(() => sesion.usuario!)
const nombre = ref(u.value.nombre)
const correo = ref(u.value.correo ?? '')
const foto = ref(u.value.foto)
const errores = ref<Record<string, string | null>>({})
const { cargando, error, ejecutar } = useAccion()
const volverA = computed(() => (u.value.rol === 'cliente' ? '/c/perfil' : '/p/perfil'))

async function guardar() {
  errores.value = { nombre: errorDe(nombreSchema, nombre.value), correo: errorDe(correoOpcionalSchema, correo.value) }
  if (Object.values(errores.value).some(Boolean)) return
  const ok = await ejecutar(() => api.perfil.actualizarDatos({ nombre: nombre.value, correo: correo.value, foto: foto.value }), { exito: 'Datos guardados' })
  if (ok) await router.replace(volverA.value)
}
</script>

<template>
  <UiTopBar titulo="Mis datos" :atras="volverA" />
  <main v-if="sesion.usuario" class="flex flex-col gap-5 px-5 py-5">
    <UiPhotoPicker v-model="foto" etiqueta="Foto" lente="frontal" redonda />
    <UiInput v-model="nombre" etiqueta="Nombre completo" autocomplete="name" :error="errores.nombre" />
    <UiInput v-model="correo" etiqueta="Correo (opcional)" tipo="email" inputmode="email" :error="errores.correo" />
    <div>
      <p class="text-sm font-medium text-stone-700">Celular</p>
      <p class="mt-1 rounded-2xl bg-stone-100 px-4 py-3.5 text-stone-500">{{ formatearCelular(u.celular) }} · verificado</p>
    </div>
    <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
    <UiButton bloque :cargando="cargando" @click="guardar">Guardar</UiButton>
  </main>
</template>
