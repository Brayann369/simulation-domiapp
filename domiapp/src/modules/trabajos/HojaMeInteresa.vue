<script setup lang="ts">
// CU-80 "Me interesa": un mensaje corto para quien publicó (máximo 200 letras, decisión 19). Abre el
// chat con ese mensaje y le llega un aviso.
import { ref } from 'vue'
import { api } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import { CONFIG } from '@/domain/config'
import { useAccion } from '@/composables/useAccion'

const props = defineProps<{ publicacionId: string; oficio: string }>()
const abierto = defineModel<boolean>({ default: false })
const emit = defineEmits<{ enviado: [chatId: string] }>()
const MAXIMO = CONFIG.trabajos.maximoMensajeInteres
const SUGERIDOS = ['Puedo ir a mirar sin compromiso.', 'Tengo mis propias herramientas.', 'Tengo disponibilidad esta semana.']

const mensaje = ref('')
const { cargando, error, ejecutar } = useAccion()

function sumar(s: string) {
  const actual = mensaje.value.trim()
  mensaje.value = (actual ? `${actual} ${s}` : s).slice(0, MAXIMO)
}

async function enviar() {
  const r = await ejecutar(() => api.trabajos.meInteresa(props.publicacionId, mensaje.value), { exito: 'Listo: le avisamos a quien publicó' })
  if (!r) return
  abierto.value = false
  emit('enviado', r.chatId)
}
</script>

<template>
  <UiBottomSheet v-model="abierto" titulo="Me interesa">
    <p class="text-stone-600">Cuéntale por qué eres buena opción para este trabajo de {{ oficio.toLowerCase() }}. Le llega con tu perfil.</p>
    <UiInput v-model="mensaje" class="mt-4" multilinea etiqueta="Tu mensaje" :maxlength="MAXIMO" placeholder="Ej.: Tengo 10 años de experiencia y puedo ir mañana." />
    <p class="mt-1 text-right text-xs text-stone-400" aria-live="polite">{{ mensaje.length }}/{{ MAXIMO }}</p>
    <div class="mt-1 flex flex-wrap gap-2">
      <button v-for="s in SUGERIDOS" :key="s" type="button" class="min-h-9 rounded-full bg-stone-100 px-3 text-sm text-stone-700 active:bg-stone-200" @click="sumar(s)">{{ s }}</button>
    </div>
    <p v-if="error" class="mt-3 text-sm text-peligro" role="alert">{{ error }}</p>
    <UiButton bloque class="mt-5" :cargando="cargando" :deshabilitado="!mensaje.trim()" @click="enviar">Enviar</UiButton>
  </UiBottomSheet>
</template>
