<script setup lang="ts">
// CU-17, CU-18, CU-49 y sus variantes de V6: paquete (CU-44), llevarme y niño (CU-32, CU-33, CU-47),
// mandado de compras (CU-43), pago o consignación (CU-45, CU-47) y acarreo (CU-48).
// Pasos: lugares → detalles → (elegir responsable) → revisa y confirma.
// V10, La Plaza (CU-102): con `?plaza=<solicitud>` el origen es "donde el vendedor" y no se cambia (RN-88).
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Baby,
  Banknote,
  ChevronLeft,
  Clock,
  Info,
  Landmark,
  Package,
  PackageOpen,
  Plus,
  Route as IconoRuta,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-vue-next'
import { api, ApiError, mensajeDe, type Cotizacion, type LugarServicio, type SolicitudServicio } from '@/api'
import UiStepper from '@/design/UiStepper.vue'
import UiAddressPicker from '@/design/UiAddressPicker.vue'
import UiInput from '@/design/UiInput.vue'
import UiButton from '@/design/UiButton.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiMap, { type Marcador } from '@/design/UiMap.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import type { FormaPago, Municipio } from '@/domain/types'
import { dinero } from '@/domain/formato'
import { CONFIG } from '@/domain/config'
import ElegirResponsable from './ElegirResponsable.vue'
import AvisoRecogidaPlaza from '@/modules/plaza/AvisoRecogidaPlaza.vue'
import { usePrecargaPlaza } from '@/modules/plaza/usePrecargaPlaza'
import { distanciaTexto, esTipoPedido, nombresResponsables, PEDIDOS, TAMANO_CARGA, type TipoPedido } from './servicio'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const toasts = useToasts()

const tipo = computed<TipoPedido | null>(() => {
  const t = String(route.params.tipo)
  return esTipoPedido(t) ? t : null
})
const info = computed(() => (tipo.value ? PEDIDOS[tipo.value] : null))
/** RN-26: llevarme y pago exigen cliente verificado. */
const faltaVerificar = computed(() => !!info.value?.verificado && sesion.cliente?.nivel !== 'verificado')
const disponible = computed(() => !!tipo.value && !faltaVerificar.value)

const municipio = ref<Municipio | null>(null)
onMounted(async () => {
  try {
    const lista = await api.geo.municipios()
    municipio.value = lista.find((m) => m.id === sesion.cliente?.municipioId) ?? lista[0] ?? null
  } catch (e) {
    toasts.error(mensajeDe(e))
  }
})

// ---------- datos del formulario ----------
const origen = ref<LugarServicio | null>(null)
const destino = ref<LugarServicio | null>(null)
const descripcion = ref('')
const notas = ref('')
const recibe = ref('')
const formaPago = ref<FormaPago>('efectivo')
// llevarme
const paraNino = ref(false)
const responsableId = ref<string | null>(null)
const cantidadResponsables = ref(0)
// compras
interface Renglon {
  id: number
  texto: string
  cantidad: string
}
let siguienteRenglon = 1
const renglones = ref<Renglon[]>([{ id: 0, texto: '', cantidad: '' }])
const lugares = ref<string[]>([])
const lugarNuevo = ref('')
// pago
const pagoQue = ref('')
const pagoDonde = ref('')
const pagoValorTexto = ref('')
// acarreo
const cargaCantidad = ref('')
const cargaTamano = ref<'pequeno' | 'mediano' | 'grande' | null>(null)
const cargaFoto = ref<string | undefined>()

const errores = ref<Record<string, string | null>>({})
const { plazaRecogidaId, recogidaPlaza, errorPlaza } = usePrecargaPlaza(origen, descripcion)

function reiniciar() {
  paso.value = 0
  origen.value = null
  destino.value = null
  descripcion.value = ''
  notas.value = ''
  recibe.value = ''
  formaPago.value = 'efectivo'
  paraNino.value = false
  responsableId.value = null
  renglones.value = [{ id: siguienteRenglon++, texto: '', cantidad: '' }]
  lugares.value = []
  lugarNuevo.value = ''
  pagoQue.value = ''
  pagoDonde.value = ''
  pagoValorTexto.value = ''
  cargaCantidad.value = ''
  cargaTamano.value = null
  cargaFoto.value = undefined
  errores.value = {}
  cotizacion.value = null
}

// ---------- pasos ----------
type Paso = 'lugares' | 'detalles' | 'responsable' | 'revisa'
const paso = ref(0)
/** CU-47: el traslado de un niño y el pago necesitan responsable (RN-12). */
const necesitaResponsable = computed(() => tipo.value === 'pago' || (tipo.value === 'llevarme' && paraNino.value))
const pasos = computed<Paso[]>(() => ['lugares', 'detalles', ...(necesitaResponsable.value ? (['responsable'] as const) : []), 'revisa'])
const pasoActual = computed<Paso>(() => pasos.value[Math.min(paso.value, pasos.value.length - 1)]!)

