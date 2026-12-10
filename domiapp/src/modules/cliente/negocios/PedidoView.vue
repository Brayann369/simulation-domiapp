<script setup lang="ts">
// Detalle del pedido a un negocio: estado (CU-36..40), ítems y montos, dirección y forma de pago
// (CU-37 paso 3, RN-16), transferencia con comprobante (CU-38, CU-39 1a), propuesta de la ruta sin
// mínimo (CU-70 2a), cancelar, seguimiento del domiciliario y reseña (CU-55).
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  AlertTriangle,
  Check,
  Copy,
  Clock,
  Landmark,
  MapPin,
  MessageCircle,
  Navigation,
  ReceiptText,
  Route,
  Star,
  XCircle,
} from 'lucide-vue-next'
import { api, mensajeDe, type LugarServicio } from '@/api'
import type { FormaPagoPedido, Municipio } from '@/domain/types'
import { montosPedido, NOMBRE_FORMA_PAGO_PEDIDO } from '@/domain/rules/pedidos'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiAddressPicker from '@/design/UiAddressPicker.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import { useDatos } from '@/composables/useDatos'
import { useAhora } from '@/composables/useAhora'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { copiar } from '@/platform/portapapeles'
import { dinero, fechaHora } from '@/domain/formato'
import { cuando, ESTADO_PEDIDO_TEXTO, ESTADO_PEDIDO_TONO, faltaPara, horaCo, plural } from './textos'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const toasts = useToasts()
const ahora = useAhora(30_000)
const id = String(route.params.id)

const { datos: v, cargando, error, cargar, reintentar } = useDatos(() => api.pedidos.obtener(id))
const p = computed(() => v.value?.pedido)

const municipio = ref<Municipio | null>(null)
onMounted(async () => {
  try {
    const lista = await api.geo.municipios()
    municipio.value = lista.find((m) => m.id === sesion.cliente?.municipioId) ?? lista[0] ?? null
  } catch {
    // sin mapa: el selector de dirección no se muestra hasta que cargue
  }
})

// ---------- línea de estado ----------
const RANGO = { enviado: 0, confirmado: 1, esperando_pago: 2, pago_en_revision: 2, preparando: 3, con_domiciliario: 4, entregado: 5, cancelado: -1 } as const
const conTransferencia = computed(() => {
  const x = p.value
  if (!x) return false
  return (x.formaPago != null && x.formaPago !== 'contraentrega') || x.estado === 'esperando_pago' || x.estado === 'pago_en_revision'
})
const pasos = computed(() => {
  const x = p.value
  if (!x) return []
  const actual = RANGO[x.estado]
  const lista = [
    { rango: 0, texto: 'Enviado' },
    { rango: 1, texto: 'Confirmado por el negocio' },
    ...(conTransferencia.value ? [{ rango: 2, texto: 'Pago confirmado' }] : []),
    { rango: 3, texto: 'Preparando' },
    { rango: 4, texto: x.rutaId ? 'En la ruta' : 'Con el domiciliario' },
    { rango: 5, texto: 'Entregado' },
  ]
  return lista.map((s) => ({ ...s, hecho: actual > s.rango || x.estado === 'entregado', actual: actual === s.rango && x.estado !== 'entregado' }))
})

const productos = computed(() => (p.value?.items ?? []).filter((i) => !i.faltante).reduce((t, i) => t + i.cantidad, 0))
const hayFaltantes = computed(() => (p.value?.items ?? []).some((i) => i.faltante))

// ---------- entrega y forma de pago (RN-16) ----------
const destino = ref<LugarServicio | null>(null)
const forma = ref<FormaPagoPedido | null>(null)
watch(
  p,
  (x) => {
    if (x?.destino && !destino.value) destino.value = { texto: x.destino.texto, punto: x.destino.punto }
    if (x?.formaPago && !forma.value) forma.value = x.formaPago
  },
  { immediate: true },
)
const FORMAS: FormaPagoPedido[] = ['todo_transferencia', 'pedido_transferencia', 'contraentrega']
const montos = (f: FormaPagoPedido) => montosPedido(p.value?.subtotal ?? 0, p.value?.domicilio ?? 0, f)
const definiendo = ref(false)
/** Ya eligió entrega y pago: el formulario solo se muestra si toca "Cambiar" (antes de enviar el comprobante). */
const cambiando = ref(false)
const mostrarFormEntrega = computed(() => !!v.value?.puede.definirEntrega && (!p.value?.formaPago || cambiando.value))
async function definirEntrega() {
  if (!destino.value || !forma.value) return
  definiendo.value = true
  try {
    v.value = await api.pedidos.definirEntrega(id, destino.value, forma.value)
    cambiando.value = false
    toasts.exito(forma.value === 'contraentrega' ? 'Listo: el negocio prepara tu pedido' : 'Listo: ahora haz la transferencia')
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    definiendo.value = false
  }
}

