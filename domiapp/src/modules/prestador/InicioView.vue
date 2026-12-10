<script setup lang="ts">
// Inicio del prestador: turno del domiciliario (CU-12, CU-13, CU-14) o activación del conductor
// de carga (CU-15), bloqueo por rodamiento (CU-52), fila y saldo de retardo (RN-05, RN-06, RN-42).
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronRight, CircleCheck, Clock, Hourglass, Info, PackageCheck, ShieldAlert, ThumbsDown } from 'lucide-vue-next'
import { api, ApiError, mensajeDe, type ResumenTrabajo } from '@/api'
import UiAvatar from '@/design/UiAvatar.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiRating from '@/design/UiRating.vue'
import UiMap from '@/design/UiMap.vue'
import UiButton from '@/design/UiButton.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiSwitchGrande from '@/design/UiSwitchGrande.vue'
import UiProgreso from '@/design/UiProgreso.vue'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { useAhora } from '@/composables/useAhora'
import { useDatos } from '@/composables/useDatos'
import { CONFIG, NOMBRE_VEHICULO, TIEMPO } from '@/domain/config'
import { dinero, nombreCorto } from '@/domain/formato'
import CampanaNotificaciones from '@/modules/compartido/CampanaNotificaciones.vue'
import BloqueoRodamiento from './BloqueoRodamiento.vue'
import { hhmmss, horasMinutos, mmss } from './tiempo'
import { claseDeVista, emojiDe, NOMBRE_ESTADO, nombreDe } from './textos'

const sesion = useSesion()
const toasts = useToasts()
const ahora = useAhora()
const { datos: r, cargando, error, cargar, reintentar } = useDatos(() => api.trabajo.resumen())
const router = useRouter()
/** V4/V5: servicio sin terminar (se refresca con cada 'cambio'). */
const { datos: enCurso } = useDatos(() => api.servicios.activo())
/** V8 (RN-25): al llegar al máximo de quejas del mes, la cuenta pasa a evaluación. */
const { datos: quejas } = useDatos(async () => {
  try {
    return await api.moderacion.quejasRecibidas()
  } catch {
    return null
  }
})
const enEvaluacion = computed(() => !!quejas.value && quejas.value.delMes >= quejas.value.maximo)

function irAlServicio() {
  if (enCurso.value) void router.push({ name: 'p-servicio', params: { id: enCurso.value.servicio.id } })
}

const p = computed(() => sesion.prestador!)
const esCarga = computed(() => p.value.rol === 'conductor_carga')
const marcadores = computed(() => [{ id: 'yo', punto: p.value.ubicacion, tipo: 'yo' as const }])

const activo = computed(() => r.value?.activo ?? false)
/** true si el servidor respondió rodamiento_pendiente aunque el resumen aún no muestre la deuda. */
const bloqueoPorError = ref(false)
const bloqueado = computed(() => !activo.value && ((r.value?.deudaRodamiento ?? 0) > 0 || bloqueoPorError.value))

// ---------- turno ----------
const transcurrido = computed(() => (r.value?.iniciadoEn ? ahora.value - r.value.iniciadoEn : 0))
const duracionMinimo = computed(() =>
  r.value?.iniciadoEn && r.value.minimoCumplidoEn ? r.value.minimoCumplidoEn - r.value.iniciadoEn : CONFIG.turno.minimoMs,
)
const faltaMinimo = computed(() => (r.value?.minimoCumplidoEn ? r.value.minimoCumplidoEn - ahora.value : 0))
const minimoCumplido = computed(() => faltaMinimo.value <= 0)
const esperaFila = computed(() => (r.value?.vuelveALaFilaEn ? r.value.vuelveALaFilaEn - ahora.value : 0))

// ---------- retardo y rechazos ----------
const diasParaVencer = computed(() =>
  r.value?.retardo.venceEn ? Math.max(1, Math.ceil((r.value.retardo.venceEn - ahora.value) / TIEMPO.DIA)) : 0,
)
const rechazosConRetardo = computed(() => (r.value ? Math.max(0, r.value.rechazosHoy - r.value.rechazosGratis) : 0))
const hojaRetardo = ref(false)

// ---------- acciones ----------
const procesando = ref(false)
const hojaTerminar = ref(false)

function aplicar(nuevo: ResumenTrabajo) {
  r.value = nuevo
  bloqueoPorError.value = false
}

