<script setup lang="ts">
// Panel de simulación (solo desarrollo): reloj, usuarios, acciones del administrador y bitácora.
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ExternalLink, RotateCcw } from 'lucide-vue-next'
import { api, mensajeDe, type CuentaDemo } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiAvatar from '@/design/UiAvatar.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import ModeracionSim from './ModeracionSim.vue'
import TrabajosSim from './TrabajosSim.vue'
import PlazaSim from './PlazaSim.vue'
import { leer, reiniciar } from '@/mock/db'
import { avanzar, fijarVelocidad, velocidad } from '@/mock/clock'
import { escuchar } from '@/mock/bus'
import { esLider } from '@/mock/lider'
import { admin, ESCENARIOS_NEGOCIO, ESCENARIOS_NUCLEO } from '@/mock/server/admin'
import { NOMBRE_FORMA_PAGO_PEDIDO } from '@/domain/rules/pedidos'
import { BOTS_NORMAL } from '@/mock/db'
import { esReal } from '@/mock/presencia'
import { esFinal } from '@/domain/rules/estados'
import { CONFIG, DOCUMENTOS_PRESTADOR, NOMBRE_DOCUMENTO, TIEMPO } from '@/domain/config'
import { dinero, fechaHora, hora } from '@/domain/formato'
import { nombreDelPago, textoValor } from '@/domain/rules/pago'
import { esCliente, esPrestador, type TipoDocumento } from '@/domain/types'
import { claveDia, periodoGratis } from '@/domain/rules/rodamiento'
import { rechazosDelDia } from '@/domain/rules/retardos'
import { deviceId } from '@/platform/storage'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { useAhora } from '@/composables/useAhora'
import { inicioDe } from '@/router/acceso'

const router = useRouter()
const sesion = useSesion()
const toasts = useToasts()
const ahora = useAhora(500)

// La base se relee cada vez que cambia en cualquier pestaña.
const version = ref(0)
const quitar = escuchar(() => version.value++)
onBeforeUnmount(quitar)
const db = computed(() => (version.value, leer()))

const pendientes = computed(() => (version.value, admin.pendientes()))
const vel = computed(() => (version.value, velocidad()))
const demos = ref<CuentaDemo[]>([])
void api.auth.cuentasDemo().then((d) => (demos.value = d))

const domiciliarios = computed(() => db.value.usuarios.filter(esPrestador).filter((p) => p.rol === 'domiciliario' && p.estadoCuenta !== 'pendiente'))
const suspendibles = computed(() => db.value.usuarios.filter((u) => u.estadoCuenta === 'activa' || u.estadoCuenta === 'suspendida'))

function intentar(fn: () => void, exito?: string) {
  try {
    fn()
    if (exito) toasts.exito(exito)
  } catch (e) {
    toasts.error(mensajeDe(e))
  }
}

async function entrarComo(id: string) {
  await api.auth.entrarComoDemo(id)
  await sesion.refrescar()
  if (sesion.usuario) await router.replace(inicioDe(sesion.usuario))
}

function abrirOtroTelefono() {
  // noopener: la pestaña nueva no copia el sessionStorage, así que es otro "teléfono".
  window.open(window.location.origin + '/', '_blank', 'noopener')
}

function reset() {
  reiniciar()
  void sesion.cerrarSesion()
  toasts.exito('Datos reiniciados')
  void router.replace('/')
}

// Rechazo de registros con motivo
const MOTIVOS = ['La foto está borrosa', 'El documento está vencido', 'Los datos no coinciden con la cédula']
const rechazo = ref<{ id: string; nombre: string; tipo: 'prestador' | 'cliente' } | null>(null)
const docsRechazo = ref<TipoDocumento[]>([])
const motivo = ref(MOTIVOS[0]!)
function abrirRechazo(id: string, nombre: string, tipo: 'prestador' | 'cliente') {
  rechazo.value = { id, nombre, tipo }
  docsRechazo.value = []
  motivo.value = MOTIVOS[0]!
}
function confirmarRechazo() {
  const r = rechazo.value!
  intentar(() => {
    if (r.tipo === 'prestador') admin.rechazarPrestador(r.id, docsRechazo.value, motivo.value)
    else admin.rechazarVerificacion(r.id, motivo.value)
    rechazo.value = null
  }, 'Rechazado')
}

const VELOCIDADES = [1, 10, 60]

