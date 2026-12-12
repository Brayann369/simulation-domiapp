<script setup lang="ts">
// CU-82 y CU-84: el "Contraté a" como lo ve cada parte, con lo que le toca hacer. Vive dentro del chat
// y en "Mis trabajos". El trabajador acepta o no; cualquiera marca terminado; los dos se califican
// (15 días, RN-61) y el trabajador responde la reseña una vez (CU-84 4a). Quien contrató nunca ve
// cómo lo calificaron (decisión 25).
import { computed, ref } from 'vue'
import { CalendarClock, CircleCheck, CircleX, Handshake, Hourglass, MessageSquareReply, Star } from 'lucide-vue-next'
import { api, type VistaAcuerdo } from '@/api'
import UiButton from '@/design/UiButton.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import { useAccion } from '@/composables/useAccion'
import { fecha } from '@/domain/formato'
import { CONFIG } from '@/domain/config'
import HojaCalificarTrabajador from './HojaCalificarTrabajador.vue'
import HojaCalificarContratante from './HojaCalificarContratante.vue'
import HojaResponderResena from './HojaResponderResena.vue'

const props = defineProps<{ a: VistaAcuerdo }>()
const emit = defineEmits<{ cambio: [] }>()
const accion = useAccion()

const hojaCalificar = ref(false)
const hojaResponder = ref(false)
const hojaTerminado = ref(false)

const titulo = computed(() => {
  const a = props.a
  switch (a.estado) {
    case 'propuesto':
      return a.soyTrabajador ? `¿${a.otro.nombre} te contrató?` : `Esperando que ${a.trabajador} confirme`
    case 'rechazado':
      return a.soyTrabajador ? 'Dijiste que todavía no acordaron' : `${a.trabajador} no aceptó`
    case 'confirmado':
      return 'Trabajo acordado'
    case 'terminado':
      return 'Trabajo terminado'
    default:
      return 'Trabajo cerrado'
  }
})

const icono = computed(() => ({ propuesto: Hourglass, rechazado: CircleX, confirmado: Handshake, terminado: CircleCheck, cerrado: CircleCheck })[props.a.estado])
const tono = computed(() => (props.a.estado === 'rechazado' ? 'bg-stone-100 text-stone-500' : props.a.estado === 'cerrado' ? 'bg-stone-100 text-stone-600' : 'bg-marca-50 text-marca-700'))

async function responder(acepta: boolean) {
  const r = await accion.ejecutar(() => api.trabajos.responderContratacion(props.a.id, acepta), {
    exito: acepta ? 'Listo: el trabajo quedó acordado' : 'Le avisamos que todavía no acordaron',
    toastError: true,
  })
  if (r) emit('cambio')
}

async function terminar() {
  hojaTerminado.value = false
  const r = await accion.ejecutar(() => api.trabajos.marcarTerminado(props.a.id), { exito: 'Marcado como terminado', toastError: true })
  if (r) {
    emit('cambio')
    hojaCalificar.value = r.puedoCalificar
  }
}
</script>

