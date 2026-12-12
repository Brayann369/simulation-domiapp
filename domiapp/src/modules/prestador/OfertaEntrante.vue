<script setup lang="ts">
// CU-21 / CU-22: oferta de servicio a pantalla completa con sonido y vibración y 30 s para
// responder (RN-28). Rechazar suma al conteo del día salvo fuera del pueblo (RN-06, RN-34).
// Va montada en PrestadorLayout para que aparezca en cualquier pestaña.
// V7 (CU-40, CU-71): pedido de un negocio (origen = negocio, destino = cliente), adelanto (RN-41),
// hora de salida si es programado y rutas compartidas (comisión RN-17).
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { BadgeCheck, Banknote, Clock, HandCoins, Landmark, MapPin, Motorbike, Navigation, ShoppingCart, Star, Store, TriangleAlert, Truck, Wallet } from 'lucide-vue-next'
import { api, ApiError, mensajeDe, type OfertaServicio } from '@/api'
import UiAnillo from '@/design/UiAnillo.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import { useAhora } from '@/composables/useAhora'
import { useDatos } from '@/composables/useDatos'
import { CONFIG } from '@/domain/config'
import { dinero, hora } from '@/domain/formato'
import { adelantoPasaTope, NOMBRE_FORMA_PAGO_PEDIDO } from '@/domain/rules/pedidos'
import { NOMBRE_MOTO, NOMBRE_PAGA } from '@/domain/rules/llevarme'
import { sonar, vibrar } from '@/platform/notifier'
import { useToasts } from '@/stores/toasts'
import TarjetaCarga from './TarjetaCarga.vue'
import { claseDeOferta, distancia, emojiDe, etiquetasPuntos, NOMBRE_PAGO, nombreDe, textoEntregas } from './textos'

const router = useRouter()
const toasts = useToasts()
const ahora = useAhora(250)
const { datos, cargar } = useDatos(() => api.servicios.ofertaActual())

/** Ofertas ya respondidas: se ocultan aunque el servidor aún no haya refrescado. */
const respondidas = ref(new Set<string>())
const accion = ref<'aceptar' | 'rechazar' | null>(null)

const oferta = computed<OfertaServicio | null>(() => {
  const o = datos.value
  if (!o || respondidas.value.has(o.servicioId) || ahora.value >= o.venceEn) return null
  return o
})
const restanteMs = computed(() => (oferta.value ? Math.max(0, oferta.value.venceEn - ahora.value) : 0))
const segundos = computed(() => Math.ceil(restanteMs.value / 1000))
const clase = computed(() => (oferta.value ? claseDeOferta(oferta.value) : null))
const puntos = computed(() => (clase.value ? etiquetasPuntos(clase.value) : { a: 'Recoger', b: 'Entregar' }))
const esCompras = computed(() => oferta.value?.tipo === 'mandado' && oferta.value.subtipo === 'compras')
const esPago = computed(() => oferta.value?.tipo === 'mandado' && oferta.value.subtipo === 'pago')

// ---------- V7: pedido a negocio y ruta compartida ----------
const esPedido = computed(() => oferta.value?.tipo === 'pedido')
const adelanto = computed(() => oferta.value?.adelanto ?? 0)
const pasaTope = computed(() => adelanto.value > 0 && adelantoPasaTope(adelanto.value))
const formaPagoPedido = computed(() => {
  const f = oferta.value?.pedido?.formaPago
  return f ? NOMBRE_FORMA_PAGO_PEDIDO[f] : null
})
const comision = computed(() => (oferta.value?.ruta ? CONFIG.comision.porRutaCompartida : CONFIG.comision.porServicio))

function marcar(id: string) {
  respondidas.value = new Set([...respondidas.value, id])
}

// ---------- sonido y vibración repetidos hasta responder o vencer ----------
let alarma: ReturnType<typeof setInterval> | null = null
function timbrar() {
  sonar(880, 180)
  setTimeout(() => sonar(1175, 220), 220)
  vibrar([300, 150, 300])
}
function pararAlarma() {
  if (alarma) clearInterval(alarma)
  alarma = null
  vibrar(0)
}
watch(
  () => oferta.value?.servicioId,
  (id, antes) => {
    if (id === antes) return
    pararAlarma()
    if (!id) return
    timbrar()
    alarma = setInterval(timbrar, 1500)
  },
  { immediate: true },
)
onBeforeUnmount(pararAlarma)