async function ejecutar(fn: () => Promise<ResumenTrabajo>, exito: string) {
  procesando.value = true
  try {
    aplicar(await fn())
    toasts.exito(exito)
    return true
  } catch (e) {
    if (e instanceof ApiError && e.codigo === 'rodamiento_pendiente') {
      bloqueoPorError.value = true
      void cargar()
    } else if (e instanceof ApiError && e.codigo === 'turno_incompleto') {
      void cargar()
      hojaTerminar.value = true
    } else if (e instanceof ApiError && e.codigo === 'servicio_en_curso') {
      toasts.error('Termina primero el servicio en curso')
    } else {
      toasts.error(mensajeDe(e))
      if (e instanceof ApiError && (e.codigo === 'ya_en_turno' || e.codigo === 'fuera_de_turno')) void cargar()
    }
    return false
  } finally {
    procesando.value = false
  }
}

function alternar() {
  if (!r.value) return
  if (esCarga.value) {
    void ejecutar(() => api.trabajo.activar(!activo.value), activo.value ? 'Quedaste inactivo' : 'Estás activo. Te llegarán acarreos')
    return
  }
  if (!activo.value) {
    void ejecutar(() => api.trabajo.iniciarTurno(), 'Iniciaste tu turno')
    return
  }
  if (r.value.tieneServicioEnCurso || enCurso.value) {
    toasts.error('Termina primero el servicio en curso')
    irAlServicio()
    return
  }
  if (!minimoCumplido.value) {
    hojaTerminar.value = true
    return
  }
  void ejecutar(() => api.trabajo.terminarTurno(), 'Terminaste tu turno')
}

async function terminarDeTodosModos() {
  const ok = await ejecutar(() => api.trabajo.terminarTurno({ aceptaRetardo: true }), 'Terminaste tu turno. Se sumaron 30 min de retardo')
  if (ok) hojaTerminar.value = false
}

const detalleSwitch = computed(() => {
  if (esCarga.value) return activo.value ? 'Toca para quedar inactivo' : 'Toca para recibir acarreos'
  return activo.value ? `Llevas ${hhmmss(transcurrido.value)}` : 'Toca para empezar a recibir servicios'
})
</script>