const TITULO_DETALLES: Record<TipoPedido, string> = {
  paquete: '¿Qué llevamos?',
  llevarme: '¿Quién viaja?',
  compras: '¿Qué compramos?',
  pago: '¿Qué pagamos?',
  acarreo: '¿Qué hay que llevar?',
}
const tituloPaso = computed(() => {
  switch (pasoActual.value) {
    case 'lugares':
      return tipo.value === 'compras' ? '¿Dónde te lo entregamos?' : '¿De dónde a dónde?'
    case 'detalles':
      return tipo.value ? TITULO_DETALLES[tipo.value] : ''
    case 'responsable':
      return 'Elige tu domiciliario'
    default:
      return 'Revisa y confirma'
  }
})

/** Etiquetas de origen (A) y destino (B) según el tipo. */
const etiquetas = computed(() => {
  switch (tipo.value) {
    case 'llevarme':
      return paraNino.value
        ? { origen: '¿Dónde recogemos al niño?', destino: '¿A dónde lo llevamos?', a: 'Recogida', b: 'Llegada' }
        : { origen: '¿Dónde te recogemos?', destino: '¿A dónde vas?', a: 'Recogida', b: 'Llegada' }
    case 'compras':
      return { origen: 'Dónde comprar (opcional)', destino: 'Dónde entregamos', a: 'Compra', b: 'Entrega' }
    case 'pago':
      return { origen: 'Dónde recogemos el dinero', destino: 'Dónde pagar', a: 'Dinero', b: 'Pago' }
    case 'acarreo':
      return { origen: 'Dónde se carga', destino: 'Dónde se descarga', a: 'Carga', b: 'Descarga' }
    default:
      return { origen: 'Dónde se recoge', destino: 'A dónde lo llevamos', a: 'Recogida', b: 'Entrega' }
  }
})

// ---------- compras ----------
const renglonesLlenos = computed(() => renglones.value.filter((r) => r.texto.trim()))
async function agregarRenglon() {
  renglones.value = [...renglones.value, { id: siguienteRenglon++, texto: '', cantidad: '' }]
  await nextTick()
  document.querySelector<HTMLInputElement>('[data-renglon]:last-of-type input')?.focus()
}
function quitarRenglon(id: number) {
  if (renglones.value.length > 1) renglones.value = renglones.value.filter((r) => r.id !== id)
}
function agregarLugar() {
  const t = lugarNuevo.value.trim()
  if (!t) return
  if (!lugares.value.some((l) => l.toLowerCase() === t.toLowerCase())) lugares.value = [...lugares.value, t]
  lugarNuevo.value = ''
}
/** CU-43: si no eligió dónde comprar, el origen es el primer lugar sugerido o el centro del pueblo. */
const origenEfectivo = computed<LugarServicio | null>(() => {
  if (origen.value) return origen.value
  if (tipo.value !== 'compras' || !municipio.value) return null
  return { texto: lugares.value[0] ?? `Centro de ${municipio.value.nombre}`, punto: municipio.value.centro }
})

// ---------- pago ----------
const pagoValor = computed(() => Number(pagoValorTexto.value.replace(/\D/g, '')) || 0)
const miles = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })
watch(pagoValorTexto, (t) => {
  const n = Number(t.replace(/\D/g, '').slice(0, 9))
  const f = n ? miles.format(n) : ''
  if (f !== t) pagoValorTexto.value = f
})

// ---------- solicitud ----------
const solicitud = computed<SolicitudServicio | null>(() => {
  const t = tipo.value
  const i = info.value
  const o = origenEfectivo.value
  if (!t || !i || !o || !destino.value) return null
  const base: SolicitudServicio = {
    tipo: i.tipo,
    subtipo: i.subtipo,
    origen: o,
    destino: destino.value,
    formaPago: formaPago.value,
    notas: notas.value.trim() || undefined,
    plazaRecogidaId: t === 'paquete' ? plazaRecogidaId : undefined,
  }
  const nombreRecibe = recibe.value.trim()
  switch (t) {
    case 'paquete':
      return { ...base, descripcion: descripcion.value.trim() || undefined, recibe: nombreRecibe ? { nombre: nombreRecibe } : undefined }
    case 'llevarme':
      return paraNino.value
        ? {
            ...base,
            paraNino: true,
            descripcion: 'Traslado de un niño',
            recibe: nombreRecibe ? { nombre: nombreRecibe } : undefined,
            responsableId: responsableId.value ?? undefined,
          }
        : base
    case 'compras':
      return {
        ...base,
        descripcion: renglonesLlenos.value.map((r) => r.texto.trim()).join(', ').slice(0, 120),
        listaCompras: renglonesLlenos.value.map((r) => ({ texto: r.texto.trim(), cantidad: r.cantidad.trim() || undefined })),
        lugares: lugares.value.length ? lugares.value : undefined,
      }
    case 'pago':
      return {
        ...base,
        descripcion: pagoQue.value.trim(),
        pago: { que: pagoQue.value.trim(), donde: pagoDonde.value.trim(), valor: pagoValor.value },
        responsableId: responsableId.value ?? undefined,
      }
    case 'acarreo':
      return {
        ...base,
        descripcion: descripcion.value.trim(),
        carga: {
          descripcion: descripcion.value.trim(),
          cantidad: cargaCantidad.value.trim(),
          tamano: cargaTamano.value ?? 'pequeno',
          foto: cargaFoto.value,
        },
      }
  }
  return null
})