// Turnos y rodamiento (CU-50 / CU-51)
const gratis = computed(() => periodoGratis(db.value.config.fechaLanzamiento, ahora.value))
const pagos = computed(() => (version.value, admin.pagosEnRevision()))
const motivosPago = ref<Record<string, string>>({})
function rechazarPago(prestadorId: string) {
  intentar(() => {
    admin.rechazarPagoRodamiento(prestadorId, motivosPago.value[prestadorId] ?? '')
    motivosPago.value[prestadorId] = ''
  }, 'Pago rechazado')
}
/** Prestador con sesión en este teléfono, leído fresco de la base. */
const prestadorAqui = computed(() => {
  const id = sesion.prestador?.id
  const u = id ? db.value.usuarios.find((x) => x.id === id) : undefined
  return u && esPrestador(u) ? u : null
})
// Núcleo del servicio (CU-17..CU-29)
const ESTADO_TEXTO: Record<string, string> = {
  programado: 'Programado',
  buscando: 'Buscando prestador',
  acordando_precio: 'Acordando precio',
  en_camino_recoger: 'En camino a recoger',
  en_camino_entregar: 'En camino a entregar',
  finalizado: 'Finalizado',
  cancelado: 'Cancelado',
  archivado: 'Caso archivado',
}
const nombreDe = (id?: string) => (id ? (db.value.usuarios.find((u) => u.id === id)?.nombre ?? id) : '—')
const quien = (id?: string) => (id ? `${nombreDe(id)}${esReal(id) ? ' (real)' : ' (bot)'}` : '—')
const serviciosActivos = computed(() => db.value.servicios.filter((s) => !esFinal(s.estado)).sort((a, b) => b.creadoEn - a.creadoEn))
const bots = computed(() => db.value.config.bots ?? BOTS_NORMAL)
// V6: alertas de emergencia (CU-64), las más recientes primero.
const alertas = computed(() =>
  db.value.servicios
    .flatMap((s) => (s.emergencias ?? []).map((a) => ({ ...a, servicio: s })))
    .sort((a, b) => b.en - a.en),
)
const SUBTIPO_TEXTO: Record<string, string> = { paquete: 'paquete', compras: 'compras', pago: 'pago / consignación' }
const TIPO_TEXTO: Record<string, string> = { personas: 'Llevar personas', mandado: 'Mandado', acarreo: 'Acarreo', pedido: 'Pedido' }
const totalComprado = (s: { listaCompras?: { comprado?: boolean; noHabia?: boolean; precio?: number }[] }) =>
  (s.listaCompras ?? []).reduce((t, i) => t + (i.comprado && !i.noHabia ? (i.precio ?? 0) : 0), 0)
function escenario(id: (typeof ESCENARIOS_NUCLEO)[number]['id'], nombre: string) {
  intentar(() => admin.escenario(id), `Escenario: ${nombre}`)
}
// V7: negocio simulado (CU-37, CU-39, CU-40, CU-70)
const negocios = computed(() => (version.value, admin.negocios()))
const ESTADO_PEDIDO: Record<string, string> = {
  enviado: 'Enviado: el negocio lo revisa',
  confirmado: 'Confirmado: falta dirección y pago',
  esperando_pago: 'Esperando el comprobante',
  pago_en_revision: 'Comprobante en revisión',
  preparando: 'Preparando',
  con_domiciliario: 'Con domiciliario',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
}
const ESTADO_RUTA: Record<string, string> = {
  abierta: 'Abierta',
  lista: 'Lista: sale con el mínimo',
  sin_minimo: 'Sin mínimo: propuesta por chat',
  en_curso: 'En curso',
  finalizada: 'Finalizada',
  cancelada: 'Cancelada',
}
const negocioNombre = (id?: string) => db.value.negocios.find((n) => n.id === id)?.nombre ?? id ?? '—'
const municipioNombre = (id: string) => db.value.municipios.find((m) => m.id === id)?.nombre ?? id
const pedidosVivosDe = (ids: string[]) => db.value.pedidos.filter((p) => ids.includes(p.id) && p.estado !== 'cancelado').length
const rechazosAqui = computed(() => (prestadorAqui.value ? rechazosDelDia(prestadorAqui.value.rechazos, claveDia(ahora.value)) : 0))
</script>

