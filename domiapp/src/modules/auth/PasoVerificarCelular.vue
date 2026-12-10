<script setup lang="ts">
// CU-03: verificar el celular con el código por SMS (simulado).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { api, mensajeDe } from '@/api'
import UiOtpInput from '@/design/UiOtpInput.vue'
import UiButton from '@/design/UiButton.vue'
import { useSms } from '@/stores/sms'
import { formatearCelular } from '@/domain/rules/validacion'
import { CONFIG } from '@/domain/config'

const props = defineProps<{ celular: string }>()
const emit = defineEmits<{ verificado: []; cambiarNumero: [] }>()

const sms = useSms()
const codigo = ref('')
const error = ref<string | null>(null)
const verificando = ref(false)
const reenviarEn = ref(0)
const ahoraReal = ref(Date.now())
const reloj = setInterval(() => (ahoraReal.value = Date.now()), 500)
onBeforeUnmount(() => clearInterval(reloj))
const segundos = computed(() => Math.max(0, Math.ceil((reenviarEn.value - ahoraReal.value) / 1000)))

async function enviar() {
  error.value = null
  try {
    await api.auth.enviarCodigo(props.celular)
    // El reenvío se cuenta en segundos reales para que no dependa de la velocidad del reloj simulado.
    reenviarEn.value = Date.now() + CONFIG.otp.reenviarTrasSeg * 1000
  } catch (e) {
    error.value = mensajeDe(e)
  }
}

async function verificar(c = codigo.value) {
  if (c.length < CONFIG.otp.longitud || verificando.value) return
  verificando.value = true
  error.value = null
  try {
    await api.auth.verificarCodigo(props.celular, c)
    sms.ocultar()
    emit('verificado')
  } catch (e) {
    error.value = mensajeDe(e)
    codigo.value = ''
  } finally {
    verificando.value = false
  }
}

watch(
  () => sms.autollenar,
  (a) => {
    if (!a) return
    codigo.value = a.codigo
    void verificar(a.codigo)
  },
)

onMounted(enviar)
</script>

<template>
  <div class="flex flex-col gap-6">
    <div>
      <h2 class="text-2xl font-extrabold">Escribe el código</h2>
      <p class="mt-1 text-stone-500">
        Lo enviamos por SMS al <b class="text-tinta">{{ formatearCelular(celular) }}</b>.
        <button class="font-semibold text-marca-600" @click="emit('cambiarNumero')">Cambiar</button>
      </p>
    </div>
    <UiOtpInput v-model="codigo" :longitud="CONFIG.otp.longitud" :error="Boolean(error)" @completo="verificar" />
    <p v-if="error" class="-mt-3 text-sm text-peligro" role="alert">{{ error }}</p>
    <UiButton bloque :cargando="verificando" :deshabilitado="codigo.length < CONFIG.otp.longitud" @click="verificar()">Verificar</UiButton>
    <p class="text-center text-sm text-stone-500">
      <template v-if="segundos > 0">¿No te llegó? Puedes pedir otro en {{ segundos }} s</template>
      <button v-else class="font-semibold text-marca-600" @click="enviar">Enviar otro código</button>
    </p>
  </div>
</template>