// ---------- cotización (CU-18) ----------
const cotizacion = ref<Cotizacion | null>(null)
const cotizando = ref(false)
const errorCotizar = ref<string | null>(null)

async function cotizar() {
  if (!solicitud.value) return
  cotizando.value = true
  errorCotizar.value = null
  cotizacion.value = null
  try {
    cotizacion.value = await api.servicios.cotizar(solicitud.value)
  } catch (e) {
    errorCotizar.value = mensajeDe(e)
  } finally {
    cotizando.value = false
  }
}

// ---------- validación y navegación ----------
function validarDetalles(): boolean {
  const e: Record<string, string | null> = {}
  switch (tipo.value) {
    case 'paquete':
      if (!descripcion.value.trim()) e.descripcion = 'Cuéntanos qué se lleva'
      break
    case 'llevarme':
      if (paraNino.value && !recibe.value.trim()) e.recibe = 'Escribe quién lo recibe'
      break
    case 'compras':
      if (!renglonesLlenos.value.length) e.lista = 'Escribe al menos un producto'
      break
    case 'pago':
      if (!pagoQue.value.trim()) e.pagoQue = 'Cuéntanos qué hay que pagar'
      if (!pagoDonde.value.trim()) e.pagoDonde = 'Dinos dónde se paga'
      if (pagoValor.value <= 0) e.pagoValor = 'Escribe el valor'
      break
    case 'acarreo':
      if (!descripcion.value.trim()) e.descripcion = 'Cuéntanos qué es'
      if (!cargaCantidad.value.trim()) e.cargaCantidad = 'Cuéntanos cuánto es'
      if (!cargaTamano.value) e.cargaTamano = 'Elige el tamaño'
      break
  }
  errores.value = e
  return Object.values(e).every((x) => !x)
}

const mismoPunto = computed(() => {
  const o = origen.value
  const d = destino.value
  return !!o && !!d && o.punto.lat === d.punto.lat && o.punto.lng === d.punto.lng
})

const puedeContinuar = computed(() => {
  if (pasoActual.value === 'lugares') return !!destino.value && (tipo.value === 'compras' || !!origen.value)
  if (pasoActual.value === 'responsable') return !!responsableId.value && cantidadResponsables.value > 0
  return true
})

function siguiente() {
  const actual = pasoActual.value
  if (actual === 'lugares') {
    if (!puedeContinuar.value) return
    if (mismoPunto.value) {
      toasts.error('El punto de inicio y el de llegada no pueden ser el mismo')
      return
    }
  } else if (actual === 'detalles') {
    if (!validarDetalles()) return
  } else if (actual === 'responsable') {
    if (!puedeContinuar.value) return
  } else return
  paso.value++
  if (pasoActual.value === 'revisa') void cotizar()
  window.scrollTo({ top: 0 })
}

function atras() {
  if (paso.value > 0) paso.value--
  else if (window.history.state?.back) router.back()
  else void router.replace('/c/inicio')
}

watch(paraNino, (nino) => {
  if (!nino) responsableId.value = null
})
watch(tipo, reiniciar)

// ---------- resumen ----------
const marcadores = computed<Marcador[]>(() =>
  origenEfectivo.value && destino.value
    ? [
        { id: 'a', punto: origenEfectivo.value.punto, tipo: 'origen', titulo: etiquetas.value.a },
        { id: 'b', punto: destino.value.punto, tipo: 'destino', titulo: etiquetas.value.b },
      ]
    : [],
)
const ruta = computed(() => (origenEfectivo.value && destino.value ? [origenEfectivo.value.punto, destino.value.punto] : []))
const distancia = computed(() => distanciaTexto(cotizacion.value?.distanciaM ?? 0))
const nombreResponsable = computed(() => (responsableId.value ? (nombresResponsables.get(responsableId.value) ?? null) : null))
const quienes = computed(() => (tipo.value === 'acarreo' ? 'conductores de carga' : 'domiciliarios'))
const minutosBusqueda = computed(() => (tipo.value === 'acarreo' ? CONFIG.tiempos.busquedaAcarreoMs : CONFIG.tiempos.busquedaMs) / 60_000)

