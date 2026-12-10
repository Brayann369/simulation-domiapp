<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, mensajeDe, type CuentaDemo, type ProveedorSocial } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiInput from '@/design/UiInput.vue'
import UiButton from '@/design/UiButton.vue'
import UiAvatar from '@/design/UiAvatar.vue'
import { celularSchema, errorDe } from '@/domain/rules/validacion'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { inicioDe } from '@/router/acceso'
import PasoVerificarCelular from './PasoVerificarCelular.vue'
import BotonesSociales from './BotonesSociales.vue'

const router = useRouter()
const sesion = useSesion()
const toasts = useToasts()

const paso = ref<'celular' | 'codigo'>('celular')
const celular = ref('')
const error = ref<string | null>(null)
const noRegistrado = ref(false)
const cargando = ref(false)
const demos = ref<CuentaDemo[]>([])
const esDev = import.meta.env.DEV

onMounted(async () => {
  if (esDev) demos.value = await api.auth.cuentasDemo()
})

async function continuar() {
  error.value = errorDe(celularSchema, celular.value)
  noRegistrado.value = false
  if (error.value) return
  cargando.value = true
  try {
    const { existe } = await api.auth.existeCelular(celular.value)
    if (!existe) {
      noRegistrado.value = true
      return
    }
    paso.value = 'codigo'
  } catch (e) {
    error.value = mensajeDe(e)
  } finally {
    cargando.value = false
  }
}

async function terminar(fn: () => Promise<unknown>) {
  try {
    await fn()
    await sesion.refrescar()
    if (sesion.usuario) await router.replace(inicioDe(sesion.usuario))
  } catch (e) {
    toasts.error(mensajeDe(e))
  }
}

const alVerificar = () => terminar(() => api.auth.iniciarSesion(celular.value))

async function social(proveedor: ProveedorSocial, cuenta: string) {
  try {
    const r = await api.auth.iniciarSesionSocial(proveedor, cuenta)
    if (r.tipo === 'sesion') return terminar(async () => undefined)
    toasts.mostrar('Esa cuenta aún no está en DomiApp. Completa tu registro con tu celular.')
    await router.push({ name: 'registro-cliente', query: { nombre: r.nombre, cuenta: r.cuenta, proveedor: r.proveedor } })
  } catch (e) {
    toasts.error(mensajeDe(e))
  }
}
</script>

<template>
  <UiTopBar :atras="paso === 'codigo' ? false : true" titulo="" transparente />
  <main class="pb-seguro px-5">
    <template v-if="paso === 'celular'">
      <h1 class="text-3xl font-extrabold">Entra a DomiApp</h1>
      <p class="mt-1 text-stone-500">Te enviaremos un código por SMS.</p>
      <form class="mt-8 flex flex-col gap-5" @submit.prevent="continuar">
        <UiInput v-model="celular" etiqueta="Celular" prefijo="+57" inputmode="tel" autocomplete="tel-national" placeholder="300 123 4567" :maxlength="12" :error="error" />
        <div v-if="noRegistrado" class="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900" role="alert">
          No hay una cuenta con ese celular.
          <RouterLink to="/elegir" class="font-bold underline">Regístrate</RouterLink>
        </div>
        <UiButton bloque tipo="submit" :cargando="cargando">Continuar</UiButton>
      </form>
      <div class="my-6 flex items-center gap-3 text-sm text-stone-400"><div class="h-px flex-1 bg-stone-200" />o<div class="h-px flex-1 bg-stone-200" /></div>
      <BotonesSociales @elegir="social" />

      <section v-if="esDev" class="mt-8 rounded-3xl bg-sky-50 p-4">
        <p class="text-sm font-bold text-sky-900">Cuentas de prueba</p>
        <p class="mb-2 text-xs text-sky-800">Solo en desarrollo: entra sin código.</p>
        <button
          v-for="d in demos"
          :key="d.usuarioId"
          class="flex w-full items-center gap-3 rounded-2xl p-2 text-left hover:bg-sky-100"
          @click="terminar(() => api.auth.entrarComoDemo(d.usuarioId))"
        >
          <UiAvatar :nombre="d.nombre" :tamano="36" />
          <div class="min-w-0">
            <p class="text-sm font-semibold">{{ d.etiqueta }}</p>
            <p class="truncate text-xs text-stone-600">{{ d.nombre }}</p>
          </div>
        </button>
      </section>
    </template>
    <PasoVerificarCelular v-else :celular="celular" class="mt-4" @verificado="alVerificar" @cambiar-numero="paso = 'celular'" />
  </main>
</template>
