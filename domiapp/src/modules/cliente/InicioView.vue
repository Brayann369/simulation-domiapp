<script setup lang="ts">
// Inicio del cliente: mapa, servicio activo, tarjetas de servicio y verificación.
// V6: llevarme, compras, pago y acarreo; llevarme y pago exigen cliente verificado (RN-26).
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { BadgeCheck, ChevronRight, Lock, ShieldAlert } from 'lucide-vue-next'
import { api, type PrestadorEnMapa } from '@/api'
import UiMap, { type Marcador } from '@/design/UiMap.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { useDatos } from '@/composables/useDatos'
import type { Municipio } from '@/domain/types'
import { nombreCorto } from '@/domain/formato'
import CampanaNotificaciones from '@/modules/compartido/CampanaNotificaciones.vue'
import { ESTADO_TEXTO, nombreDeVista, PEDIDOS, type TipoPedido } from './servicio'

const sesion = useSesion()
const toasts = useToasts()
const route = useRoute()
const router = useRouter()
const bienvenida = ref(route.query.bienvenida === '1')
function cerrarBienvenida(verificar: boolean) {
  bienvenida.value = false
  void router.replace(verificar ? '/c/verificar' : { query: {} })
}

const municipio = ref<Municipio | null>(null)
onMounted(async () => {
  try {
    const lista = await api.geo.municipios()
    municipio.value = lista.find((m) => m.id === sesion.cliente?.municipioId) ?? lista[0] ?? null
  } catch {
    toasts.error('No pudimos cargar el mapa')
  }
})
const { datos: prestadores } = useDatos<PrestadorEnMapa[]>(() => api.geo.prestadoresDisponibles())
const { datos: activo } = useDatos(() => api.servicios.activo())

const marcadores = computed<Marcador[]>(() => [
  ...(prestadores.value ?? []).map((p) => ({ id: p.id, punto: p.punto, tipo: p.rol === 'conductor_carga' ? ('carga' as const) : ('prestador' as const) })),
  ...(municipio.value ? [{ id: 'yo', punto: municipio.value.centro, tipo: 'yo' as const }] : []),
])

const SERVICIOS: { id: TipoPedido; texto: string }[] = [
  { id: 'llevarme', texto: 'Te lleva un domiciliario' },
  { id: 'paquete', texto: 'Lo recogen y lo llevan' },
  { id: 'compras', texto: 'Te compran lo que necesites' },
  { id: 'pago', texto: 'Pagan o consignan por ti' },
  { id: 'acarreo', texto: 'Trasteos y carga' },
]
const verificado = computed(() => sesion.cliente?.nivel === 'verificado')
const bloqueado = (t: TipoPedido) => PEDIDOS[t].verificado && !verificado.value

// RN-26: hoja que explica por qué necesita verificarse.
const hojaVerificar = ref<TipoPedido | null>(null)
const hojaVerificarAbierta = computed({
  get: () => hojaVerificar.value !== null,
  set: (v) => {
    if (!v) hojaVerificar.value = null
  },
})
const verificacionPendiente = computed(() => sesion.cliente?.verificacion.estado === 'pendiente')
function irAVerificar() {
  hojaVerificar.value = null
  void router.push('/c/verificar')
}

function pedir(t: TipoPedido) {
  if (activo.value) {
    toasts.mostrar('Ya tienes un servicio en curso')
    void router.push(`/c/servicio/${activo.value.servicio.id}`)
    return
  }
  if (bloqueado(t)) {
    hojaVerificar.value = t
    return
  }
  void router.push(`/c/pedir/${t}`)
}
function negocios() {
  void router.push('/c/negocios')
}
const disponibles = computed(() => (prestadores.value ?? []).filter((p) => p.rol === 'domiciliario').length)
</script>