const FORMAS_PAGO = computed(() => {
  const quien = tipo.value === 'acarreo' ? 'conductor' : 'domiciliario'
  const cuando =
    tipo.value === 'compras' ? 'Le pagas compras + servicio al recibir' : tipo.value === 'llevarme' ? 'Le pagas al llegar' : 'Le pagas al terminar'
  return [
    { id: 'efectivo' as const, titulo: 'Efectivo', texto: cuando, icono: Banknote },
    { id: 'transferencia' as const, titulo: `Transferencia al ${quien}`, texto: 'Le transfieres a su cuenta', icono: Landmark },
  ]
})

const CONFIRMAR: Record<TipoPedido, string> = {
  paquete: 'Confirmar pedido',
  llevarme: 'Pedir traslado',
  compras: 'Pedir mandado',
  pago: 'Pedir pago',
  acarreo: 'Buscar conductor',
}

// ---------- confirmar (CU-17) ----------
const enviando = ref(false)
const hojaEnCurso = ref(false)

async function confirmar() {
  if (!solicitud.value) return
  enviando.value = true
  try {
    const v = await api.servicios.solicitar(solicitud.value)
    if (responsableId.value && nombreResponsable.value) nombresResponsables.set(responsableId.value, nombreResponsable.value)
    await router.replace(`/c/servicio/${v.servicio.id}`)
  } catch (e) {
    if (e instanceof ApiError && e.codigo === 'servicio_en_curso') hojaEnCurso.value = true
    else if (e instanceof ApiError && e.codigo === 'sin_verificar') {
      toasts.error(e.message)
      await router.push('/c/verificar')
    } else toasts.error(mensajeDe(e))
  } finally {
    enviando.value = false
  }
}

async function irAlActivo() {
  hojaEnCurso.value = false
  try {
    const v = await api.servicios.activo()
    await router.replace(v ? `/c/servicio/${v.servicio.id}` : '/c/actividad')
  } catch (e) {
    toasts.error(mensajeDe(e))
  }
}

const verificacionPendiente = computed(() => sesion.cliente?.verificacion.estado === 'pendiente')
const AVISO = 'flex gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-800'
</script>