<template>
  <section class="tarjeta p-4 ring-1 ring-stone-200" :aria-label="titulo">
    <div class="flex items-start gap-3">
      <span class="flex size-10 shrink-0 items-center justify-center rounded-full" :class="tono"><component :is="icono" class="size-5" aria-hidden="true" /></span>
      <div class="min-w-0 flex-1">
        <p class="font-bold">{{ titulo }}</p>
        <p class="text-sm text-stone-500">{{ a.oficio }}{{ a.publicacion?.tipo === 'empleo' ? ' · empleo' : '' }}</p>
      </div>
    </div>

    <!-- Propuesto -->
    <template v-if="a.estado === 'propuesto'">
      <template v-if="a.soyTrabajador">
        <p class="mt-3 text-sm text-stone-600">Si ya acordaron el trabajo, acéptalo: cuenta en tu perfil como trabajo confirmado.</p>
        <div class="mt-3 grid grid-cols-2 gap-2">
          <UiButton tamano="md" :cargando="accion.cargando.value" @click="responder(true)">Sí, acordamos</UiButton>
          <UiButton tamano="md" variante="secundario" :deshabilitado="accion.cargando.value" @click="responder(false)">Todavía no</UiButton>
        </div>
      </template>
      <p v-else class="mt-3 text-sm text-stone-600">Le preguntamos si están de acuerdo. Te avisamos cuando responda.</p>
    </template>

    <p v-else-if="a.estado === 'rechazado' && !a.soyTrabajador" class="mt-3 text-sm text-stone-600">
      {{ a.publicacion ? 'Tu publicación sigue abierta: puedes seguir hablando o contratar a otra persona.' : 'Pueden seguir hablando en el chat.' }}
    </p>

    <!-- Confirmado -->
    <template v-else-if="a.estado === 'confirmado'">
      <p class="mt-3 text-sm text-stone-600">Acordado el {{ fecha(a.confirmadoEn!) }}. Cuando termine, cualquiera de los dos lo marca y se califican.</p>
      <p v-if="a.terminaSoloEn" class="mt-3 flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950" role="status">
        <CalendarClock class="mt-0.5 size-4 shrink-0" aria-hidden="true" />¿Ya terminó? Si nadie lo marca, lo marcamos terminado el {{ fecha(a.terminaSoloEn) }}.
      </p>
      <UiButton tamano="md" bloque variante="secundario" class="mt-3" :cargando="accion.cargando.value" @click="hojaTerminado = true">
        <CircleCheck class="size-5" aria-hidden="true" />Trabajo terminado
      </UiButton>
    </template>

    <!-- Terminado o cerrado: calificar y responder -->
    <template v-else-if="a.estado === 'terminado' || a.estado === 'cerrado'">
      <template v-if="a.puedoCalificar">
        <p class="mt-3 text-sm text-stone-600">Tienes hasta el {{ fecha(a.calificarHasta!) }} para calificar.</p>
        <UiButton tamano="md" bloque class="mt-3" @click="hojaCalificar = true">
          <Star class="size-5" aria-hidden="true" />Calificar a {{ a.otro.nombre }}
        </UiButton>
      </template>
      <p v-else-if="a.yaCalifique" class="mt-3 flex items-center gap-1.5 text-sm text-exito"><CircleCheck class="size-4" aria-hidden="true" />Ya calificaste</p>
      <p v-else class="mt-3 text-sm text-stone-500">Se acabó el plazo para calificar.</p>

      <!-- Solo el trabajador ve la reseña que recibió -->
      <div v-if="a.soyTrabajador && a.resenaRecibida" class="mt-3 rounded-2xl bg-stone-50 p-3">
        <p class="flex items-center gap-1 text-sm font-semibold" :aria-label="`${a.resenaRecibida.estrellas} de 5 estrellas`">
          <Star v-for="n in 5" :key="n" class="size-4" :class="n <= a.resenaRecibida.estrellas ? 'fill-amber-400 text-amber-400' : 'text-stone-300'" aria-hidden="true" />
          <span class="ml-1">{{ a.otro.nombre }} te calificó</span>
        </p>
        <p v-if="a.resenaRecibida.etiquetas.length" class="mt-1 text-xs text-stone-500">{{ a.resenaRecibida.etiquetas.join(' · ') }}</p>
        <p v-if="a.resenaRecibida.resena" class="mt-1 text-sm text-stone-700">«{{ a.resenaRecibida.resena }}»</p>
        <p v-if="a.resenaRecibida.respuesta" class="mt-2 border-l-2 border-marca-200 pl-2 text-sm text-stone-600">Tu respuesta: {{ a.resenaRecibida.respuesta.texto }}</p>
        <button v-else-if="a.puedoResponder" type="button" class="mt-1 flex min-h-11 items-center gap-2 font-semibold text-marca-700" @click="hojaResponder = true">
          <MessageSquareReply class="size-4" aria-hidden="true" />Responder
        </button>
      </div>
    </template>

    <slot />
  </section>

  <UiBottomSheet v-model="hojaTerminado" titulo="¿Ya terminó el trabajo?">
    <p class="text-stone-600">Le avisamos a {{ a.otro.nombre }} y los dos tienen {{ CONFIG.trabajos.diasParaCalificar }} días para calificarse.</p>
    <UiButton bloque class="mt-5" :cargando="accion.cargando.value" @click="terminar">Sí, ya terminó</UiButton>
    <UiButton bloque variante="fantasma" class="mt-2" @click="hojaTerminado = false">Todavía no</UiButton>
  </UiBottomSheet>
  <HojaCalificarContratante v-if="a.soyTrabajador" v-model="hojaCalificar" :acuerdo-id="a.id" :nombre="a.otro.nombre" @listo="emit('cambio')" />
  <HojaCalificarTrabajador v-else v-model="hojaCalificar" :acuerdo-id="a.id" :nombre="a.otro.nombre" @listo="emit('cambio')" />
  <HojaResponderResena v-if="a.soyTrabajador" v-model="hojaResponder" :acuerdo-id="a.id" :resena="a.resenaRecibida?.resena" @listo="emit('cambio')" />
</template>