<template>
  <main v-if="sesion.cliente">
    <div class="relative h-[42dvh]">
      <UiMap v-if="municipio" :centro="municipio.centro" :marcadores="marcadores" :zoom="15" />
      <UiSkeleton v-else alto="100%" class="rounded-none" />
      <div class="pt-seguro pointer-events-none absolute inset-x-0 top-0 z-[500] p-4">
        <div class="pointer-events-auto tarjeta flex items-center gap-3 px-4 py-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm text-stone-500">Hola,</p>
            <p class="truncate font-bold">{{ nombreCorto(sesion.cliente.nombre) }}</p>
          </div>
          <UiBadge v-if="sesion.cliente.nivel === 'verificado'" tono="exito"><BadgeCheck class="size-3.5" />Verificado</UiBadge>
          <UiBadge v-else tono="neutro">Básico</UiBadge>
          <CampanaNotificaciones />
        </div>
      </div>
      <div class="absolute bottom-8 left-4 z-[500] rounded-full bg-white/95 px-3 py-1.5 text-sm font-medium shadow">
        🟢 {{ disponibles }} {{ disponibles === 1 ? 'domiciliario' : 'domiciliarios' }} en turno<template v-if="municipio"> en {{ municipio.nombre }}</template>
      </div>
    </div>

    <section class="relative -mt-5 rounded-t-3xl bg-stone-50 px-4 pt-5">
      <RouterLink
        v-if="activo"
        :to="`/c/servicio/${activo.servicio.id}`"
        class="tarjeta mb-4 flex min-h-16 items-center gap-3 p-4 ring-2 ring-marca-300"
      >
        <span class="text-3xl" aria-hidden="true">{{ nombreDeVista(activo).emoji }}</span>
        <div class="min-w-0 flex-1">
          <p class="font-bold">Tu servicio · {{ ESTADO_TEXTO[activo.servicio.estado] }}</p>
          <p class="truncate text-sm text-stone-500">{{ activo.servicio.destino.texto }}</p>
        </div>
        <ChevronRight class="size-5 shrink-0 text-stone-400" />
      </RouterLink>

      <h2 class="mb-3 text-xl font-extrabold">¿Qué necesitas hoy?</h2>
      <div class="grid grid-cols-2 gap-3">
        <button
          v-for="(x, i) in SERVICIOS"
          :key="x.id"
          type="button"
          class="tarjeta relative flex min-h-32 flex-col items-start gap-1.5 p-4 text-left active:scale-[0.98]"
          :class="i === 0 && 'ring-1 ring-marca-200'"
          @click="pedir(x.id)"
        >
          <span class="text-4xl" aria-hidden="true">{{ PEDIDOS[x.id].emoji }}</span>
          <span class="font-bold leading-tight">{{ PEDIDOS[x.id].titulo }}</span>
          <span class="text-xs text-stone-500">{{ x.texto }}</span>
          <UiBadge v-if="bloqueado(x.id)" tono="alerta"><Lock class="size-3" aria-hidden="true" />Verifícate</UiBadge>
        </button>
        <button type="button" class="tarjeta flex min-h-32 flex-col items-start gap-1.5 p-4 text-left active:scale-[0.98]" @click="negocios">
          <span class="text-4xl" aria-hidden="true">🛍️</span>
          <span class="font-bold leading-tight">Pedir a un negocio</span>
          <span class="text-xs text-stone-500">Comida, droguería…</span>
        </button>
      </div>

      <RouterLink
        v-if="sesion.cliente.nivel === 'basico'"
        to="/c/verificar"
        class="tarjeta mt-4 flex items-center gap-3 p-4 ring-1 ring-amber-200"
      >
        <ShieldAlert class="size-8 shrink-0 text-alerta" />
        <div class="flex-1">
          <p class="font-bold">
            {{ sesion.cliente.verificacion.estado === 'pendiente' ? 'Estamos revisando tu identidad' : 'Verifica tu identidad' }}
          </p>
          <p class="text-sm text-stone-500">
            {{
              sesion.cliente.verificacion.estado === 'pendiente'
                ? 'Te avisamos cuando esté lista.'
                : sesion.cliente.verificacion.estado === 'rechazada'
                  ? 'Tu verificación fue rechazada. Toca para intentarlo de nuevo.'
                  : 'La necesitas para pedir traslados y servicios delicados.'
            }}
          </p>
        </div>
        <ChevronRight class="size-5 text-stone-400" />
      </RouterLink>
    </section>
  </main>

  <UiBottomSheet v-model="bienvenida" titulo="¡Bienvenido a DomiApp!">
    <p class="text-stone-600">Tu cuenta básica ya está lista: puedes pedir pedidos, mandados y acarreos.</p>
    <p class="mt-2 text-stone-600">Para pedir traslados necesitas verificar tu identidad con tu cédula y una selfie.</p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque @click="cerrarBienvenida(true)">Verificarme ahora</UiButton>
      <UiButton bloque variante="fantasma" @click="cerrarBienvenida(false)">Después</UiButton>
    </div>
  </UiBottomSheet>

  <!-- RN-26: llevarme y pago exigen cliente verificado -->
  <UiBottomSheet v-model="hojaVerificarAbierta" :titulo="verificacionPendiente ? 'Estamos revisando tu identidad' : 'Verifica tu identidad'">
    <template v-if="verificacionPendiente">
      <p class="text-stone-600">Cuando la aprobemos podrás pedir {{ hojaVerificar === 'pago' ? 'pagos y consignaciones' : 'traslados' }}. Te avisamos.</p>
      <UiButton bloque class="mt-5" @click="hojaVerificar = null">Entendido</UiButton>
    </template>
    <template v-else>
      <p class="text-stone-600">
        Para pedir {{ hojaVerificar === 'pago' ? 'pagos y consignaciones' : 'traslados' }} necesitas verificar tu identidad con tu cédula y una selfie.
      </p>
      <p class="mt-2 text-stone-600">Así cuidamos a quienes viajan y a los domiciliarios.</p>
      <div class="mt-5 flex flex-col gap-2">
        <UiButton bloque @click="irAVerificar">Verificarme ahora</UiButton>
        <UiButton bloque variante="fantasma" @click="hojaVerificar = null">Ahora no</UiButton>
      </div>
    </template>
  </UiBottomSheet>
</template>