// ---------- transferencia y comprobante (CU-38, CU-39) ----------
async function copiarTexto(t: string, que: string) {
  if (await copiar(t)) toasts.exito(`${que} copiado`)
  else toasts.error('No pudimos copiar. Cópialo a mano.')
}
const comprobante = ref<string | undefined>()
const subiendo = ref(false)
async function enviarComprobante() {
  if (!comprobante.value) return
  subiendo.value = true
  try {
    v.value = await api.pedidos.subirComprobante(id, comprobante.value)
    comprobante.value = undefined
    toasts.exito('Enviamos tu comprobante al negocio')
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    subiendo.value = false
  }
}

// ---------- propuesta de la ruta sin mínimo (CU-70 2a) ----------
const respondiendo = ref(false)
const hojaRechazar = ref(false)
async function responderPropuesta(acepta: boolean) {
  respondiendo.value = true
  try {
    v.value = await api.pedidos.responderPropuestaRuta(id, acepta)
    hojaRechazar.value = false
    toasts.mostrar(acepta ? 'Aceptaste el nuevo valor: tu pedido sale en la ruta' : 'Cancelamos tu pedido')
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    respondiendo.value = false
  }
}

// ---------- cancelar ----------
const hojaCancelar = ref(false)
const cancelando = ref(false)
async function cancelar() {
  cancelando.value = true
  try {
    v.value = await api.pedidos.cancelar(id)
    hojaCancelar.value = false
    toasts.mostrar('Cancelaste el pedido')
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    cancelando.value = false
  }
}

// ---------- reseña (CU-55) ----------
const estrellas = ref(0)
const textoResena = ref('')
const resenando = ref(false)
async function resenar() {
  if (!estrellas.value) return
  resenando.value = true
  try {
    await api.negocios.resenar(id, estrellas.value, textoResena.value.trim() || undefined)
    toasts.exito('¡Gracias por tu reseña!')
    await cargar()
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    resenando.value = false
  }
}
</script>