<template>
  <UiTopBar titulo="Simulador" atras>
    <template #derecha><UiBadge tono="info" class="mr-2">solo desarrollo</UiBadge></template>
  </UiTopBar>
  <main class="flex flex-col gap-4 bg-sky-50/50 px-4 py-4 pb-24">
    <!-- Este teléfono -->
    <section class="tarjeta p-4">
      <h2 class="font-bold">Este teléfono</h2>
      <p class="text-sm text-stone-500">ID {{ deviceId() }} · {{ esLider ? 'corre el servidor simulado' : 'otra pestaña corre el servidor' }}</p>
      <p class="mt-1 text-sm">Sesión: <b>{{ sesion.usuario?.nombre ?? 'sin sesión' }}</b></p>
      <div class="mt-3 flex flex-wrap gap-2">
        <UiButton tamano="sm" variante="secundario" @click="abrirOtroTelefono"><ExternalLink class="size-4" />Abrir otro teléfono</UiButton>
        <UiButton
          v-if="sesion.prestador"
          tamano="sm"
          variante="secundario"
          @click="intentar(() => admin.entrarDesdeOtroCelular(sesion.prestador!.id))"
        >
          Simular entrada desde otro celular
        </UiButton>
      </div>
    </section>

    <!-- Reloj -->
    <section class="tarjeta p-4">
      <h2 class="font-bold">Reloj simulado</h2>
      <p class="text-2xl font-extrabold tabular-nums">{{ fechaHora(ahora) }}</p>
      <div class="mt-3 flex gap-2">
        <button
          v-for="v in VELOCIDADES"
          :key="v"
          class="flex-1 rounded-xl py-2 text-sm font-semibold"
          :class="vel === v ? 'bg-sky-600 text-white' : 'bg-stone-100'"
          @click="fijarVelocidad(v)"
        >
          x{{ v }}
        </button>
      </div>
      <div class="mt-2 grid grid-cols-3 gap-2">
        <UiButton tamano="sm" variante="secundario" @click="avanzar(5 * TIEMPO.MIN)">+5 min</UiButton>
        <UiButton tamano="sm" variante="secundario" @click="avanzar(TIEMPO.HORA)">+1 h</UiButton>
        <UiButton tamano="sm" variante="secundario" @click="avanzar(TIEMPO.DIA)">Día siguiente</UiButton>
      </div>
    </section>

    <!-- Cambiar de usuario -->
    <section class="tarjeta p-4">
      <h2 class="mb-2 font-bold">Entrar como…</h2>
      <button v-for="d in demos" :key="d.usuarioId" class="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-stone-50" @click="entrarComo(d.usuarioId)">
        <UiAvatar :nombre="d.nombre" :tamano="32" />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold">{{ d.etiqueta }}</p>
          <p class="truncate text-xs text-stone-500">{{ d.nombre }}</p>
        </div>
        <UiBadge v-if="sesion.usuario?.id === d.usuarioId" tono="exito">actual</UiBadge>
      </button>
    </section>

    <!-- Administrador: pendientes -->
    <section class="tarjeta p-4">
      <div class="flex items-center justify-between">
        <h2 class="font-bold">Administrador · pendientes</h2>
        <UiBadge :tono="pendientes.prestadores.length + pendientes.verificaciones.length ? 'peligro' : 'neutro'">
          {{ pendientes.prestadores.length + pendientes.verificaciones.length }}
        </UiBadge>
      </div>
      <label class="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" class="size-4 accent-sky-600" :checked="db.config.autoAprobar" @change="admin.configurar({ autoAprobar: ($event.target as HTMLInputElement).checked })" />
        Aprobar solo a los
        <input
          type="number"
          min="0"
          class="w-16 rounded-lg bg-stone-100 px-2 py-1"
          :value="db.config.autoAprobarSeg"
          @change="admin.configurar({ autoAprobarSeg: Number(($event.target as HTMLInputElement).value) })"
        />
        s (reloj simulado)
      </label>
      <p v-if="!pendientes.prestadores.length && !pendientes.verificaciones.length" class="mt-3 text-sm text-stone-500">No hay nada por revisar.</p>
      <div v-for="p in pendientes.prestadores" :key="p.id" class="mt-3 rounded-2xl bg-stone-50 p-3">
        <div class="flex items-center gap-3">
          <UiAvatar :nombre="p.nombre" :foto="p.foto" :tamano="40" />
          <div class="min-w-0 flex-1">
            <p class="font-semibold">{{ p.nombre }}</p>
            <p class="text-xs text-stone-500">{{ p.rol === 'domiciliario' ? 'Domiciliario' : 'Conductor de carga' }} · {{ p.vehiculo.placa }} · CU-10</p>
          </div>
        </div>
        <div class="mt-2 flex gap-1 overflow-x-auto">
          <img v-for="d in p.documentos.filter((x) => x.foto)" :key="d.tipo" :src="d.foto" :alt="NOMBRE_DOCUMENTO[d.tipo]" class="size-12 shrink-0 rounded-lg object-cover" />
        </div>
        <div class="mt-2 flex gap-2">
          <UiButton tamano="sm" class="flex-1" @click="intentar(() => admin.aprobarPrestador(p.id), 'Registro aprobado')">Aprobar</UiButton>
          <UiButton tamano="sm" variante="peligro" class="flex-1" @click="abrirRechazo(p.id, p.nombre, 'prestador')">Rechazar…</UiButton>
        </div>
      </div>
      <div v-for="c in pendientes.verificaciones" :key="c.id" class="mt-3 rounded-2xl bg-stone-50 p-3">
        <p class="font-semibold">{{ c.nombre }}</p>
        <p class="text-xs text-stone-500">Verificación de identidad · CU-02</p>
        <div class="mt-2 flex gap-2">
          <img v-if="c.verificacion.cedulaFoto" :src="c.verificacion.cedulaFoto" alt="Cédula" class="h-16 rounded-lg object-cover" />
          <img v-if="c.verificacion.selfie" :src="c.verificacion.selfie" alt="Selfie" class="h-16 rounded-lg object-cover" />
        </div>
        <div class="mt-2 flex gap-2">
          <UiButton tamano="sm" class="flex-1" @click="intentar(() => admin.aprobarVerificacion(c.id), 'Identidad verificada')">Aprobar</UiButton>
          <UiButton tamano="sm" variante="peligro" class="flex-1" @click="abrirRechazo(c.id, c.nombre, 'cliente')">Rechazar…</UiButton>
        </div>
      </div>
    </section>

    <!-- Domiciliarios responsables -->
    <section class="tarjeta p-4">
      <h2 class="font-bold">Domiciliarios responsables · CU-11</h2>
      <p class="mb-2 text-xs text-stone-500">Solo con {{ CONFIG.responsableCalificacionMinima }} estrellas o más.</p>
      <label v-for="p in domiciliarios" :key="p.id" class="flex items-center gap-3 py-1.5 text-sm">
        <input
          type="checkbox"
          class="size-4 accent-sky-600"
          :checked="p.responsable"
          :disabled="!p.responsable && p.calificacion < CONFIG.responsableCalificacionMinima"
          @change="intentar(() => admin.marcarResponsable(p.id, ($event.target as HTMLInputElement).checked))"
        />
        <span class="flex-1">{{ p.nombre }}</span>
        <span class="tabular-nums text-stone-500">★ {{ p.calificacion.toFixed(1) }}</span>
      </label>
    </section>

    <!-- Suspensiones -->
    <section class="tarjeta p-4">
      <h2 class="mb-2 font-bold">Suspender cuentas · CU-59 / CU-60</h2>
      <div v-for="u in suspendibles" :key="u.id" class="flex items-center gap-2 py-1.5 text-sm">
        <span class="min-w-0 flex-1 truncate">{{ u.nombre }} <span class="text-stone-400">· {{ esCliente(u) ? 'cliente' : 'prestador' }}</span></span>
        <template v-if="u.estadoCuenta === 'suspendida'">
          <span class="text-xs text-stone-500">hasta {{ fechaHora(u.suspendidaHasta!) }}</span>
          <UiButton tamano="sm" variante="secundario" @click="intentar(() => admin.levantarSuspension(u.id))">Levantar</UiButton>
        </template>
        <UiButton v-else tamano="sm" variante="peligro" @click="intentar(() => admin.suspender(u.id))">Suspender 7 días</UiButton>
      </div>
    </section>

    <!-- V8: Moderación -->
    <ModeracionSim />

    <!-- V9: Trabajos -->
    <TrabajosSim />

    <!-- V10: La Plaza -->
    <PlazaSim />

    <!-- Turnos y rodamiento -->
    <section class="tarjeta p-4">
      <h2 class="font-bold">Turnos y rodamiento · CU-50 / CU-51</h2>
      <p class="mb-2 text-xs text-stone-500">El rodamiento del día se genera solo a la medianoche del reloj (usa "Día siguiente"). Último cierre: {{ db.ultimoCierre }}.</p>
      <label class="flex items-center gap-2 text-sm">
        <input type="checkbox" class="size-4 accent-sky-600" :checked="gratis.activo" @change="intentar(() => admin.fijarPeriodoGratis(($event.target as HTMLInputElement).checked))" />
        Periodo gratis
        <span class="text-stone-500">{{ gratis.activo ? `· quedan ${gratis.diasRestantes} días` : '· terminado' }}</span>
      </label>

      <h3 class="mt-3 text-sm font-semibold">Pagos en revisión</h3>
      <p v-if="!pagos.length" class="mt-1 text-sm text-stone-500">No hay comprobantes por revisar.</p>
      <div v-for="pg in pagos" :key="pg.prestadorId" class="mt-2 rounded-2xl bg-stone-50 p-3">
        <div class="flex items-center gap-3">
          <img v-if="pg.comprobante?.startsWith('data:')" :src="pg.comprobante" alt="Comprobante" class="size-14 shrink-0 rounded-lg object-cover" />
          <div class="min-w-0 flex-1">
            <p class="font-semibold">{{ pg.nombre }}</p>
            <p class="text-xs text-stone-500">{{ dinero(pg.total) }} · {{ pg.rodamientos.map((r) => r.dia).join(', ') }} · enviado {{ fechaHora(pg.enviadoEn) }}</p>
          </div>
        </div>
        <input v-model="motivosPago[pg.prestadorId]" placeholder="Motivo si lo rechazas" class="mt-2 w-full rounded-lg bg-white px-3 py-2 text-sm" />
        <div class="mt-2 flex gap-2">
          <UiButton tamano="sm" class="flex-1" @click="intentar(() => admin.confirmarPagoRodamiento(pg.prestadorId), 'Pago confirmado')">Confirmar</UiButton>
          <UiButton tamano="sm" variante="peligro" class="flex-1" :deshabilitado="!motivosPago[pg.prestadorId]?.trim()" @click="rechazarPago(pg.prestadorId)">Rechazar</UiButton>
        </div>
      </div>

      <template v-if="prestadorAqui">
        <h3 class="mt-3 text-sm font-semibold">{{ prestadorAqui.nombre }} (este teléfono)</h3>
        <p v-if="prestadorAqui.rol === 'conductor_carga'" class="text-sm text-stone-500">Conductor de carga: sin retardos ni rechazos contados.</p>
        <template v-else>
          <p class="text-sm">
            Saldo de retardo: <b>{{ prestadorAqui.retardo.minutos }}/{{ CONFIG.retardo.saldoMaximoMin }} min</b> · Rechazos hoy:
            <b>{{ rechazosAqui }}</b> ({{ CONFIG.rechazos.gratisPorDia }} gratis)
          </p>
          <div class="mt-2 flex gap-2">
            <UiButton tamano="sm" variante="secundario" @click="intentar(() => admin.sumarRechazo(prestadorAqui!.id), 'Rechazo sumado')">Sumar rechazo</UiButton>
            <UiButton tamano="sm" variante="secundario" @click="intentar(() => admin.sumarRetardo(prestadorAqui!.id, 30), '+30 min de retardo')">+30 min retardo</UiButton>
          </div>
        </template>
      </template>
    </section>

    <!-- Núcleo del servicio -->
    <section class="tarjeta p-4">
      <h2 class="font-bold">Servicios · CU-17 a CU-29</h2>
      <p class="mb-2 text-xs text-stone-500">Los bots actúan por quien no tiene un teléfono abierto (sin señales hace más de 15 s).</p>
      <div v-if="alertas.length" class="mb-3 rounded-2xl border-2 border-rose-600 bg-rose-50 p-3 text-sm text-rose-900">
        <p class="font-extrabold text-rose-700">🚨 Alertas de emergencia · CU-64</p>
        <div v-for="(a, i) in alertas" :key="i" class="mt-2 border-t border-rose-200 pt-2">
          <p class="font-semibold">{{ hora(a.en) }} · {{ a.servicio.id }}{{ a.servicio.paraNino ? ' · niño' : '' }} · por el {{ a.por === 'cliente' ? 'cliente' : 'domiciliario' }}</p>
          <p class="text-xs">Ubicación {{ a.punto.lat.toFixed(5) }}, {{ a.punto.lng.toFixed(5) }} · {{ a.contactoAvisado ? 'contacto de confianza avisado' : 'sin contacto de confianza' }}</p>
          <p class="text-xs">Cliente: {{ nombreDe(a.servicio.clienteId) }} · Prestador: {{ nombreDe(a.servicio.prestadorId) }}</p>
        </div>
      </div>
      <p v-if="!serviciosActivos.length" class="text-sm text-stone-500">No hay servicios activos.</p>
      <div v-for="s in serviciosActivos" :key="s.id" class="mt-2 rounded-2xl bg-stone-50 p-3 text-sm">
        <div class="flex items-center justify-between gap-2">
          <p class="font-semibold">{{ ESTADO_TEXTO[s.estado] }}</p>
          <div class="flex gap-1">
            <UiBadge v-if="s.paraNino" tono="peligro">niño</UiBadge>
            <UiBadge tono="neutro">{{ TIPO_TEXTO[s.tipo] ?? s.tipo }}{{ s.subtipo ? ` · ${SUBTIPO_TEXTO[s.subtipo] ?? s.subtipo}` : '' }}</UiBadge>
          </div>
        </div>
        <p v-if="s.emergencias?.length" class="font-bold text-rose-700">🚨 {{ s.emergencias.length }} {{ s.emergencias.length === 1 ? 'alerta' : 'alertas' }} de emergencia</p>
        <p class="text-xs text-stone-500">{{ s.id }} · {{ s.tarifa === null ? 'Por acordar' : dinero(s.tarifa) }}{{ s.fueraDelPueblo ? ' · fuera del pueblo' : '' }}</p>
        <p>Cliente: {{ quien(s.clienteId) }}</p>
        <p>Prestador: {{ quien(s.prestadorId) }}</p>
        <p v-if="s.responsableElegidoId">
          Responsable elegido: {{ quien(s.responsableElegidoId) }}
          <span v-if="s.esperandoEleccion" class="font-semibold text-amber-700">· no aceptó, el cliente debe elegir otro</span>
        </p>
        <p v-if="s.listaCompras" class="text-xs text-stone-500">
          Compras: {{ s.listaCompras.filter((i) => i.comprado).length }}/{{ s.listaCompras.length }} renglones · {{ dinero(totalComprado(s)) }}
          <span v-if="totalComprado(s) > CONFIG.adelantoMaximo" class="font-semibold text-amber-700">· pasa el tope{{ s.transferenciaAcordada ? ' (transferencia acordada)' : '' }}</span>
          <span v-if="s.comprobante"> · factura {{ dinero(s.comprobante.total) }}</span>
        </p>
        <p v-if="s.pago" class="text-xs text-stone-500">Pago: {{ nombreDelPago(s.pago) }} en {{ s.pago.donde || 'donde le quede cerca' }} · {{ textoValor(s.pago) }}{{ s.comprobante ? ' · recibo subido, de regreso' : '' }}</p>
        <p v-if="s.carga" class="text-xs text-stone-500">Carga: {{ s.carga.descripcion }} · {{ s.carga.cantidad }} · {{ s.carga.tamano }}</p>
        <p v-if="s.devolucion" class="font-semibold text-amber-700">Devolviendo al niño a quien lo envió</p>
        <p v-if="s.tipo === 'pedido' && s.negocioId" class="text-xs text-stone-500">
          {{ negocioNombre(s.negocioId) }}{{ s.adelanto ? ` · adelanta ${dinero(s.adelanto)}` : '' }}{{ s.programadoPara ? ` · sale ${hora(s.programadoPara)}` : '' }}
        </p>
        <p v-if="s.entregas" class="text-xs text-stone-500">
          Ruta: entrega {{ Math.min((s.entregaActual ?? 0) + 1, s.entregas.length) }} de {{ s.entregas.length }} · códigos {{ s.entregas.map((e) => e.codigo).join(', ') }}
        </p>
        <p v-if="s.fotoEntrega" class="text-xs text-emerald-700">Foto de entrega enviada</p>
        <template v-if="s.estado === 'buscando' && s.busqueda">
          <p v-if="s.busqueda.oferta">
            Oferta a {{ quien(s.busqueda.oferta.prestadorId) }}:
            <b class="tabular-nums">{{ Math.max(0, Math.ceil((s.busqueda.oferta.venceEn - ahora) / 1000)) }} s</b>
          </p>
          <p v-else-if="s.busqueda.preguntaHasta" class="text-amber-700">
            Pregunta de otra ronda: {{ Math.max(0, Math.ceil((s.busqueda.preguntaHasta - ahora) / 1000)) }} s
          </p>
          <p v-else class="text-stone-500">Sin oferta (nadie libre)</p>
          <p class="text-xs text-stone-500">
            Ronda {{ s.busqueda.ronda }} · termina en {{ Math.max(0, Math.ceil((s.busqueda.venceEn - ahora) / 1000)) }} s · descartados {{ s.busqueda.descartados.length }}{{ s.desacuerdos ? ` · desacuerdos ${s.desacuerdos}` : '' }}
          </p>
        </template>
        <p class="text-xs text-stone-500">Códigos: recogida {{ s.codigos.recogida }} · entrega {{ s.codigos.entrega }}</p>
      </div>

      <h3 class="mt-4 text-sm font-semibold">Escenarios</h3>
      <div class="mt-2 grid grid-cols-2 gap-2">
        <UiButton
          v-for="e in ESCENARIOS_NUCLEO"
          :key="e.id"
          tamano="sm"
          :variante="e.id === 'normal' ? 'primario' : 'secundario'"
          :title="e.ayuda"
          @click="escenario(e.id, e.nombre)"
        >
          {{ e.nombre }}
        </UiButton>
      </div>

      <h3 class="mt-4 text-sm font-semibold">Bots</h3>
      <label class="mt-2 flex items-center gap-2 text-sm">
        Aceptan ofertas
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          class="flex-1 accent-sky-600"
          :value="Math.round(bots.probAceptar * 100)"
          @change="admin.configurarBots({ probAceptar: Number(($event.target as HTMLInputElement).value) / 100 })"
        />
        <span class="w-10 text-right tabular-nums">{{ Math.round(bots.probAceptar * 100) }}%</span>
      </label>
      <label class="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" class="size-4 accent-sky-600" :checked="bots.darCodigo" @change="admin.configurarBots({ darCodigo: ($event.target as HTMLInputElement).checked })" />
        Dan el código
      </label>
      <label class="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" class="size-4 accent-sky-600" :checked="bots.clienteAparece" @change="admin.configurarBots({ clienteAparece: ($event.target as HTMLInputElement).checked })" />
        El cliente aparece en el punto
      </label>
      <label class="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" class="size-4 accent-sky-600" :checked="bots.prestadorCancela" @change="admin.configurarBots({ prestadorCancela: ($event.target as HTMLInputElement).checked })" />
        El prestador bot cancela una vez
      </label>
      <label class="mt-2 flex items-center gap-2 text-sm">
        Cliente bot acepta precios hasta $
        <input
          type="number"
          min="0"
          step="500"
          class="w-24 rounded-lg bg-stone-100 px-2 py-1"
          :value="bots.aceptarPrecioHasta"
          @change="admin.configurarBots({ aceptarPrecioHasta: Number(($event.target as HTMLInputElement).value) })"
        />
      </label>
    </section>

    <!-- V7: Negocios -->
    <section class="tarjeta p-4">
      <h2 class="font-bold">Negocios · CU-37 a CU-40, CU-70</h2>
      <p class="mb-2 text-xs text-stone-500">El negocio es simulado: su bot responde en 5–30 s (reloj simulado). Estos botones actúan antes que él.</p>

      <h3 class="text-sm font-semibold">Pedidos abiertos</h3>
      <p v-if="!negocios.pedidos.length" class="mt-1 text-sm text-stone-500">No hay pedidos abiertos.</p>
      <div v-for="p in negocios.pedidos" :key="p.id" class="mt-2 rounded-2xl bg-stone-50 p-3 text-sm">
        <div class="flex items-center justify-between gap-2">
          <p class="font-semibold">{{ negocioNombre(p.negocioId) }}</p>
          <UiBadge :tono="p.pagoNoAparece ? 'peligro' : 'neutro'">{{ p.pagoNoAparece ? 'Pago no aparece' : ESTADO_PEDIDO[p.estado] }}</UiBadge>
        </div>
        <p class="text-xs text-stone-500">{{ p.id }}{{ p.rutaId ? ' · ruta compartida' : '' }}{{ p.saleEn ? ` · sale ${hora(p.saleEn)}` : '' }}</p>
        <p>Cliente: {{ quien(p.clienteId) }}</p>
        <p class="text-xs">
          <span v-for="(i, k) in p.items" :key="i.id" :class="i.faltante ? 'text-rose-600 line-through' : ''">{{ k ? ', ' : '' }}{{ i.cantidad }} × {{ i.nombre }}</span>
          <span v-if="!p.items.length">“{{ p.textoLibre }}”</span>
        </p>
        <p class="text-xs text-stone-500">
          {{ dinero(p.subtotal) }} + domicilio {{ dinero(p.domicilio) }} = <b>{{ dinero(p.total) }}</b>{{ p.formaPago ? ` · ${NOMBRE_FORMA_PAGO_PEDIDO[p.formaPago].titulo}` : '' }}
        </p>
        <p v-if="p.propuestaRuta" class="text-xs text-amber-700">Propuesta de ruta: {{ dinero(p.propuestaRuta.domicilio) }} · {{ p.propuestaRuta.estado }}</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <template v-if="p.estado === 'enviado'">
            <UiButton tamano="sm" @click="intentar(() => admin.confirmarPedido(p.id), 'Pedido confirmado')">Confirmar</UiButton>
            <UiButton tamano="sm" variante="secundario" @click="intentar(() => admin.confirmarPedido(p.id, true), 'Confirmado con un faltante')">Falta un producto</UiButton>
          </template>
          <template v-if="p.estado === 'pago_en_revision' && !p.pagoNoAparece">
            <img v-if="p.comprobante?.startsWith('data:')" :src="p.comprobante" alt="Comprobante" class="h-10 rounded-lg object-cover" />
            <UiButton tamano="sm" @click="intentar(() => admin.confirmarPagoPedido(p.id), 'Pago confirmado')">Confirmar pago</UiButton>
            <UiButton tamano="sm" variante="peligro" @click="intentar(() => admin.pagoNoAparece(p.id), 'Se avisó que el pago no aparece')">Pago no aparece</UiButton>
          </template>
          <template v-if="p.estado === 'preparando' && !p.rutaId && !p.servicioId">
            <UiButton tamano="sm" @click="intentar(() => admin.pedirDomiciliario(p.id, false), 'Domiciliario pedido')">Pedir domiciliario ya</UiButton>
            <UiButton tamano="sm" variante="secundario" @click="intentar(() => admin.pedirDomiciliario(p.id, true), 'Programado en 20 min')">Programar en 20 min</UiButton>
          </template>
        </div>
      </div>

      <h3 class="mt-4 text-sm font-semibold">Rutas compartidas · CU-69 / CU-70</h3>
      <div v-for="r in negocios.rutas" :key="r.id" class="mt-2 rounded-2xl bg-stone-50 p-3 text-sm">
        <div class="flex items-center justify-between gap-2">
          <p class="font-semibold">{{ negocioNombre(r.negocioId) }}</p>
          <UiBadge :tono="r.estado === 'sin_minimo' ? 'peligro' : r.estado === 'abierta' ? 'exito' : 'neutro'">{{ ESTADO_RUTA[r.estado] }}</UiBadge>
        </div>
        <p class="text-xs text-stone-500">
          {{ municipioNombre(r.origenMunicipioId) }} → {{ municipioNombre(r.destinoMunicipioId) }} · sale {{ fechaHora(r.saleEn) }} · cierra {{ hora(r.cierraEn) }}
        </p>
        <p class="text-xs">
          {{ pedidosVivosDe(r.pedidos) }} pedidos (mínimo {{ r.minimo }}, cupos {{ r.cupos }}) · {{ dinero(r.precioPorPedido) }} por pedido
        </p>
        <div class="mt-2 flex gap-2">
          <UiButton v-if="r.estado === 'abierta'" tamano="sm" variante="secundario" @click="intentar(() => admin.cerrarRuta(r.id), 'Ruta cerrada')">Cerrar ahora</UiButton>
          <UiButton v-if="r.estado === 'lista'" tamano="sm" variante="secundario" @click="intentar(() => admin.salirRutaYa(r.id), 'Busca domiciliario en el siguiente segundo')">Salir ya</UiButton>
        </div>
      </div>

      <h3 class="mt-4 text-sm font-semibold">Escenarios del negocio</h3>
      <div class="mt-2 grid grid-cols-2 gap-2">
        <UiButton v-for="e in ESCENARIOS_NEGOCIO" :key="e.id" tamano="sm" variante="secundario" :title="e.ayuda" @click="escenario(e.id, e.nombre)">{{ e.nombre }}</UiButton>
        <UiButton tamano="sm" @click="escenario('normal', 'Normal')">Normal</UiButton>
      </div>
      <p class="mt-2 text-xs text-stone-500">
        Activo: {{ [bots.faltaProducto && 'falta un producto', bots.pagoNoAparece && 'pago no aparece', bots.rutaSinMinimo && 'ruta sin mínimo'].filter(Boolean).join(', ') || 'normal' }}
      </p>
      <label class="mt-2 flex items-center gap-2 text-sm">
        Domiciliario programado
        <input
          type="range"
          min="0"
          max="100"
          step="10"
          class="flex-1 accent-sky-600"
          :value="Math.round((bots.probProgramado ?? 0) * 100)"
          @change="admin.configurarBots({ probProgramado: Number(($event.target as HTMLInputElement).value) / 100 })"
        />
        <span class="w-10 text-right tabular-nums">{{ Math.round((bots.probProgramado ?? 0) * 100) }}%</span>
      </label>
    </section>

    <!-- Bitácora -->
    <section class="tarjeta p-4">
      <h2 class="mb-2 font-bold">Bitácora del servidor</h2>
      <p v-if="!db.bitacora.length" class="text-sm text-stone-500">Sin eventos todavía.</p>
      <ul class="max-h-72 space-y-1.5 overflow-y-auto text-sm">
        <li v-for="b in db.bitacora" :key="b.id" class="flex gap-2">
          <span class="shrink-0 tabular-nums text-stone-400">{{ hora(b.en) }}</span>
          <UiBadge :tono="b.tipo === 'admin' ? 'marca' : b.tipo === 'sms' ? 'exito' : b.tipo === 'bot' ? 'info' : b.tipo === 'negocio' ? 'peligro' : 'neutro'">{{ b.tipo }}</UiBadge>
          <span class="min-w-0">{{ b.texto }}</span>
        </li>
      </ul>
    </section>

    <div class="flex flex-col gap-2">
      <RouterLink to="/design"><UiButton bloque variante="secundario">Catálogo de componentes</UiButton></RouterLink>
      <UiButton bloque variante="peligro" @click="reset"><RotateCcw class="size-5" />Reiniciar todos los datos</UiButton>
    </div>
  </main>

  <UiBottomSheet :model-value="Boolean(rechazo)" :titulo="`Rechazar a ${rechazo?.nombre ?? ''}`" @update:model-value="rechazo = null">
    <div class="flex flex-col gap-4">
      <div v-if="rechazo?.tipo === 'prestador'">
        <p class="mb-1 text-sm font-medium">Documentos rechazados</p>
        <label v-for="d in DOCUMENTOS_PRESTADOR" :key="d" class="flex items-center gap-2 py-1 text-sm">
          <input v-model="docsRechazo" type="checkbox" :value="d" class="size-4 accent-rose-600" />{{ NOMBRE_DOCUMENTO[d] }}
        </label>
      </div>
      <div>
        <p class="mb-1 text-sm font-medium">Motivo</p>
        <select v-model="motivo" class="w-full rounded-2xl bg-stone-100 px-4 py-3">
          <option v-for="m in MOTIVOS" :key="m">{{ m }}</option>
        </select>
      </div>
      <UiButton bloque variante="peligro" :deshabilitado="rechazo?.tipo === 'prestador' && !docsRechazo.length" @click="confirmarRechazo">Rechazar</UiButton>
    </div>
  </UiBottomSheet>
</template>