// ---------- acciones ----------
async function aceptar() {
  const o = oferta.value
  if (!o || accion.value) return
  accion.value = 'aceptar'
  pararAlarma()
  try {
    await api.servicios.aceptar(o.servicioId)
    marcar(o.servicioId)
    await router.push({ name: 'p-servicio', params: { id: o.servicioId } })
  } catch (e) {
    marcar(o.servicioId)
    toasts.error(e instanceof ApiError && e.codigo === 'no_encontrado' ? 'La oferta ya no está disponible' : mensajeDe(e))
    void cargar()
  } finally {
    accion.value = null
  }
}

async function rechazar() {
  const o = oferta.value
  if (!o || accion.value) return
  accion.value = 'rechazar'
  pararAlarma()
  try {
    await api.servicios.rechazar(o.servicioId)
    marcar(o.servicioId)
    if (o.rechazoSumaRetardo && !o.fueraDelPueblo) toasts.mostrar(`Rechazaste el servicio. +${CONFIG.rechazos.retardoPorRechazoMin} min de retardo`)
    else toasts.mostrar('Rechazaste el servicio')
  } catch (e) {
    marcar(o.servicioId)
    // Si ya venció, para el prestador el resultado es el mismo: la oferta se fue.
    if (!(e instanceof ApiError && e.codigo === 'no_encontrado')) toasts.error(mensajeDe(e))
    void cargar()
  } finally {
    accion.value = null
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-from-class="translate-y-full opacity-0"
      leave-to-class="opacity-0"
      enter-active-class="transition duration-300"
      leave-active-class="transition duration-200"
    >
      <div v-if="oferta" class="fixed inset-0 z-[55] bg-tinta/60" role="alertdialog" aria-modal="true" aria-labelledby="oferta-titulo">
        <div class="contenedor-movil pt-seguro pb-seguro flex h-full flex-col overflow-y-auto bg-stone-50">
          <!-- Cabecera con la cuenta de 30 s -->
          <div class="flex items-center gap-4 bg-marca-500 px-4 pt-5 pb-6 text-white">
            <div class="min-w-0 flex-1">
              <p class="text-sm font-semibold text-marca-100">Nuevo servicio</p>
              <h2 id="oferta-titulo" class="text-2xl leading-tight font-extrabold">
                <span aria-hidden="true">{{ emojiDe(clase ?? oferta) }}</span> {{ nombreDe(clase ?? oferta) }}
              </h2>
              <p class="mt-1 text-3xl font-extrabold tabular-nums">{{ oferta.tarifa == null ? 'Precio por acordar' : dinero(oferta.tarifa) }}</p>
            </div>
            <div class="rounded-full bg-white p-1">
              <UiAnillo
                :progreso="restanteMs / CONFIG.tiempos.aceptarOfertaMs"
                :tamano="88"
                :grosor="8"
                :tono="segundos <= 10 ? 'peligro' : 'marca'"
              >
                <span class="text-2xl font-extrabold text-tinta tabular-nums" aria-live="off">{{ segundos }}</span>
                <span class="text-[11px] text-stone-500">seg</span>
              </UiAnillo>
            </div>
          </div>

          <div class="flex flex-1 flex-col gap-3 p-4">
            <div v-if="oferta.elegido || oferta.fueraDelPueblo || oferta.clienteVerificado" class="flex flex-wrap gap-2">
              <UiBadge v-if="oferta.elegido" tono="marca"><Star class="size-3.5" aria-hidden="true" />Te eligieron</UiBadge>
              <UiBadge v-if="oferta.fueraDelPueblo" tono="alerta">Fuera del pueblo</UiBadge>
              <UiBadge v-if="oferta.clienteVerificado" tono="exito"><BadgeCheck class="size-3.5" aria-hidden="true" />Cliente verificado</UiBadge>
            </div>

            <!-- Lo propio de cada tipo (V6) -->
            <p v-if="oferta.paraNino" class="rounded-2xl bg-marca-50 p-3 text-sm font-semibold text-marca-800 ring-1 ring-marca-200">
              Servicio delicado: llevas a un niño. Al entregarlo tomas una foto.
            </p>
            <div v-if="esCompras" class="tarjeta flex items-center gap-3 p-3">
              <ShoppingCart class="size-6 shrink-0 text-marca-600" aria-hidden="true" />
              <p class="min-w-0 flex-1 text-sm">
                <b class="text-base">{{ oferta.listaCompras ?? 0 }} {{ oferta.listaCompras === 1 ? 'producto' : 'productos' }}</b><br />
                <template v-if="oferta.compras?.lugares.length"><span class="break-words">En {{ oferta.compras.lugares.join(', ') }}</span><br /></template>
                Adelantas hasta {{ dinero(CONFIG.adelantoMaximo) }}
              </p>
            </div>
            <p v-if="oferta.compras?.pasaTope" class="flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <TriangleAlert class="size-5 shrink-0" aria-hidden="true" />
              <span><b>El cliente cree que pasa de {{ dinero(CONFIG.adelantoMaximo) }}.</b> Acuérdenlo por el chat antes de comprar.</span>
            </p>
            <div v-if="esPago && oferta.pago" class="tarjeta flex items-center gap-3 p-3">
              <Wallet class="size-6 shrink-0 text-marca-600" aria-hidden="true" />
              <p class="min-w-0 flex-1 text-sm break-words">
                <template v-if="oferta.pago.abierto">
                  <b class="text-base">{{ oferta.pago.valor > 0 ? dinero(oferta.pago.valor) : 'Valor: lo acuerdan en persona' }}</b><br />
                  {{ oferta.pago.que || 'Te manda la foto del recibo' }} · {{ oferta.pago.donde ? `en ${oferta.pago.donde}` : 'pagas donde te quede más cerca' }} · recoges el dinero primero
                </template>
                <template v-else>
                  <b class="text-base">{{ dinero(oferta.pago.valor) }} en {{ oferta.pago.donde }}</b><br />
                  {{ oferta.pago.que }} · recoges el dinero primero
                </template>
              </p>
            </div>
            <TarjetaCarga v-if="oferta.carga" :carga="oferta.carga" />

            <!-- V7: pedido a un negocio (CU-40) y ruta compartida (CU-71) -->
            <template v-if="esPedido">
              <div v-if="oferta.programadoPara" class="flex items-center gap-3 rounded-2xl bg-sky-50 p-3 text-sky-900 ring-1 ring-sky-200">
                <Clock class="size-6 shrink-0" aria-hidden="true" />
                <p class="min-w-0 flex-1 text-sm">Programado: <b class="text-base">sales a las {{ hora(oferta.programadoPara) }}</b></p>
              </div>
              <div v-if="oferta.ruta" class="tarjeta flex items-center gap-3 p-3">
                <Truck class="size-6 shrink-0 text-marca-600" aria-hidden="true" />
                <p class="min-w-0 flex-1 text-sm break-words">
                  <b class="text-base">{{ textoEntregas(oferta.ruta.entregas) }} en {{ oferta.ruta.destinoMunicipio }}</b><br />
                  Comisión {{ dinero(comision) }} · cada entrega tiene su código
                </p>
              </div>
              <div v-if="oferta.pedido" class="tarjeta flex flex-col gap-2 p-3">
                <div class="flex items-center gap-3">
                  <Store class="size-6 shrink-0 text-marca-600" aria-hidden="true" />
                  <p class="min-w-0 flex-1 text-sm break-words">
                    <b class="text-base">{{ oferta.pedido.negocio }}</b><br />
                    {{ oferta.pedido.productos }} {{ oferta.pedido.productos === 1 ? 'producto' : 'productos' }}
                    <template v-if="formaPagoPedido"> · {{ formaPagoPedido.titulo }}</template>
                  </p>
                </div>
                <p v-if="oferta.pedido.cobrarAlEntregar > 0" class="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
                  Cobras {{ dinero(oferta.pedido.cobrarAlEntregar) }} al entregar
                </p>
                <p v-else class="rounded-xl bg-stone-100 px-3 py-2 text-sm text-stone-700">El cliente ya pagó todo por transferencia: no cobras al entregar</p>
              </div>
              <div
                v-if="adelanto > 0"
                class="flex items-start gap-3 rounded-2xl p-3 ring-1"
                :class="pasaTope ? 'bg-rose-50 text-rose-900 ring-rose-200' : 'bg-amber-50 text-amber-900 ring-amber-200'"
                :role="pasaTope ? 'alert' : undefined"
              >
                <component :is="pasaTope ? TriangleAlert : Wallet" class="size-6 shrink-0" aria-hidden="true" />
                <p class="min-w-0 flex-1 text-sm">
                  <UiBadge :tono="pasaTope ? 'peligro' : 'alerta'">Adelantas {{ dinero(adelanto) }}</UiBadge><br />
                  <template v-if="pasaTope"><b>Pasa de {{ dinero(CONFIG.adelantoMaximo) }}: acuérdalo con el negocio</b></template>
                  <template v-else>Pagas el pedido en el negocio con tu dinero y lo cobras al entregar</template>
                </p>
              </div>
            </template>

            <p v-if="oferta.tarifaBase" class="rounded-2xl bg-sky-50 p-3 text-sm text-sky-900 ring-1 ring-sky-200">
              <b>Tarifa base dentro del pueblo.</b> Si el viaje es más largo, acuerda el precio con el cliente antes de {{ oferta.compras ? 'empezar a comprar' : 'salir' }}.
            </p>

            <!-- Origen y destino -->
            <div class="tarjeta flex flex-col gap-3 p-4">
              <div class="flex items-start gap-3">
                <span class="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-exito text-sm font-bold text-white">A</span>
                <div class="min-w-0 flex-1">
                  <p class="text-xs text-stone-500">{{ puntos.a }} · a {{ oferta.origen.sinPunto ? 'unos ' : '' }}{{ distancia(oferta.distanciaRecogerM) }} de ti</p>
                  <p class="font-semibold break-words">{{ oferta.origen.texto }}</p>
                  <p v-if="oferta.origen.sinPunto" class="text-sm text-alerta">No está en el mapa: al aceptar ves las referencias</p>
                </div>
              </div>
              <div class="flex items-start gap-3">
                <span class="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-peligro text-sm font-bold text-white">B</span>
                <div class="min-w-0 flex-1">
                  <p class="text-xs text-stone-500">{{ puntos.b }}</p>
                  <p class="font-semibold break-words">{{ oferta.destino.texto }}</p>
                  <p v-if="oferta.destino.sinPunto" class="text-sm text-alerta">No está en el mapa: al aceptar ves las referencias</p>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div class="tarjeta p-3">
                <MapPin class="size-5 text-stone-400" aria-hidden="true" />
                <p class="mt-1 text-xs text-stone-500">A recoger</p>
                <p class="text-lg font-extrabold">{{ distancia(oferta.distanciaRecogerM) }}</p>
              </div>
              <div class="tarjeta p-3">
                <Navigation class="size-5 text-stone-400" aria-hidden="true" />
                <p class="mt-1 text-xs text-stone-500">Trayecto</p>
                <p class="text-lg font-extrabold">{{ oferta.tarifaBase ? 'Por definir' : distancia(oferta.distanciaM) }}</p>
              </div>
              <div v-if="!esPedido || !oferta.pedido" class="tarjeta col-span-2 flex items-center gap-3 p-3">
                <component :is="oferta.formaPago === 'transferencia' ? Landmark : Banknote" class="size-5 text-stone-400" aria-hidden="true" />
                <p class="text-sm text-stone-500">Pago</p>
                <p class="ml-auto font-bold">{{ NOMBRE_PAGO[oferta.formaPago] }}</p>
              </div>
              <div v-if="oferta.paga" class="tarjeta col-span-2 flex items-center gap-3 p-3">
                <HandCoins class="size-5 text-stone-400" aria-hidden="true" />
                <p class="text-sm text-stone-500">Le cobras a</p>
                <p class="ml-auto font-bold">{{ NOMBRE_PAGA[oferta.paga] }}</p>
              </div>
              <div v-if="oferta.moto" class="tarjeta col-span-2 flex items-center gap-3 p-3">
                <Motorbike class="size-5 text-stone-400" aria-hidden="true" />
                <p class="text-sm text-stone-500">El cliente prefiere</p>
                <p class="ml-auto font-bold">{{ NOMBRE_MOTO[oferta.moto] }}</p>
              </div>
            </div>

            <p v-if="oferta.paga && !oferta.descripcion" class="tarjeta p-3 text-sm text-stone-600">El cliente no dijo qué se lleva. Pregúntale por el chat al aceptar.</p>
            <p v-if="oferta.descripcion && !oferta.carga" class="tarjeta p-3 text-sm"><span class="text-stone-500">{{ oferta.tipo === 'personas' ? 'Detalle: ' : esPago ? 'Qué se paga: ' : 'Qué se lleva: ' }}</span>{{ oferta.descripcion }}</p>

            <p v-if="oferta.fueraDelPueblo" class="rounded-2xl bg-sky-50 p-3 text-sm text-sky-800">Rechazar no cuenta: es fuera del pueblo.</p>
            <p v-else-if="oferta.rechazoSumaRetardo" class="flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">
              <TriangleAlert class="size-5 shrink-0" aria-hidden="true" />
              Si rechazas se suman {{ CONFIG.rechazos.retardoPorRechazoMin }} min de retardo
            </p>

            <div class="mt-auto flex flex-col gap-3 pt-2">
              <UiButton bloque class="min-h-16 text-xl" :cargando="accion === 'aceptar'" :deshabilitado="!!accion" @click="aceptar">
                Aceptar
              </UiButton>
              <UiButton bloque variante="peligro" class="min-h-14" :cargando="accion === 'rechazar'" :deshabilitado="!!accion" @click="rechazar">
                Rechazar
              </UiButton>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