<template>
  <header class="pt-seguro sticky top-0 z-20 border-b border-stone-100 bg-white/95 backdrop-blur">
    <div class="flex h-14 items-center gap-1 px-2">
      <button class="flex size-11 items-center justify-center rounded-full active:bg-stone-100" aria-label="Volver" @click="atras">
        <ChevronLeft class="size-6" />
      </button>
      <h1 class="flex-1 truncate text-lg font-bold">{{ info?.titulo ?? 'Pedir' }}</h1>
    </div>
    <div v-if="disponible" class="px-4 pb-3"><UiStepper :total="pasos.length" :actual="paso" /></div>
  </header>

  <!-- Tipo que aún no existe (p. ej. pedidos a negocios, V7) -->
  <UiEmptyState v-if="!tipo" :icono="PackageOpen" titulo="Próximamente" texto="Este servicio llega pronto.">
    <UiButton @click="router.replace('/c/inicio')">Volver al inicio</UiButton>
  </UiEmptyState>

  <!-- RN-26: falta verificar la identidad -->
  <UiEmptyState
    v-else-if="faltaVerificar"
    :icono="ShieldAlert"
    :titulo="verificacionPendiente ? 'Estamos revisando tu identidad' : 'Primero verifica tu identidad'"
    :texto="
      verificacionPendiente
        ? 'Te avisamos cuando esté lista. Luego podrás pedir este servicio.'
        : 'Para pedir traslados y pagos necesitas verificar tu identidad con tu cédula y una selfie. Así cuidamos a todos.'
    "
  >
    <div class="flex flex-col gap-2">
      <UiButton v-if="!verificacionPendiente" @click="router.push('/c/verificar')">Verificarme ahora</UiButton>
      <UiButton variante="fantasma" @click="router.replace('/c/inicio')">Volver al inicio</UiButton>
    </div>
  </UiEmptyState>

  <main v-else class="flex flex-col gap-4 px-4 pt-4 pb-32">
    <h2 class="text-xl font-extrabold">{{ tituloPaso }}</h2>

    <!-- ===== Paso: lugares ===== -->
    <template v-if="pasoActual === 'lugares'">
      <template v-if="municipio">
        <template v-if="tipo === 'compras'">
          <UiAddressPicker
            v-model="destino"
            :etiqueta="etiquetas.destino"
            marca="destino"
            :centro="municipio.centro"
            :municipio-id="municipio.id"
            :guardadas="sesion.cliente?.direcciones"
          />
          <UiAddressPicker
            v-model="origen"
            :etiqueta="etiquetas.origen"
            marca="origen"
            placeholder="Tienda, plaza, droguería…"
            :centro="municipio.centro"
            :municipio-id="municipio.id"
          />
          <p class="px-1 text-sm text-stone-500">Si no sabes dónde, el domiciliario compra en el centro.</p>
        </template>
        <template v-else>
          <AvisoRecogidaPlaza v-if="tipo === 'paquete' && plazaRecogidaId" :etiqueta="etiquetas.origen" :recogida="recogidaPlaza" :error="errorPlaza" />
          <UiAddressPicker
            v-else
            v-model="origen"
            :etiqueta="etiquetas.origen"
            marca="origen"
            :centro="municipio.centro"
            :municipio-id="municipio.id"
            :guardadas="sesion.cliente?.direcciones"
          />
          <UiAddressPicker
            v-model="destino"
            :etiqueta="etiquetas.destino"
            marca="destino"
            :centro="municipio.centro"
            :municipio-id="municipio.id"
            :guardadas="sesion.cliente?.direcciones"
          />
        </template>
      </template>
      <template v-else>
        <UiSkeleton alto="5rem" />
        <UiSkeleton alto="5rem" />
      </template>
    </template>

    <!-- ===== Paso: detalles ===== -->
    <template v-else-if="pasoActual === 'detalles'">
      <!-- Paquete (CU-44) -->
      <template v-if="tipo === 'paquete'">
        <UiInput
          v-model="descripcion"
          etiqueta="Qué se lleva"
          placeholder="Ej. Sobre con documentos, caja pequeña"
          :maxlength="120"
          :error="errores.descripcion"
        />
        <UiInput v-model="recibe" etiqueta="Quién lo recibe (opcional)" placeholder="Ej. Doña Marta" :maxlength="60" autocomplete="off" />
        <UiInput
          v-model="notas"
          etiqueta="Notas para el domiciliario (opcional)"
          placeholder="Ej. Preguntar por doña Marta, timbre dañado"
          multilinea
          :maxlength="200"
        />
        <p :class="AVISO">
          <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Te daremos dos códigos: el de recogida para quien entrega el paquete y el de entrega para quien lo recibe.
        </p>
      </template>

      <!-- Llevarme (CU-32) y niño (CU-33) -->
      <template v-else-if="tipo === 'llevarme'">
        <button
          type="button"
          role="switch"
          :aria-checked="paraNino"
          class="tarjeta flex min-h-18 w-full items-center gap-3 p-4 text-left ring-2 transition"
          :class="paraNino ? 'ring-marca-500' : 'ring-transparent'"
          @click="paraNino = !paraNino"
        >
          <Baby class="size-8 shrink-0 text-marca-500" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block font-bold">Es para un niño</span>
            <span class="block text-sm text-stone-500">Lo lleva un domiciliario responsable que tú eliges</span>
          </span>
          <span class="h-7 w-12 shrink-0 rounded-full p-1 transition" :class="paraNino ? 'bg-marca-500' : 'bg-stone-300'" aria-hidden="true">
            <span class="block size-5 rounded-full bg-white transition" :class="paraNino && 'translate-x-5'" />
          </span>
        </button>
        <UiInput
          v-if="paraNino"
          v-model="recibe"
          etiqueta="Quién lo recibe"
          placeholder="Ej. Abuela Rosa"
          :maxlength="60"
          autocomplete="off"
          :error="errores.recibe"
        />
        <UiInput
          v-model="notas"
          etiqueta="Notas para el domiciliario (opcional)"
          :placeholder="paraNino ? 'Ej. Se llama Tomás, tiene 9 años' : 'Ej. Llevo un maletín, espero en la portería'"
          multilinea
          :maxlength="200"
        />
        <p :class="AVISO">
          <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span v-if="paraNino">
            Solo usas el código de recogida: dáselo al domiciliario cuando le entregues al niño. Al llegar, la entrega se confirma con una foto.
          </span>
          <span v-else>Solo usas un código: dáselo al domiciliario al subirte.</span>
        </p>
      </template>

      <!-- Mandado de compras (CU-43) -->
      <template v-else-if="tipo === 'compras'">
        <fieldset class="flex flex-col gap-2">
          <legend class="mb-1.5 text-sm font-medium text-stone-700">Lista de compras</legend>
          <div v-for="(r, i) in renglones" :key="r.id" data-renglon class="flex items-center gap-2">
            <input
              v-model="r.texto"
              type="text"
              :aria-label="`Producto ${i + 1}`"
              placeholder="Ej. Libra de tomate"
              maxlength="80"
              enterkeyhint="next"
              class="min-h-13 min-w-0 flex-1 rounded-2xl bg-stone-100 px-4 text-base outline-none placeholder:text-stone-400 focus:bg-white focus:ring-1 focus:ring-marca-400"
              @keydown.enter.prevent="agregarRenglon"
            />
            <input
              v-model="r.cantidad"
              type="text"
              :aria-label="`Cantidad del producto ${i + 1}`"
              placeholder="Cant."
              maxlength="12"
              class="min-h-13 w-18 shrink-0 rounded-2xl bg-stone-100 px-3 text-center text-base outline-none placeholder:text-stone-400 focus:bg-white focus:ring-1 focus:ring-marca-400"
            />
            <button
              type="button"
              class="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-500 active:bg-stone-100 disabled:opacity-30"
              :aria-label="`Quitar producto ${i + 1}`"
              :disabled="renglones.length === 1"
              @click="quitarRenglon(r.id)"
            >
              <Trash2 class="size-5" />
            </button>
          </div>
          <p v-if="errores.lista" class="text-sm text-peligro" role="alert">{{ errores.lista }}</p>
          <UiButton variante="secundario" tamano="md" class="self-start" @click="agregarRenglon">
            <Plus class="size-5" aria-hidden="true" /> Agregar producto
          </UiButton>
        </fieldset>

        <div class="flex flex-col gap-2">
          <UiInput v-model="lugarNuevo" etiqueta="Dónde comprar (opcional)" placeholder="Ej. Plaza de mercado" :maxlength="60" @keydown.enter.prevent="agregarLugar">
            <template #derecha>
              <button
                type="button"
                class="mr-1 flex min-h-11 shrink-0 items-center rounded-xl px-3 text-sm font-semibold text-marca-700 disabled:opacity-40"
                :disabled="!lugarNuevo.trim() || lugares.length >= 5"
                @click="agregarLugar"
              >
                Agregar
              </button>
            </template>
          </UiInput>
          <div v-if="lugares.length" class="flex flex-wrap gap-2">
            <span v-for="l in lugares" :key="l" class="inline-flex min-h-11 items-center gap-1 rounded-full bg-marca-50 pl-3.5 text-sm font-medium text-marca-800 ring-1 ring-marca-200">
              {{ l }}
              <button
                type="button"
                class="flex size-10 items-center justify-center rounded-full active:bg-marca-100"
                :aria-label="`Quitar ${l}`"
                @click="lugares = lugares.filter((x) => x !== l)"
              >
                <X class="size-4" />
              </button>
            </span>
          </div>
        </div>

        <UiInput v-model="notas" etiqueta="Notas (opcional)" placeholder="Ej. Si no hay tomate chonto, que sea larga vida" multilinea :maxlength="200" />
        <p :class="AVISO">
          <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>El domiciliario adelanta hasta {{ dinero(CONFIG.adelantoMaximo) }}; si pasa, acuerdan una transferencia por el chat. Al recibir pagas las compras + el servicio.</span>
        </p>
      </template>

      <!-- Pago o consignación (CU-45) -->
      <template v-else-if="tipo === 'pago'">
        <UiInput v-model="pagoQue" etiqueta="Qué hay que pagar" placeholder="Ej. Recibo de la luz, consignación" :maxlength="80" :error="errores.pagoQue" />
        <UiInput v-model="pagoDonde" etiqueta="Dónde se paga" placeholder="Ej. Efecty del parque" :maxlength="80" :error="errores.pagoDonde" />
        <UiInput v-model="pagoValorTexto" etiqueta="Valor" prefijo="$" inputmode="numeric" placeholder="0" autocomplete="off" :error="errores.pagoValor" />
        <UiInput v-model="notas" etiqueta="Notas (opcional)" placeholder="Ej. Número de cuenta en el recibo" multilinea :maxlength="200" />
        <p :class="AVISO">
          <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          El domiciliario recoge primero el dinero contigo y te trae el recibo.
        </p>
      </template>

      <!-- Acarreo (CU-48) -->
      <template v-else-if="tipo === 'acarreo'">
        <UiInput v-model="descripcion" etiqueta="Qué es" placeholder="Ej. Nevera y dos colchones" :maxlength="100" :error="errores.descripcion" />
        <UiInput v-model="cargaCantidad" etiqueta="Cuánto" placeholder="Ej. 3 bultos, media mudanza" :maxlength="60" :error="errores.cargaCantidad" />
        <fieldset class="flex flex-col gap-1.5">
          <legend class="mb-1.5 text-sm font-medium text-stone-700">Tamaño</legend>
          <div class="grid grid-cols-3 gap-2">
            <label
              v-for="(t, clave, i) in TAMANO_CARGA"
              :key="clave"
              class="tarjeta flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 p-2 text-center ring-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-marca-400"
              :class="cargaTamano === clave ? 'ring-marca-500' : errores.cargaTamano ? 'ring-rose-300' : 'ring-transparent'"
            >
              <input v-model="cargaTamano" type="radio" name="tamano" :value="clave" class="sr-only" />
              <Package :class="['size-5', 'size-7', 'size-10'][i]" class="text-marca-500" aria-hidden="true" />
              <span class="text-sm font-bold">{{ t.texto }}</span>
            </label>
          </div>
          <p v-if="cargaTamano" class="text-sm text-stone-500">{{ TAMANO_CARGA[cargaTamano].detalle }}</p>
          <p v-else-if="errores.cargaTamano" class="text-sm text-peligro" role="alert">{{ errores.cargaTamano }}</p>
        </fieldset>
        <UiPhotoPicker v-model="cargaFoto" etiqueta="Foto de la carga (opcional)" />
        <UiInput v-model="notas" etiqueta="Notas (opcional)" placeholder="Ej. Es un segundo piso sin ascensor" multilinea :maxlength="200" />
        <ul class="flex flex-col gap-1.5 rounded-2xl bg-sky-50 p-3 text-sm text-sky-800">
          <li class="flex gap-2"><Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />Solo conductores de carga</li>
          <li class="flex gap-2"><Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />El precio se acuerda en el chat (desde {{ dinero(CONFIG.tarifas.acarreoDesde) }})</li>
          <li class="flex gap-2"><Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />Quién carga y descarga lo acuerdan entre ustedes</li>
        </ul>
      </template>
    </template>

    <!-- ===== Paso: elegir responsable (CU-47) ===== -->
    <template v-else-if="pasoActual === 'responsable'">
      <p class="-mt-2 text-sm text-stone-600">
        {{ tipo === 'pago' ? 'Manejará tu dinero' : 'Llevará al niño' }}: solo te mostramos domiciliarios responsables en turno, con
        {{ String(CONFIG.responsableCalificacionMinima).replace('.', ',') }} ★ o más.
      </p>
      <ElegirResponsable v-if="origenEfectivo" v-model="responsableId" :origen="origenEfectivo.punto" @cargado="cantidadResponsables = $event" />
    </template>

    <!-- ===== Paso: revisa (CU-18) y forma de pago (CU-49) ===== -->
    <template v-else>
      <div class="tarjeta overflow-hidden">
        <div class="h-48">
          <UiMap v-if="origenEfectivo" :centro="origenEfectivo.punto" :marcadores="marcadores" :ruta="ruta" encuadrar />
        </div>
        <dl class="flex flex-col gap-2 p-4 text-sm">
          <div class="flex gap-2">
            <dt class="font-bold text-green-700">A</dt>
            <dd class="min-w-0 flex-1 break-words">
              <template v-if="tipo === 'compras' && !origen">Compra en: {{ lugares.length ? lugares.join(', ') : 'lo elige el domiciliario' }}</template>
              <template v-else>{{ origenEfectivo?.texto }}</template>
            </dd>
          </div>
          <div class="flex gap-2"><dt class="font-bold text-red-700">B</dt><dd class="min-w-0 flex-1 break-words">{{ destino?.texto }}</dd></div>

          <div v-if="tipo === 'paquete'" class="flex gap-2 text-stone-600"><dt>📦</dt><dd class="min-w-0 flex-1 break-words">{{ descripcion }}<template v-if="recibe.trim()"> · Recibe {{ recibe.trim() }}</template></dd></div>
          <div v-else-if="tipo === 'llevarme' && paraNino" class="flex gap-2 text-stone-600"><dt>🧒</dt><dd class="min-w-0 flex-1 break-words">Traslado de un niño · Recibe {{ recibe.trim() }}</dd></div>
          <div v-else-if="tipo === 'compras'" class="flex gap-2 text-stone-600">
            <dt>🛒</dt>
            <dd class="min-w-0 flex-1">
              <ul>
                <li v-for="r in renglonesLlenos" :key="r.id" class="break-words">{{ r.cantidad.trim() ? `${r.cantidad.trim()} · ` : '' }}{{ r.texto.trim() }}</li>
              </ul>
            </dd>
          </div>
          <div v-else-if="tipo === 'pago'" class="flex gap-2 text-stone-600">
            <dt>🧾</dt>
            <dd class="min-w-0 flex-1 break-words">{{ pagoQue }} en {{ pagoDonde }} · <b class="text-tinta">{{ dinero(pagoValor) }}</b></dd>
          </div>
          <div v-else-if="tipo === 'acarreo'" class="flex gap-2 text-stone-600">
            <dt>🚚</dt>
            <dd class="min-w-0 flex-1 break-words">{{ descripcion }} · {{ cargaCantidad }} · {{ cargaTamano ? TAMANO_CARGA[cargaTamano].texto : '' }}</dd>
          </div>
          <div v-if="necesitaResponsable && nombreResponsable" class="flex gap-2 text-stone-600">
            <dt>🛡️</dt><dd class="min-w-0 flex-1 break-words">Responsable: <b class="text-tinta">{{ nombreResponsable }}</b></dd>
          </div>
        </dl>
        <img v-if="tipo === 'acarreo' && cargaFoto" :src="cargaFoto" alt="Foto de la carga" class="h-32 w-full object-cover" />
      </div>

      <div v-if="cotizando" class="flex flex-col gap-2">
        <UiSkeleton alto="6rem" />
      </div>
      <div v-else-if="errorCotizar" class="tarjeta flex flex-col gap-3 p-4">
        <p class="text-sm text-peligro" role="alert">{{ errorCotizar }}</p>
        <UiButton variante="secundario" tamano="md" @click="cotizar">Reintentar</UiButton>
      </div>
      <div v-else-if="cotizacion" class="tarjeta flex flex-col gap-3 p-4">
        <div class="flex items-end justify-between gap-3">
          <div>
            <p class="text-sm text-stone-500">{{ tipo === 'compras' ? 'Servicio' : 'Tarifa' }}</p>
            <p class="text-3xl font-extrabold">
              {{ cotizacion.tarifa === null ? 'Por acordar' : dinero(cotizacion.tarifa) }}
              <span v-if="tipo === 'compras' && cotizacion.tarifa !== null" class="text-base font-semibold text-stone-500">+ compras</span>
            </p>
          </div>
          <UiBadge v-if="cotizacion.fueraDelPueblo" tono="alerta">Fuera del pueblo</UiBadge>
        </div>
        <p v-if="cotizacion.tarifa === null" class="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          <template v-if="tipo === 'acarreo'">El precio lo acuerdas con tu conductor por el chat (desde {{ dinero(CONFIG.tarifas.acarreoDesde) }}).</template>
          <template v-else>{{ cotizacion.motivoPorAcordar ?? 'Sin tarifa fija' }}. Acordarás el precio con tu domiciliario por el chat.</template>
        </p>
        <div class="grid grid-cols-3 gap-2 text-center text-sm">
          <div class="rounded-xl bg-stone-100 p-2">
            <IconoRuta class="mx-auto size-4 text-stone-500" aria-hidden="true" />
            <p class="font-bold">{{ distancia }}</p>
          </div>
          <div class="rounded-xl bg-stone-100 p-2">
            <Clock class="mx-auto size-4 text-stone-500" aria-hidden="true" />
            <p class="font-bold">{{ cotizacion.duracionMin }} min</p>
          </div>
          <div class="rounded-xl bg-stone-100 p-2">
            <Users class="mx-auto size-4 text-stone-500" aria-hidden="true" />
            <p class="font-bold">{{ cotizacion.prestadoresDisponibles }} {{ tipo === 'acarreo' ? 'activos' : 'en turno' }}</p>
          </div>
        </div>
        <p v-if="cotizacion.prestadoresDisponibles === 0 && !necesitaResponsable" class="text-sm text-alerta">
          Ahora no hay {{ quienes }} disponibles. Puedes pedir igual y buscamos durante {{ minutosBusqueda }} minutos.
        </p>
      </div>

      <fieldset class="flex flex-col gap-2">
        <legend class="mb-2 text-sm font-medium text-stone-700">¿Cómo le pagas {{ tipo === 'acarreo' ? 'al conductor' : 'al domiciliario' }}?</legend>
        <label
          v-for="op in FORMAS_PAGO"
          :key="op.id"
          class="tarjeta flex min-h-16 cursor-pointer items-center gap-3 p-4 ring-2"
          :class="formaPago === op.id ? 'ring-marca-500' : 'ring-transparent'"
        >
          <input v-model="formaPago" type="radio" name="forma-pago" :value="op.id" class="size-5 accent-marca-500" />
          <component :is="op.icono" class="size-6 shrink-0 text-stone-500" aria-hidden="true" />
          <span class="flex-1">
            <span class="block font-semibold">{{ op.titulo }}</span>
            <span class="block text-sm text-stone-500">{{ op.texto }}</span>
          </span>
        </label>
        <p class="px-1 text-sm text-stone-500">DomiApp no recibe este dinero: le pagas directo a quien te presta el servicio.</p>
      </fieldset>

      <p v-if="notas.trim()" class="px-1 text-sm break-words text-stone-600"><span class="font-medium">Notas:</span> {{ notas }}</p>
    </template>
  </main>

  <div v-if="disponible" class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white px-4 pt-3">
    <UiButton v-if="pasoActual !== 'revisa'" bloque :deshabilitado="!puedeContinuar" @click="siguiente">Continuar</UiButton>
    <UiButton v-else bloque :cargando="enviando" :deshabilitado="!cotizacion || !solicitud" @click="confirmar">{{ tipo ? CONFIRMAR[tipo] : 'Confirmar' }}</UiButton>
  </div>

  <UiBottomSheet v-model="hojaEnCurso" titulo="Ya tienes un servicio en curso">
    <p class="text-stone-600">Termínalo o cancélalo antes de pedir otro.</p>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton bloque @click="irAlActivo">Ver mi servicio</UiButton>
      <UiButton bloque variante="fantasma" @click="hojaEnCurso = false">Cerrar</UiButton>
    </div>
  </UiBottomSheet>
</template>
