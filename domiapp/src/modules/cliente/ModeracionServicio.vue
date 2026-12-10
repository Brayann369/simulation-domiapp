<script setup lang="ts">
// V8, detalle de un servicio terminado (cliente): chat reabierto (CU-31), caso en atención (CU-61),
// línea de tiempo (RN-23) y acciones Bloquear (CU-57) y Presentar queja (CU-58) según `puedeV8`.
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Ban, MessageCircle, MessageSquareWarning } from 'lucide-vue-next'
import { api, mensajeDe, type VistaServicio } from '@/api'
import UiButton from '@/design/UiButton.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiInput from '@/design/UiInput.vue'
import { useToasts } from '@/stores/toasts'
import TarjetaCaso from '@/modules/compartido/TarjetaCaso.vue'
import LineaTiempo from './LineaTiempo.vue'

const props = defineProps<{ vista: VistaServicio; quien?: string }>()
const emit = defineEmits<{ cambio: [] }>()
const router = useRouter()
const toasts = useToasts()

const hojaBloquear = ref(false)
const motivo = ref('')
const bloqueando = ref(false)
const errorBloqueo = ref<string | null>(null)

function abrirBloqueo() {
  motivo.value = ''
  errorBloqueo.value = null
  hojaBloquear.value = true
}
async function bloquear() {
  bloqueando.value = true
  errorBloqueo.value = null
  try {
    await api.moderacion.bloquearPrestador(props.vista.servicio.id, motivo.value.trim() || undefined)
    hojaBloquear.value = false
    toasts.exito(`Listo: no te volveremos a asignar a este ${props.quien ?? 'domiciliario'}`)
    emit('cambio')
  } catch (e) {
    errorBloqueo.value = mensajeDe(e)
  } finally {
    bloqueando.value = false
  }
}

function quejarse() {
  void router.push({ name: 'queja-nueva', query: { servicio: props.vista.servicio.id } })
}
const irChat = () => router.push({ name: 'chat', params: { id: props.vista.servicio.id } })
</script>

<template>
  <!-- CU-31: chat reabierto por un reclamo -->
  <section v-if="vista.chatReabierto" class="flex flex-col gap-3 rounded-2xl bg-sky-50 p-4 text-sky-900 ring-1 ring-sky-200" role="status">
    <p class="flex items-start gap-2 text-sm">
      <MessageCircle class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <span><b>Atención al cliente reabrió el chat</b> de este servicio para resolver un reclamo.</span>
    </p>
    <UiButton tamano="md" variante="secundario" bloque @click="irChat">
      Ir al chat
      <span v-if="vista.mensajesSinLeer" class="min-w-6 rounded-full bg-marca-500 px-1.5 text-xs leading-6 text-white" :aria-label="`${vista.mensajesSinLeer} sin leer`">
        {{ vista.mensajesSinLeer }}
      </span>
    </UiButton>
  </section>

  <!-- CU-61 -->
  <div v-if="vista.caso" class="flex flex-col gap-1">
    <TarjetaCaso :caso="vista.caso" />
    <RouterLink :to="{ name: 'casos' }" class="flex min-h-11 items-center self-start px-1 text-sm font-semibold text-marca-700">Ver mis casos</RouterLink>
  </div>

  <LineaTiempo :eventos="vista.servicio.eventos" />

  <div v-if="vista.puedeV8?.bloquear || vista.puedeV8?.quejarse" class="flex flex-col gap-2">
    <UiButton v-if="vista.puedeV8?.quejarse" bloque tamano="md" variante="secundario" @click="quejarse">
      <MessageSquareWarning class="size-5" aria-hidden="true" />Presentar queja
    </UiButton>
    <UiButton v-if="vista.puedeV8?.bloquear" bloque tamano="md" variante="peligro" @click="abrirBloqueo">
      <Ban class="size-5" aria-hidden="true" />Bloquear a este {{ quien ?? 'domiciliario' }}
    </UiButton>
  </div>

  <UiBottomSheet v-model="hojaBloquear" :titulo="`¿Bloquear a este ${quien ?? 'domiciliario'}?`">
    <p class="text-stone-600">No te lo volveremos a asignar en ningún servicio. Puedes desbloquearlo cuando quieras desde tu perfil.</p>
    <div class="mt-4">
      <UiInput v-model="motivo" etiqueta="Motivo (opcional)" placeholder="Cuéntanos por qué, solo lo ve DomiApp" multilinea :maxlength="300" />
    </div>
    <p v-if="errorBloqueo" class="mt-3 rounded-2xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{{ errorBloqueo }}</p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque variante="peligro" :cargando="bloqueando" @click="bloquear">Sí, bloquear</UiButton>
      <UiButton bloque variante="fantasma" @click="hojaBloquear = false">No, volver</UiButton>
    </div>
  </UiBottomSheet>
</template>