<template>
  <UiTopBar titulo="Tu pedido" :atras="true" />

  <main v-if="cargando" class="flex flex-col gap-3 p-4">
    <UiSkeleton alto="5rem" />
    <UiSkeleton alto="8rem" />
    <UiSkeleton alto="10rem" />
  </main>

  <UiEmptyState v-else-if="error && !v" :icono="AlertTriangle" titulo="No pudimos cargar el pedido" :texto="error">
    <UiButton @click="reintentar">Reintentar</UiButton>
  </UiEmptyState>

  <main v-else-if="v && p" class="flex min-w-0 flex-col gap-4 p-4 pb-10">
    <!-- Encabezado -->
    <RouterLink :to="`/c/negocios/${v.negocio.id}`" class="tarjeta flex items-center gap-3 p-3">
      <span class="flex size-14 shrink-0 items-center justify-center rounded-2xl text-3xl" :style="{ backgroundColor: v.negocio.color }" aria-hidden="true">
        {{ v.negocio.emoji }}
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate font-bold">{{ v.negocio.nombre }}</span>
        <span class="block text-xs text-stone-500">{{ fechaHora(p.creadoEn) }}</span>
        <UiBadge class="mt-1" :tono="ESTADO_PEDIDO_TONO[p.estado]">{{ ESTADO_PEDIDO_TEXTO[p.estado] }}</UiBadge>
      </span>
    </RouterLink>

    <!-- Cancelado -->
    <div v-if="p.estado === 'cancelado'" class="flex gap-3 rounded-2xl bg-stone-100 p-4" role="status">
      <XCircle class="mt-0.5 size-5 shrink-0 text-stone-500" aria-hidden="true" />
      <p class="min-w-0 text-stone-700">
        {{ p.canceladoPor === 'cliente' ? 'Cancelaste este pedido.' : p.canceladoPor === 'negocio' ? 'El negocio canceló este pedido.' : 'Este pedido se canceló.' }}
      </p>
    </div>

    <!-- Línea de estado -->
    <ol v-else class="tarjeta flex flex-col gap-0 p-4" aria-label="Estado del pedido">
      <li v-for="(s, i) in pasos" :key="s.rango" class="flex gap-3">
        <div class="flex flex-col items-center">
          <span
            class="flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold"
            :class="s.hecho ? 'bg-exito text-white' : s.actual ? 'bg-marca-500 text-white ring-4 ring-marca-100' : 'bg-stone-200 text-stone-500'"
          >
            <Check v-if="s.hecho" class="size-4" aria-hidden="true" />
            <template v-else>{{ i + 1 }}</template>
          </span>
          <span v-if="i < pasos.length - 1" class="my-0.5 w-0.5 flex-1 min-h-4" :class="s.hecho ? 'bg-exito' : 'bg-stone-200'" />
        </div>
        <p class="pb-3 text-sm" :class="s.actual ? 'font-bold' : s.hecho ? 'text-stone-700' : 'text-stone-400'" :aria-current="s.actual ? 'step' : undefined">
          {{ s.texto }}
        </p>
      </li>
    </ol>

    <p v-if="p.estado === 'enviado'" class="flex items-start gap-2 text-sm text-stone-600">
      <Clock class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> El negocio está revisando tu pedido. Te confirma productos y total por el chat.
    </p>
    <p v-if="p.saleEn && (p.estado === 'preparando' || p.estado === 'con_domiciliario')" class="flex items-start gap-2 text-sm text-stone-600">
      <Clock class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> El domiciliario sale hacia las {{ horaCo(p.saleEn) }} ({{ faltaPara(p.saleEn, ahora) }}).
    </p>

    <!-- Seguimiento -->
    <UiButton v-if="p.servicioId" bloque @click="router.push(`/c/servicio/${p.servicioId}`)">
      <Navigation class="size-5" aria-hidden="true" /> Ver seguimiento
    </UiButton>

    <!-- Propuesta de la ruta sin mínimo (CU-70 2a) -->
    <section v-if="p.propuestaRuta?.estado === 'propuesta' && v.puede.responderPropuestaRuta" class="rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
      <p class="font-bold text-amber-900">La ruta no completó el mínimo</p>
      <p class="mt-1 text-sm text-amber-900">
        Para que salga igual, el negocio propone un domicilio de <strong>{{ dinero(p.propuestaRuta.domicilio) }}</strong> (antes {{ dinero(p.domicilio) }}). Si no
        aceptas, tu pedido se cancela.
      </p>
      <div class="mt-3 grid grid-cols-2 gap-2">
        <UiButton tamano="md" :cargando="respondiendo" @click="responderPropuesta(true)">Aceptar</UiButton>
        <UiButton tamano="md" variante="peligro" :deshabilitado="respondiendo" @click="hojaRechazar = true">Rechazar</UiButton>
      </div>
    </section>

    <!-- Ruta compartida -->
    <section v-if="v.ruta" class="flex gap-3 rounded-2xl bg-sky-50 p-4 ring-1 ring-sky-200">
      <Route class="mt-0.5 size-5 shrink-0 text-sky-700" aria-hidden="true" />
      <div class="min-w-0 text-sm text-sky-900">
        <p class="font-bold">Ruta {{ v.ruta.origen }} → {{ v.ruta.destino }}</p>
        <p>Sale {{ cuando(v.ruta.ruta.saleEn, ahora) }} · domicilio fijo {{ dinero(v.ruta.ruta.precioPorPedido) }}</p>
        <p v-if="v.ruta.ruta.estado === 'abierta' && v.ruta.faltanParaMinimo">
          {{ v.ruta.faltanParaMinimo === 1 ? 'Falta' : 'Faltan' }} {{ plural(v.ruta.faltanParaMinimo, 'pedido', 'pedidos') }} para que salga · cierra a las {{ horaCo(v.ruta.ruta.cierraEn) }}
        </p>
        <p v-else-if="v.ruta.ruta.estado === 'lista' || (v.ruta.ruta.estado === 'abierta' && !v.ruta.faltanParaMinimo)">Ya completó el mínimo: tu ruta sale.</p>
      </div>
    </section>

    <!-- Ítems y montos -->
    <section class="tarjeta p-4">
      <h2 class="font-bold">{{ plural(productos, 'producto', 'productos') }}</h2>
      <p v-if="p.textoLibre" class="mt-2 rounded-xl bg-stone-50 p-3 text-sm break-words whitespace-pre-line text-stone-700">{{ p.textoLibre }}</p>
      <ul class="mt-2 flex flex-col gap-2">
        <li v-for="i in p.items" :key="i.id" class="flex items-start gap-2" :class="i.faltante && 'text-stone-400'">
          <span class="w-7 shrink-0 font-semibold">{{ i.cantidad }}×</span>
          <span class="min-w-0 flex-1">
            <span class="block break-words" :class="i.faltante && 'line-through'">{{ i.nombre }}</span>
            <span v-if="i.nota" class="block text-xs text-stone-500">“{{ i.nota }}”</span>
            <UiBadge v-if="i.faltante" tono="peligro" class="mt-0.5">No hay</UiBadge>
          </span>
          <span class="shrink-0" :class="i.faltante && 'line-through'">{{ dinero(i.precio * i.cantidad) }}</span>
        </li>
      </ul>
      <p v-if="hayFaltantes" class="mt-2 text-xs text-stone-500">Lo tachado no está disponible y no se cobra.</p>
      <p v-if="p.notas" class="mt-3 text-sm break-words text-stone-600"><span class="font-semibold">Notas:</span> {{ p.notas }}</p>

      <dl class="mt-4 flex flex-col gap-1 border-t border-stone-100 pt-3 text-sm">
        <div class="flex justify-between gap-2">
          <dt class="text-stone-600">Subtotal</dt>
          <dd>{{ dinero(p.subtotal) }}</dd>
        </div>
        <div class="flex justify-between gap-2">
          <dt class="text-stone-600">Domicilio</dt>
          <dd>{{ p.estado === 'enviado' && !p.domicilio ? 'Por confirmar' : dinero(p.domicilio) }}</dd>
        </div>
        <div class="flex justify-between gap-2 text-base font-extrabold">
          <dt>Total</dt>
          <dd>{{ dinero(p.total) }}</dd>
        </div>
      </dl>
    </section>

    <!-- Dirección y forma de pago (CU-37 paso 3, RN-16) -->
    <section v-if="mostrarFormEntrega" class="flex min-w-0 flex-col gap-3">
      <h2 class="text-lg font-extrabold">¿Dónde te lo entregan?</h2>
      <UiAddressPicker
        v-if="municipio"
        v-model="destino"
        etiqueta="Dirección de entrega"
        marca="destino"
        :centro="municipio.centro"
        :municipio-id="municipio.id"
        :guardadas="sesion.cliente?.direcciones"
      />
      <UiSkeleton v-else alto="5rem" />

      <fieldset class="flex min-w-0 flex-col gap-2">
        <legend class="mb-2 text-lg font-extrabold">¿Cómo pagas?</legend>
        <label
          v-for="f in FORMAS"
          :key="f"
          class="flex min-h-16 cursor-pointer items-start gap-3 rounded-2xl bg-white p-3 ring-1"
          :class="forma === f ? 'ring-2 ring-marca-400' : 'ring-stone-200'"
        >
          <input v-model="forma" type="radio" name="forma-pago" :value="f" class="mt-1 size-5 shrink-0 accent-marca-500" />
          <span class="min-w-0 flex-1">
            <span class="block font-semibold">{{ NOMBRE_FORMA_PAGO_PEDIDO[f].titulo }}</span>
            <span class="block text-sm text-stone-500">{{ NOMBRE_FORMA_PAGO_PEDIDO[f].detalle }}</span>
            <span class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
              <span v-if="montos(f).aTransferir">Transfieres <strong>{{ dinero(montos(f).aTransferir) }}</strong></span>
              <span v-if="montos(f).aPagarAlDomiciliario">Al recibir pagas <strong>{{ dinero(montos(f).aPagarAlDomiciliario) }}</strong></span>
            </span>
          </span>
        </label>
      </fieldset>

      <UiButton bloque :cargando="definiendo" :deshabilitado="!destino || !forma" @click="definirEntrega">Confirmar entrega y pago</UiButton>
    </section>

    <!-- Datos de la cuenta y comprobante (CU-38) -->
    <section v-if="(p.estado === 'esperando_pago' || p.estado === 'pago_en_revision') && v.aTransferir > 0" class="flex min-w-0 flex-col gap-3">
      <div v-if="p.pagoNoAparece" class="rounded-2xl bg-rose-50 p-4 ring-1 ring-rose-200" role="alert">
        <p class="font-bold text-rose-900">El negocio no ve tu transferencia</p>
        <p class="mt-1 text-sm text-rose-900">Revisa que la hayas hecho a la cuenta correcta y por el valor exacto. Puedes volver a subir el comprobante o hablar con el negocio.</p>
        <UiButton variante="secundario" tamano="md" class="mt-3" @click="router.push(`/c/negocios/${v.negocio.id}/chat`)">
          <MessageCircle class="size-4" aria-hidden="true" /> Ir al chat
        </UiButton>
      </div>

      <div v-else-if="p.estado === 'pago_en_revision'" class="flex gap-3 rounded-2xl bg-sky-50 p-4 ring-1 ring-sky-200" role="status">
        <Clock class="mt-0.5 size-5 shrink-0 text-sky-700" aria-hidden="true" />
        <div class="min-w-0">
          <p class="font-bold text-sky-900">Esperando confirmación</p>
          <p class="text-sm text-sky-900">El negocio está revisando tu comprobante. Te avisamos cuando lo confirme.</p>
        </div>
        <img v-if="p.comprobante" :src="p.comprobante" alt="Tu comprobante" class="size-14 shrink-0 rounded-lg object-cover" />
      </div>

      <div class="tarjeta p-4">
        <p class="flex items-center gap-2 font-bold"><Landmark class="size-5 text-stone-500" aria-hidden="true" /> Transfiere {{ dinero(v.aTransferir) }}</p>
        <dl v-if="v.cuentaNegocio" class="mt-3 flex flex-col gap-2 text-sm">
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <dt class="text-stone-500">Banco</dt>
              <dd class="font-semibold break-words">{{ v.cuentaNegocio.banco }}</dd>
            </div>
          </div>
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <dt class="text-stone-500">Número de cuenta</dt>
              <dd class="font-semibold break-all">{{ v.cuentaNegocio.numero }}</dd>
            </div>
            <button
              type="button"
              class="flex size-11 shrink-0 items-center justify-center rounded-full bg-stone-100 active:bg-stone-200"
              aria-label="Copiar número de cuenta"
              @click="copiarTexto(v.cuentaNegocio.numero, 'Número de cuenta')"
            >
              <Copy class="size-5" />
            </button>
          </div>
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <dt class="text-stone-500">Titular</dt>
              <dd class="font-semibold break-words">{{ v.cuentaNegocio.titular }}</dd>
            </div>
          </div>
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <dt class="text-stone-500">Valor</dt>
              <dd class="font-semibold">{{ dinero(v.aTransferir) }}</dd>
            </div>
            <button
              type="button"
              class="flex size-11 shrink-0 items-center justify-center rounded-full bg-stone-100 active:bg-stone-200"
              aria-label="Copiar valor a transferir"
              @click="copiarTexto(String(v.aTransferir), 'Valor')"
            >
              <Copy class="size-5" />
            </button>
          </div>
        </dl>
        <p v-else class="mt-2 text-sm text-stone-500">Pídele los datos de la cuenta al negocio por el chat.</p>
        <p v-if="v.aPagarAlDomiciliario" class="mt-3 text-sm text-stone-600">Y al recibir le pagas {{ dinero(v.aPagarAlDomiciliario) }} al domiciliario.</p>
      </div>

      <template v-if="v.puede.subirComprobante">
        <UiPhotoPicker v-model="comprobante" :etiqueta="p.comprobante ? 'Nuevo comprobante' : 'Comprobante de la transferencia'" ayuda="Foto o captura de pantalla de la transferencia." />
        <UiButton bloque :cargando="subiendo" :deshabilitado="!comprobante" @click="enviarComprobante">
          <ReceiptText class="size-5" aria-hidden="true" /> {{ p.comprobante ? 'Volver a enviar comprobante' : 'Enviar comprobante' }}
        </UiButton>
      </template>
    </section>

    <!-- Resumen del pago ya definido -->
    <section v-if="p.formaPago && !mostrarFormEntrega && p.estado !== 'cancelado'" class="tarjeta flex flex-col gap-2 p-4 text-sm">
      <p v-if="p.destino" class="flex items-start gap-2">
        <MapPin class="mt-0.5 size-4 shrink-0 text-stone-500" aria-hidden="true" /><span class="min-w-0 break-words">{{ p.destino.texto }}</span>
      </p>
      <p class="font-semibold">{{ NOMBRE_FORMA_PAGO_PEDIDO[p.formaPago].titulo }}</p>
      <p v-if="v.aPagarAlDomiciliario" class="text-stone-600">Al recibir le pagas <strong>{{ dinero(v.aPagarAlDomiciliario) }}</strong> al domiciliario.</p>
      <p v-else class="text-stone-600">No le pagas nada al domiciliario.</p>
      <button
        v-if="v.puede.definirEntrega"
        type="button"
        class="-mx-2 min-h-11 self-start rounded-xl px-2 font-semibold text-marca-600 active:bg-marca-50"
        @click="cambiando = true"
      >
        Cambiar dirección o forma de pago
      </button>
    </section>

    <!-- Reseña (CU-55) -->
    <section v-if="v.puede.resenar" class="tarjeta p-4">
      <h2 class="font-bold">¿Cómo te fue con {{ v.negocio.nombre }}?</h2>
      <div class="mt-2 flex gap-1" role="radiogroup" aria-label="Calificación">
        <button
          v-for="i in 5"
          :key="i"
          type="button"
          role="radio"
          :aria-checked="estrellas === i"
          :aria-label="plural(i, 'estrella', 'estrellas')"
          class="flex size-11 items-center justify-center rounded-full active:bg-amber-50"
          @click="estrellas = i"
        >
          <Star class="size-8" :class="i <= estrellas ? 'fill-amber-400 text-amber-400' : 'text-stone-300'" />
        </button>
      </div>
      <label class="mt-3 flex flex-col gap-1.5">
        <span class="text-sm font-medium text-stone-700">Cuéntale a otros (opcional)</span>
        <textarea
          v-model="textoResena"
          rows="3"
          maxlength="300"
          placeholder="¿Qué tal los productos y la atención?"
          class="w-full resize-none rounded-2xl bg-stone-100 px-4 py-3 outline-none focus:bg-white focus:ring-1 focus:ring-marca-400"
        />
      </label>
      <UiButton bloque class="mt-3" :cargando="resenando" :deshabilitado="!estrellas" @click="resenar">Publicar reseña</UiButton>
    </section>
    <p v-else-if="p.resenado" class="text-center text-sm text-stone-500">Ya reseñaste este pedido. ¡Gracias!</p>

    <!-- Acciones -->
    <UiButton variante="secundario" bloque @click="router.push(`/c/negocios/${v.negocio.id}/chat`)">
      <MessageCircle class="size-5" aria-hidden="true" /> Escribir al negocio
    </UiButton>
    <UiButton v-if="v.puede.cancelar" variante="peligro" bloque @click="hojaCancelar = true">Cancelar pedido</UiButton>
    <!-- V8 (CU-58): queja sobre un pedido entregado -->
    <UiButton
      v-if="p.estado === 'entregado'"
      variante="fantasma"
      tamano="md"
      bloque
      @click="router.push({ name: 'queja-nueva', query: { pedido: p.id } })"
    >
      Presentar queja
    </UiButton>
  </main>

  <UiBottomSheet v-model="hojaCancelar" titulo="¿Cancelar el pedido?">
    <p class="text-stone-600">Le avisaremos a {{ v?.negocio.nombre ?? 'el negocio' }}. Si ya transferiste, acuerda la devolución con el negocio por el chat.</p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque variante="peligro" :cargando="cancelando" @click="cancelar">Sí, cancelar</UiButton>
      <UiButton bloque variante="fantasma" @click="hojaCancelar = false">No, seguir con el pedido</UiButton>
    </div>
  </UiBottomSheet>

  <UiBottomSheet v-model="hojaRechazar" titulo="¿Rechazar el nuevo valor?">
    <p class="text-stone-600">Si rechazas, tu pedido se cancela porque la ruta no tiene suficientes pedidos para salir.</p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque variante="peligro" :cargando="respondiendo" @click="responderPropuesta(false)">Rechazar y cancelar</UiButton>
      <UiButton bloque variante="fantasma" @click="hojaRechazar = false">Volver</UiButton>
    </div>
  </UiBottomSheet>
</template>
