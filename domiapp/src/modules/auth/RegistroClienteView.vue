<script setup lang="ts">
// CU-01 Registrarse como cliente (incluye CU-03). Queda en nivel básico (RN-26).
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, mensajeDe, type ProveedorSocial } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiInput from '@/design/UiInput.vue'
import UiButton from '@/design/UiButton.vue'
import UiStepper from '@/design/UiStepper.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiBadge from '@/design/UiBadge.vue'
import { celularSchema, correoOpcionalSchema, errorDe, nombreSchema } from '@/domain/rules/validacion'
import { useSesion } from '@/stores/sesion'
import PasoVerificarCelular from './PasoVerificarCelular.vue'
import PoliticaDatos from './PoliticaDatos.vue'
import CasillaOficio from '@/modules/trabajos/CasillaOficio.vue'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()

const social = route.query.cuenta
  ? { proveedor: route.query.proveedor as ProveedorSocial, cuenta: String(route.query.cuenta) }
  : undefined

const paso = ref(0)
const nombre = ref(String(route.query.nombre ?? ''))
const celular = ref('')
const correo = ref(social?.proveedor === 'google' ? social.cuenta : '')
const acepta = ref(false)
/** V9 (CU-72): al terminar, sigue a registrar sus oficios. */
const conOficio = ref(false)
const errores = ref<Record<string, string | null>>({})
const cargando = ref(false)
const errorGeneral = ref<string | null>(null)
const yaExiste = ref(false)

const titulos = ['Crea tu cuenta', 'Verifica tu celular', 'Un último paso']

async function validarDatos() {
  errores.value = {
    nombre: errorDe(nombreSchema, nombre.value),
    celular: errorDe(celularSchema, celular.value),
    correo: errorDe(correoOpcionalSchema, correo.value),
  }
  if (Object.values(errores.value).some(Boolean)) return
  cargando.value = true
  try {
    const { existe } = await api.auth.existeCelular(celular.value)
    if (existe) yaExiste.value = true
    else paso.value = 1
  } finally {
    cargando.value = false
  }
}

async function crear() {
  cargando.value = true
  errorGeneral.value = null
  try {
    await api.auth.registrarCliente({ nombre: nombre.value, celular: celular.value, correo: correo.value, aceptaPolitica: acepta.value, social })
    await sesion.refrescar()
    if (conOficio.value) await router.replace({ name: 'trabajos-oficios', query: { siguiente: '/c/inicio?bienvenida=1' } })
    else await router.replace({ name: 'c-inicio', query: { bienvenida: '1' } })
  } catch (e) {
    errorGeneral.value = mensajeDe(e)
  } finally {
    cargando.value = false
  }
}

const atras = computed(() => paso.value === 0)
</script>

<template>
  <UiTopBar :atras="atras" titulo="" transparente>
    <template v-if="paso > 0" #derecha>
      <button class="px-3 text-sm font-semibold text-stone-500" @click="paso--">Atrás</button>
    </template>
  </UiTopBar>
  <main class="pb-seguro px-5">
    <UiStepper :total="3" :actual="paso" class="mb-6" />

    <section v-if="paso === 0">
      <h1 class="text-3xl font-extrabold">{{ titulos[0] }}</h1>
      <p class="mt-1 text-stone-500">Toma un minuto. Solo necesitas tu nombre y tu celular.</p>
      <UiBadge v-if="social" tono="info" class="mt-3">Con {{ social.proveedor === 'google' ? 'Google' : 'Apple' }}: {{ social.cuenta }}</UiBadge>
      <form class="mt-6 flex flex-col gap-5" @submit.prevent="validarDatos">
        <UiInput v-model="nombre" etiqueta="Nombre y apellido" autocomplete="name" placeholder="Ej. Laura Gómez" :error="errores.nombre" />
        <UiInput v-model="celular" etiqueta="Celular" prefijo="+57" inputmode="tel" autocomplete="tel-national" placeholder="300 123 4567" :maxlength="12" :error="errores.celular" ayuda="Lo usamos para el código y para las llamadas desde la app." />
        <UiInput v-model="correo" etiqueta="Correo (opcional)" tipo="email" inputmode="email" autocomplete="email" placeholder="tucorreo@ejemplo.com" :error="errores.correo" />
        <UiButton bloque tipo="submit" :cargando="cargando">Continuar</UiButton>
      </form>
    </section>

    <PasoVerificarCelular v-else-if="paso === 1" :celular="celular" @verificado="paso = 2" @cambiar-numero="paso = 0" />

    <section v-else>
      <h1 class="text-3xl font-extrabold">{{ titulos[2] }}</h1>
      <p class="mt-1 mb-5 text-stone-500">Lee cómo cuidamos tus datos.</p>
      <PoliticaDatos v-model="acepta" />
      <CasillaOficio v-model="conOficio" class="mt-4" />
      <p v-if="errorGeneral" class="mt-3 text-sm text-peligro" role="alert">{{ errorGeneral }}</p>
      <UiButton bloque class="mt-5" :deshabilitado="!acepta" :cargando="cargando" @click="crear">Crear mi cuenta</UiButton>
      <p class="mt-3 text-center text-xs text-stone-500">Con la cuenta básica puedes pedir pedidos, mandados y acarreos. Para traslados te pediremos verificar tu identidad.</p>
    </section>
  </main>

  <UiBottomSheet v-model="yaExiste" titulo="Ese celular ya tiene cuenta">
    <p class="text-stone-600">Ya hay una cuenta registrada con este número. Inicia sesión para continuar.</p>
    <UiButton bloque class="mt-5" @click="router.replace({ name: 'entrar' })">Iniciar sesión</UiButton>
  </UiBottomSheet>
</template>