<template>
  <main v-if="sesion.prestador" class="pt-seguro pb-6">
    <header class="flex items-center gap-3 px-4 py-4">
      <UiAvatar :nombre="p.nombre" :foto="p.foto" :tamano="48" />
      <div class="min-w-0 flex-1">
        <p class="truncate font-bold">{{ nombreCorto(p.nombre) }}</p>
        <div class="flex items-center gap-2">
          <UiRating :valor="p.calificacion" />
          <UiBadge v-if="p.responsable" tono="exito">Responsable</UiBadge>
        </div>
      </div>
      <UiBadge :tono="esCarga ? 'info' : 'marca'" class="shrink-0">{{ esCarga ? 'Conductor de carga' : 'Domiciliario' }}</UiBadge>
      <CampanaNotificaciones />
    </header>

    <section class="flex flex-col gap-4 px-4">
      <!-- RN-25 -->
      <RouterLink
        v-if="enEvaluacion && quejas"
        :to="{ name: 'p-quejas' }"
        class="flex min-h-16 items-start gap-3 rounded-2xl bg-rose-50 p-4 text-rose-900 ring-1 ring-rose-200"
        role="alert"
      >
        <ShieldAlert class="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <span class="min-w-0 flex-1">
          <span class="block font-bold">Tu cuenta está en evaluación</span>
          <span class="block text-sm">Tienes {{ quejas.delMes }} de {{ quejas.maximo }} quejas este mes. Toca para ver el detalle.</span>
        </span>
        <ChevronRight class="size-5 shrink-0" aria-hidden="true" />
      </RouterLink>

      <!-- Servicio en curso -->
      <button
        v-if="enCurso"
        class="flex min-h-20 w-full items-center gap-3 rounded-tarjeta bg-marca-500 p-4 text-left text-white shadow-lg shadow-marca-500/30 active:scale-[0.99]"
        @click="irAlServicio"
      >
        <span class="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-2xl" aria-hidden="true">
          {{ emojiDe(claseDeVista(enCurso)) }}
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-lg leading-tight font-extrabold">Servicio en curso · {{ NOMBRE_ESTADO[enCurso.servicio.estado] }}</span>
          <span class="block truncate text-sm text-marca-100">{{ nombreDe(claseDeVista(enCurso)) }} · {{ enCurso.servicio.origen.texto }}</span>
        </span>
        <ChevronRight class="size-6 shrink-0" aria-hidden="true" />
      </button>

      <div class="tarjeta overflow-hidden">
        <div class="h-40"><UiMap :centro="p.ubicacion" :marcadores="marcadores" :zoom="15" /></div>
        <div class="flex items-center gap-3 p-4">
          <div class="min-w-0 flex-1">
            <p class="text-sm text-stone-500">Estado</p>
            <p class="text-xl font-extrabold" :class="activo && 'text-exito'">
              <template v-if="esCarga">{{ activo ? 'Activo' : 'Inactivo' }}</template>
              <template v-else>{{ activo ? 'En turno' : 'Fuera de turno' }}</template>
            </p>
            <p class="truncate text-sm text-stone-500">{{ NOMBRE_VEHICULO[p.vehiculo.tipo] }} · {{ p.vehiculo.placa }}</p>
          </div>
        </div>
      </div>

      <!-- Cargando / error -->
      <template v-if="!r">
        <div v-if="cargando" class="flex flex-col gap-3" aria-busy="true">
          <UiSkeleton alto="4.5rem" />
          <UiSkeleton alto="6rem" />
          <div class="grid grid-cols-2 gap-3"><UiSkeleton alto="6rem" /><UiSkeleton alto="6rem" /></div>
        </div>
        <div v-else-if="error" class="tarjeta flex flex-col items-center gap-3 p-5 text-center" role="alert">
          <p class="text-sm text-peligro">{{ error }}</p>
          <UiButton tamano="md" variante="secundario" @click="reintentar">Reintentar</UiButton>
        </div>
      </template>

      <template v-else>
        <BloqueoRodamiento v-if="bloqueado" :deuda="r.deudaRodamiento" :accion="esCarga ? 'activarte' : 'iniciar turno'" />
        <RouterLink
          v-else-if="activo && r.deudaRodamiento > 0"
          :to="{ name: 'p-pagar-rodamiento' }"
          class="block rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200"
        >
          Tienes <b>{{ dinero(r.deudaRodamiento) }}</b> de rodamiento por pagar. Págalo antes de {{ esCarga ? 'volver a activarte' : 'tu próximo turno' }}.
          <span class="font-bold underline">Pagar</span>
        </RouterLink>

        <UiSwitchGrande
          :encendido="activo"
          :cargando="procesando"
          :deshabilitado="bloqueado"
          :texto-apagado="esCarga ? 'Activarme' : 'Iniciar turno'"
          :texto-encendido="esCarga ? 'Quedar inactivo' : 'Terminar turno'"
          :detalle="detalleSwitch"
          @cambiar="alternar"
        />

        <!-- Conductor de carga -->
        <p v-if="esCarga" class="flex items-start gap-2 rounded-2xl bg-sky-50 p-4 text-sm text-sky-800">
          <Info class="size-5 shrink-0" aria-hidden="true" />
          Sin turno mínimo ni retardos. Recibes solo acarreos.
        </p>

        <!-- Domiciliario -->
        <template v-else>
          <div v-if="activo" class="tarjeta flex flex-col gap-3 p-4">
            <div class="flex items-end justify-between gap-2">
              <div>
                <p class="text-sm text-stone-500">Tiempo de turno</p>
                <p class="text-3xl font-extrabold tabular-nums">{{ hhmmss(transcurrido) }}</p>
              </div>
              <p class="pb-1 text-sm text-stone-500">Mínimo 3 h</p>
            </div>
            <UiProgreso :valor="transcurrido / duracionMinimo" :tono="minimoCumplido ? 'exito' : 'marca'" etiqueta="Avance hacia el turno mínimo" />
            <p v-if="minimoCumplido" class="flex items-center gap-1.5 text-sm font-semibold text-exito">
              <CircleCheck class="size-4" aria-hidden="true" />Turno mínimo cumplido
            </p>
            <p v-else class="text-sm text-stone-500">Te faltan {{ horasMinutos(faltaMinimo) }} para las 3 h</p>

            <div class="border-t border-stone-100 pt-3">
              <p v-if="esperaFila <= 0" class="flex items-center gap-2 font-semibold text-exito">
                <span class="size-2.5 rounded-full bg-exito" aria-hidden="true" />En la fila
              </p>
              <template v-else>
                <p class="flex items-center gap-2 font-semibold text-alerta">
                  <Hourglass class="size-4" aria-hidden="true" />Vuelves a la fila en <span class="tabular-nums">{{ mmss(esperaFila) }}</span>
                </p>
                <p class="mt-0.5 text-sm text-stone-500">Esta espera cuenta como tiempo de turno.</p>
              </template>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <button class="tarjeta col-span-2 flex min-h-11 items-center gap-3 p-4 text-left active:scale-[0.99]" @click="hojaRetardo = true">
              <div class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-alerta"><Clock class="size-5" /></div>
              <div class="min-w-0 flex-1">
                <p class="text-sm text-stone-500">Saldo de retardo</p>
                <p class="text-xl font-extrabold">{{ r.retardo.saldoMin }} / {{ r.retardo.maximoMin }} min</p>
                <p v-if="r.retardo.saldoMin > 0 && r.retardo.venceEn" class="text-sm text-stone-500">
                  Vence en {{ diasParaVencer }} {{ diasParaVencer === 1 ? 'día' : 'días' }}
                </p>
              </div>
              <Info class="size-5 shrink-0 text-stone-400" aria-label="¿Cómo funciona?" />
            </button>
            <div class="tarjeta p-4">
              <ThumbsDown class="size-5 text-stone-400" aria-hidden="true" />
              <p class="mt-1 text-sm text-stone-500">Rechazos de hoy</p>
              <p class="text-lg font-extrabold">{{ Math.min(r.rechazosHoy, r.rechazosGratis) }} de {{ r.rechazosGratis }}</p>
              <p class="text-xs text-stone-500">sin retardo</p>
              <p v-if="rechazosConRetardo > 0" class="mt-1 text-xs font-semibold text-alerta">
                +{{ rechazosConRetardo }}: desde el tercero suman {{ CONFIG.rechazos.retardoPorRechazoMin }} min
              </p>
            </div>
            <div class="tarjeta p-4">
              <PackageCheck class="size-5 text-stone-400" aria-hidden="true" />
              <p class="mt-1 text-sm text-stone-500">Servicios del turno</p>
              <p class="text-lg font-extrabold">{{ r.serviciosTurno }}</p>
            </div>
          </div>
        </template>
      </template>
    </section>

    <!-- CU-14: terminar sin cumplir las 3 h -->
    <UiBottomSheet v-model="hojaTerminar" titulo="¿Terminar turno?">
      <p class="text-stone-700">
        Aún no cumples las 3 horas.
        <template v-if="faltaMinimo > 0">Te faltan <b>{{ horasMinutos(faltaMinimo) }}</b>.</template>
        Si terminas ahora se te suman <b>{{ CONFIG.turno.retardoTurnoIncompletoMin }} minutos de retardo</b>.
      </p>
      <div class="mt-5 flex flex-col gap-2">
        <UiButton bloque @click="hojaTerminar = false">Seguir en turno</UiButton>
        <UiButton bloque variante="peligro" :cargando="procesando" @click="terminarDeTodosModos">Terminar de todos modos</UiButton>
      </div>
    </UiBottomSheet>

    <!-- RN-42: explicación del saldo de retardo -->
    <UiBottomSheet v-model="hojaRetardo" titulo="Saldo de retardo">
      <ul class="flex flex-col gap-3 text-stone-700">
        <li>Sumas retardo al rechazar desde el tercer servicio del día ({{ CONFIG.rechazos.retardoPorRechazoMin }} min) o al terminar turno antes de 3 h ({{ CONFIG.turno.retardoTurnoIncompletoMin }} min).</li>
        <li>Con saldo, al iniciar turno o terminar un servicio esperas <b>{{ CONFIG.retardo.esperaNormalMin }} min</b> para volver a la fila; <b>{{ CONFIG.retardo.esperaAltaMin }} min</b> si pasa de {{ CONFIG.retardo.umbralEsperaAltaMin }} min.</li>
        <li>Cada espera descuenta del saldo y cuenta como tiempo de turno.</li>
        <li>El saldo máximo es {{ CONFIG.retardo.saldoMaximoMin }} min y vence {{ CONFIG.retardo.venceTrasDias }} días después de tu última falta.</li>
      </ul>
      <UiButton class="mt-5" bloque variante="secundario" @click="hojaRetardo = false">Entendido</UiButton>
    </UiBottomSheet>
  </main>
</template>
