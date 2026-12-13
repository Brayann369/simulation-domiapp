<script setup lang="ts">
// V10 · Simulador, sección La Plaza (P13). Hace de panel web de moderación: el simulador actúa como el
// moderador o el administrador sembrados ("Actuar como"), así la bitácora registra quién hizo qué.
// Fase 1: cola de revisión (CU-105). Fase 2: "Un vecino comenta". Fase 3: denuncias (CU-106), cuentas y
// sanciones (CU-111), palabras prohibidas y bitácora, y el escenario "Denuncias". Fase 4: reportes de
// domiciliarios (CU-107), fijar y urgente (CU-108, CU-109), verificación y roles (CU-110) y el escenario
// "Accidente en el parque". Fase 5: el Mercado (vencimientos y solicitudes de recogida) y los escenarios
// "Venta con domicilio" y "Vencimiento".
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { mensajeDe, type DenunciasAgrupadasPlaza } from '@/api'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import { escuchar } from '@/mock/bus'
import { leer } from '@/mock/db'
import UiImagen from '@/design/UiImagen.vue'
import { plazaAdmin, plazaModeracionSim, plazaNoticiasSim } from '@/mock/server/plaza/admin'
import { CONFIG } from '@/domain/config'
import { fechaHora } from '@/domain/formato'
import { ROLES_PLAZA, VERIFICACIONES } from '@/domain/rules/plaza/cuentas'
import type { MotivoDenunciaPlaza, RolPlaza, TipoSancionPlaza, VerificacionPlaza } from '@/domain/types'
import { useToasts } from '@/stores/toasts'
import { plazaMercadoSim } from '@/mock/bots/plaza'
import { diasParaVencer } from '@/domain/rules/plaza/mercado'
import { ahora as ahoraSim } from '@/mock/clock'
import { INSIGNIA, MOTIVO_DENUNCIA, NOMBRE_SECCION, TIPO_SANCION, hastaSancion } from '@/modules/plaza/textos'

const toasts = useToasts()
const version = ref(0)
const quitar = escuchar(() => version.value++)
onBeforeUnmount(quitar)

const moderadores = computed(() => (version.value, plazaAdmin.moderadores()))
const actor = ref(moderadores.value[0]?.id ?? '')
const esAdmin = computed(() => moderadores.value.find((m) => m.id === actor.value)?.rol === 'admin')
const pendientes = computed(() => (version.value, plazaAdmin.pendientes()))
const publicadas = computed(() => (version.value, leer().plazaPublicaciones.filter((p) => p.estado === 'publicada').length))
const motivo = ref<Record<string, string>>({})

function intentar(accion: () => void, exito: string) {
  try {
    accion()
    toasts.mostrar(exito)
  } catch (e) {
    toasts.mostrar(mensajeDe(e), 'error')
  }
}

// --- Fase 1 ---
function aprobar(id: string) {
  intentar(() => plazaAdmin.aprobar(id, actor.value), 'Publicación aprobada')
}
function rechazar(id: string) {
  intentar(() => {
    plazaAdmin.rechazar(id, (motivo.value[id] ?? '').trim(), actor.value)
    delete motivo.value[id]
  }, 'Publicación rechazada')
}

// --- Fase 2 ---
const publicadasLista = computed(() => (version.value, plazaAdmin.publicadas()))
const paraComentar = ref('')
function vecinoComenta() {
  const id = paraComentar.value || publicadasLista.value[0]?.id
  if (!id) return
  try {
    toasts.mostrar(`${plazaAdmin.vecinoComenta(id)} comentó`)
  } catch (e) {
    toasts.mostrar(mensajeDe(e), 'error')
  }
}

// --- Fase 3: denuncias (CU-106) ---
const denuncias = computed(() => (version.value, plazaModeracionSim.denuncias()))
const claveDe = (g: DenunciasAgrupadasPlaza) => `${g.tipoObjetivo}:${g.objetivoId}`
const motivoDenuncia = ref<Record<string, string>>({})
const textoDe = (g: DenunciasAgrupadasPlaza) => (g.comentario ? g.comentario.texto : (g.publicacion.titulo ?? g.publicacion.texto))
const autorDe = (g: DenunciasAgrupadasPlaza) => (g.comentario ? g.comentario.autor : g.publicacion.autor)
const motivosDe = (g: DenunciasAgrupadasPlaza) =>
  (Object.entries(g.motivos) as [MotivoDenunciaPlaza, number][]).map(([m, n]) => `${MOTIVO_DENUNCIA[m]} (${n})`).join(' · ')

function restablecer(g: DenunciasAgrupadasPlaza) {
  intentar(() => plazaModeracionSim.restablecer(g.tipoObjetivo, g.objetivoId, actor.value), g.oculto ? 'Restablecida' : 'Denuncias descartadas')
}
function ocultar(g: DenunciasAgrupadasPlaza) {
  intentar(() => plazaModeracionSim.ocultar(g.tipoObjetivo, g.objetivoId, (motivoDenuncia.value[claveDe(g)] ?? '').trim(), actor.value), 'Oculta')
}
function retirar(g: DenunciasAgrupadasPlaza, sancion?: TipoSancionPlaza) {
  const m = (motivoDenuncia.value[claveDe(g)] ?? '').trim()
  intentar(
    () => {
      plazaModeracionSim.retirar(g.tipoObjetivo, g.objetivoId, m, actor.value)
      if (sancion && g.autorUsuarioId) plazaModeracionSim.sancionar(g.autorUsuarioId, sancion, m, actor.value, g.publicacion.id)
      delete motivoDenuncia.value[claveDe(g)]
    },
    sancion ? `Retirada y autor sancionado (${TIPO_SANCION[sancion]})` : 'Retirada',
  )
}

const paraDenunciar = ref('')
function vecinosDenuncian() {
  const id = paraDenunciar.value || publicadasLista.value[0]?.id
  if (!id) return
  intentar(() => {
    const n = plazaModeracionSim.vecinosDenuncian(id)
    if (!n) throw new Error('Ya la denunciaron todos los vecinos bot')
  }, 'Los vecinos la denunciaron')
}

// --- Fase 3: cuentas y sanciones (CU-111, RN-85) ---
const buscar = ref('')
const cuentas = computed(() => (version.value, plazaModeracionSim.cuentas(buscar.value)))
const motivoSancion = ref<Record<string, string>>({})
function sancionar(usuarioId: string, tipo: TipoSancionPlaza) {
  intentar(() => {
    plazaModeracionSim.sancionar(usuarioId, tipo, (motivoSancion.value[usuarioId] ?? '').trim(), actor.value)
    delete motivoSancion.value[usuarioId]
  }, `Sanción de ${TIPO_SANCION[tipo]}`)
}
function levantar(sancionId: string) {
  intentar(() => plazaModeracionSim.levantar(sancionId, actor.value), 'Sanción levantada')
}

// --- Fase 3: palabras prohibidas y bitácora ---
const palabras = ref('')
const palabrasGuardadas = computed(() => (version.value, plazaModeracionSim.palabras()))
watch(palabrasGuardadas, (l) => (palabras.value = l.join('\n')), { immediate: true })
function guardarPalabras() {
  intentar(() => plazaModeracionSim.guardarPalabras(palabras.value.split('\n'), actor.value), 'Lista guardada')
}
const bitacora = computed(() => (version.value, plazaModeracionSim.bitacora()))
const ACCION: Record<string, string> = {
  aprobar: 'aprobó',
  rechazar: 'rechazó',
  ocultar: 'ocultó',
  restablecer: 'restableció',
  retirar: 'retiró',
  sancionar: 'sancionó',
  levantar_sancion: 'levantó la sanción de',
  palabras: 'cambió la lista de palabras',
  verificar: 'verificó',
  cambiar_rol: 'cambió el rol de',
  fijar: 'fijó',
  desfijar: 'quitó la fijada de',
  urgente: 'marcó urgente',
  convertir_reporte: 'publicó como noticia el',
  descartar_reporte: 'descartó el',
}

// --- Fase 4: reportes de domiciliarios (CU-107) ---
const P = CONFIG.plaza
const categoriasNoticia = P.categorias.noticia
const reportes = computed(() => (version.value, plazaNoticiasSim.reportes()))
const categoriaRep = ref<Record<string, string>>({})
const textoRep = ref<Record<string, string>>({})
const urgenteRep = ref<Record<string, boolean>>({})
const motivoRep = ref<Record<string, string>>({})
watch(
  reportes,
  (lista) => {
    for (const r of lista) {
      categoriaRep.value[r.id] ??= 'emergencias'
      textoRep.value[r.id] ??= r.texto
    }
  },
  { immediate: true },
)
function convertir(id: string) {
  intentar(
    () => plazaNoticiasSim.convertir(id, { categoria: categoriaRep.value[id] ?? 'emergencias', texto: textoRep.value[id] ?? '', urgente: esAdmin.value && urgenteRep.value[id] ? true : undefined }, actor.value),
    urgenteRep.value[id] && esAdmin.value ? 'Publicada como noticia urgente' : 'Publicada como noticia',
  )
}
function descartarReporte(id: string) {
  intentar(() => plazaNoticiasSim.descartar(id, (motivoRep.value[id] ?? '').trim(), actor.value), 'Reporte descartado')
}
function accidente() {
  intentar(() => plazaNoticiasSim.accidenteEnElParque(), 'Llegó un reporte nuevo: conviértelo en noticia urgente actuando como administrador')
}

// --- Fase 4: fijar y urgente (CU-108, CU-109) ---
const municipioFijar = ref(CONFIG.municipios.inicial)
const municipios = computed(() => (version.value, leer().municipios))
const paraFijar = computed(() => (version.value, plazaNoticiasSim.publicadas(municipioFijar.value)))
const alertasHoy = computed(() => (version.value, plazaNoticiasSim.alertasHoy(municipioFijar.value)))
function fijar(id: string) {
  intentar(() => plazaNoticiasSim.fijar(id, P.horasFijadaPorDefecto, actor.value), `Fijada ${P.horasFijadaPorDefecto} horas`)
}
function desfijar(id: string) {
  intentar(() => plazaNoticiasSim.desfijar(id, actor.value), 'Ya no está fijada')
}
function marcarUrgente(id: string) {
  try {
    const salio = plazaNoticiasSim.urgente(id, actor.value)
    toasts.mostrar(salio ? 'Urgente: la alerta salió a todo el municipio' : 'Urgente y fijada, sin alerta: ya no había cupo hoy')
  } catch (e) {
    toasts.mostrar(mensajeDe(e), 'error')
  }
}

// --- Fase 4: verificación y roles (CU-110) ---
const verificacionDe = ref<Record<string, VerificacionPlaza>>({})
const nombreVerificadoDe = ref<Record<string, string>>({})
const rolDe = ref<Record<string, RolPlaza>>({})
const NOMBRE_ROL: Record<RolPlaza, string> = { usuario: 'Usuario', moderador: 'Moderador', admin: 'Administrador' }
watch(
  cuentas,
  (lista) => {
    for (const c of lista) {
      verificacionDe.value[c.id] ??= c.verificacion
      nombreVerificadoDe.value[c.id] ??= c.nombreVerificado ?? ''
      rolDe.value[c.id] ??= c.rolPlaza
    }
  },
  { immediate: true },
)
function verificar(id: string) {
  const tipo = verificacionDe.value[id] ?? 'ninguna'
  intentar(() => plazaNoticiasSim.verificar(id, tipo, nombreVerificadoDe.value[id] ?? '', actor.value), tipo === 'ninguna' ? 'Insignia quitada' : `Ahora es ${INSIGNIA[tipo]?.toLowerCase()}`)
}
function cambiarRol(id: string) {
  const rol = rolDe.value[id] ?? 'usuario'
  intentar(() => plazaNoticiasSim.cambiarRol(id, rol, actor.value), `Rol: ${NOMBRE_ROL[rol].toLowerCase()}`)
}

// --- Fase 5 ---
const mercado = computed(() => (version.value, plazaMercadoSim.mercado()))
const recogidas = computed(() => (version.value, plazaMercadoSim.recogidas()))
const paraVender = ref('pl-m-bici')
const ESTADO_RECOGIDA: Record<string, string> = { esperando_vendedor: 'espera al vendedor', confirmada: 'confirmada', rechazada: 'rechazada' }
function diasQueFaltan(venceEn?: number) {
  if (!venceEn) return ''
  const d = diasParaVencer(venceEn, (version.value, ahoraSim()))
  return d > 0 ? `vence en ${d} ${d === 1 ? 'día' : 'días'}` : 'vencida'
}
function ventaConDomicilio() {
  try {
    toasts.mostrar(plazaMercadoSim.ventaConDomicilio(paraVender.value))
  } catch (e) {
    toasts.mostrar(e instanceof Error ? e.message : mensajeDe(e), 'error')
  }
}
function adelantar(dias: number) {
  intentar(() => plazaMercadoSim.adelantarDias(dias), `Reloj adelantado ${dias} días`)
}
</script>

<template>
  <section class="tarjeta p-4">
    <h2 class="font-bold">La Plaza · CU-89 en adelante</h2>
    <p class="mt-1 text-xs text-stone-500">{{ publicadas }} publicadas · {{ pendientes.length }} en revisión · {{ denuncias.length }} con denuncias</p>

    <label class="mt-3 block text-sm font-semibold" for="plaza-actor">Actuar como</label>
    <select id="plaza-actor" v-model="actor" class="mt-1 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
      <option v-for="m in moderadores" :key="m.id" :value="m.id">{{ m.nombre }} ({{ m.rol === 'admin' ? 'administrador' : 'moderador' }})</option>
    </select>

    <h3 class="mt-4 text-sm font-semibold">En revisión · CU-105</h3>
    <p v-if="!pendientes.length" class="mt-1 text-sm text-stone-500">No hay publicaciones esperando revisión.</p>
    <article v-for="p in pendientes" :key="p.id" class="mt-2 rounded-lg border border-stone-200 p-3" :aria-label="`Pendiente de ${p.autor.nombre}`">
      <div class="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <UiBadge>{{ NOMBRE_SECCION[p.seccion] }}</UiBadge>
        <span>{{ p.categoria.nombre }} · {{ p.municipio.nombre }}</span>
        <span>· {{ p.autor.nombre }} · {{ fechaHora(p.creadaEn) }}</span>
      </div>
      <p v-if="p.titulo" class="mt-1 font-semibold">{{ p.titulo }}</p>
      <p class="mt-1 line-clamp-3 text-sm">{{ p.texto }}</p>
      <p v-if="p.medios.length" class="mt-1 text-xs text-stone-500">{{ p.medios.length }} foto(s)</p>
      <input
        v-model="motivo[p.id]"
        :aria-label="`Motivo del rechazo de ${p.autor.nombre}`"
        placeholder="Motivo si la rechazas"
        class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base"
      />
      <div class="mt-2 flex gap-2">
        <UiButton tamano="sm" @click="aprobar(p.id)">Aprobar</UiButton>
        <UiButton tamano="sm" variante="peligro" :disabled="!motivo[p.id]?.trim()" @click="rechazar(p.id)">Rechazar</UiButton>
      </div>
    </article>

    <h3 class="mt-5 text-sm font-semibold">Reportes de domiciliarios · CU-107</h3>
    <p class="mt-1 text-xs text-stone-500">
      Al publicarlo sale con el crédito al domiciliario y él recibe {{ P.premioReportePesos.toLocaleString('es-CO') }} pesos de descuento en el rodamiento de hoy (RN-86). Urgente solo como administrador.
    </p>
    <p v-if="!reportes.length" class="mt-1 text-sm text-stone-500">No hay reportes nuevos.</p>
    <article v-for="r in reportes" :key="r.id" class="mt-2 rounded-lg border border-stone-200 p-3" :aria-label="`Reporte de ${r.domiciliario?.nombre}`">
      <div class="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <UiBadge tono="info">Reporte</UiBadge>
        <span>{{ r.domiciliario?.nombre }} · {{ r.municipio.nombre }} · {{ fechaHora(r.creadoEn) }}</span>
      </div>
      <div class="mt-2 flex gap-2">
        <div v-for="f in r.fotos" :key="f.id" class="size-16 shrink-0 overflow-hidden rounded-lg"><UiImagen :src="f.refMiniatura" /></div>
      </div>
      <p class="mt-1 text-sm">{{ r.texto }}</p>
      <p class="mt-0.5 text-xs text-stone-500">
        Ubicación {{ r.punto.lat.toFixed(4) }}, {{ r.punto.lng.toFixed(4) }} · {{ r.mostrarNombre ? 'quiere que salga su nombre' : 'sin su nombre' }}
      </p>
      <select v-model="categoriaRep[r.id]" :aria-label="`Categoría de la noticia de ${r.domiciliario?.nombre}`" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
        <option v-for="c in categoriasNoticia" :key="c.id" :value="c.id">{{ c.nombre }}</option>
      </select>
      <textarea v-model="textoRep[r.id]" :aria-label="`Texto de la noticia de ${r.domiciliario?.nombre}`" rows="3" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base" />
      <label v-if="esAdmin" class="mt-1 flex items-center gap-2 text-sm font-medium text-rose-800">
        <input v-model="urgenteRep[r.id]" type="checkbox" class="size-4" />Urgente: alerta a todo el municipio
      </label>
      <input v-model="motivoRep[r.id]" :aria-label="`Motivo para descartar el reporte de ${r.domiciliario?.nombre}`" placeholder="Motivo si lo descartas (opcional)" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base" />
      <div class="mt-2 flex flex-wrap gap-2">
        <UiButton tamano="sm" @click="convertir(r.id)">Publicar como noticia</UiButton>
        <UiButton tamano="sm" variante="secundario" @click="descartarReporte(r.id)">Descartar</UiButton>
      </div>
    </article>

    <h3 class="mt-5 text-sm font-semibold">Escenario: accidente en el parque</h3>
    <p class="mt-1 text-xs text-stone-500">Un domiciliario bot manda un reporte con foto. Conviértelo arriba en noticia urgente actuando como administrador: la alerta llega a todas las pestañas del municipio.</p>
    <UiButton class="mt-2" tamano="sm" variante="secundario" @click="accidente">El domiciliario reporta</UiButton>

    <h3 class="mt-5 text-sm font-semibold">Fijar y urgente · CU-108, CU-109</h3>
    <p class="mt-1 text-xs text-stone-500">
      Solo el administrador. Máximo {{ P.maxFijadasPorPestana }} fijadas por pestaña (RN-76) y {{ P.maxAlertasDiaMunicipio }} alertas al día por municipio (RN-75); una urgente queda fijada {{ P.horasFijadaUrgente }} horas.
    </p>
    <select v-model="municipioFijar" aria-label="Municipio para fijar" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
      <option v-for="m in municipios" :key="m.id" :value="m.id">{{ m.nombre }}</option>
    </select>
    <p class="mt-1 text-xs text-stone-600">Alertas hoy: {{ alertasHoy }} de {{ P.maxAlertasDiaMunicipio }}</p>
    <article v-for="p in paraFijar" :key="p.id" class="mt-2 rounded-lg border border-stone-200 p-3" :aria-label="`Publicación de ${p.autor} para fijar`">
      <div class="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <UiBadge>{{ NOMBRE_SECCION[p.seccion] }}</UiBadge>
        <UiBadge v-if="p.urgente" tono="peligro">Urgente{{ p.alertaEnviada ? '' : ' sin alerta' }}</UiBadge>
        <UiBadge v-if="p.fijadaHasta" tono="marca">Fijada hasta {{ fechaHora(p.fijadaHasta) }}</UiBadge>
        <span>{{ p.autor }}</span>
      </div>
      <p class="mt-1 line-clamp-2 text-sm">{{ p.texto }}</p>
      <div v-if="esAdmin" class="mt-2 flex flex-wrap gap-2">
        <UiButton v-if="p.fijadaHasta" tamano="sm" variante="secundario" @click="desfijar(p.id)">Quitar fijada</UiButton>
        <UiButton v-else tamano="sm" variante="secundario" @click="fijar(p.id)">Fijar {{ P.horasFijadaPorDefecto }} h</UiButton>
        <UiButton v-if="p.seccion === 'noticia' && !p.urgente" tamano="sm" variante="peligro" @click="marcarUrgente(p.id)">Marcar urgente</UiButton>
      </div>
    </article>

    <h3 class="mt-5 text-sm font-semibold">Denuncias · CU-106</h3>
    <p class="mt-1 text-xs text-stone-500">Con 3 denuncias de personas distintas se oculta sola (RN-77). Restablecer descarta las denuncias; retirar las acepta y devuelve al autor a Nuevo (RN-70).</p>
    <p v-if="!denuncias.length" class="mt-1 text-sm text-stone-500">No hay denuncias abiertas.</p>
    <article
      v-for="g in denuncias"
      :key="claveDe(g)"
      class="mt-2 rounded-lg border p-3"
      :class="g.oculto ? 'border-amber-300 bg-amber-50/50' : 'border-stone-200'"
      :aria-label="`Denuncias de ${g.tipoObjetivo === 'comentario' ? 'un comentario' : 'una publicación'} de ${autorDe(g).nombre}`"
    >
      <div class="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <UiBadge :tono="g.oculto ? 'alerta' : 'neutro'">{{ g.tipoObjetivo === 'comentario' ? 'Comentario' : NOMBRE_SECCION[g.publicacion.seccion] }}{{ g.oculto ? ' · oculto' : '' }}</UiBadge>
        <span>{{ autorDe(g).nombre }} · {{ g.total }} denuncia(s)</span>
      </div>
      <p class="mt-1 line-clamp-3 text-sm">{{ textoDe(g) }}</p>
      <p class="mt-1 text-xs text-stone-600">{{ motivosDe(g) }}</p>
      <p v-for="(d, i) in g.detalles" :key="i" class="mt-0.5 text-xs text-stone-500 italic">"{{ d }}"</p>
      <input
        v-model="motivoDenuncia[claveDe(g)]"
        :aria-label="`Motivo para ${autorDe(g).nombre}`"
        placeholder="Motivo para ocultar o retirar"
        class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base"
      />
      <div class="mt-2 flex flex-wrap gap-2">
        <UiButton tamano="sm" variante="secundario" @click="restablecer(g)">{{ g.oculto ? 'Restablecer' : 'Descartar' }}</UiButton>
        <UiButton v-if="!g.oculto" tamano="sm" variante="secundario" :disabled="!motivoDenuncia[claveDe(g)]?.trim()" @click="ocultar(g)">Ocultar</UiButton>
        <UiButton tamano="sm" variante="peligro" :disabled="!motivoDenuncia[claveDe(g)]?.trim()" @click="retirar(g)">Retirar</UiButton>
        <UiButton v-if="g.autorUsuarioId" tamano="sm" variante="peligro" :disabled="!motivoDenuncia[claveDe(g)]?.trim()" @click="retirar(g, 'siete_dias')">
          Retirar y sancionar 7 días
        </UiButton>
      </div>
    </article>

    <h3 class="mt-5 text-sm font-semibold">Escenario: denuncias</h3>
    <p class="mt-1 text-xs text-stone-500">Los vecinos bot denuncian la publicación elegida hasta que se oculta sola.</p>
    <select v-model="paraDenunciar" aria-label="Publicación para denunciar" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
      <option value="">La más reciente</option>
      <option v-for="p in publicadasLista" :key="p.id" :value="p.id">{{ p.texto.slice(0, 60) }}</option>
    </select>
    <UiButton class="mt-2" tamano="sm" variante="secundario" @click="vecinosDenuncian">Los vecinos la denuncian</UiButton>

    <h3 class="mt-5 text-sm font-semibold">Cuentas: sanciones, insignias y roles · CU-110, CU-111</h3>
    <p class="mt-1 text-xs text-stone-500">
      El moderador sanciona 1 o 7 días; la permanente es del administrador (RN-85). La cuenta de DomiApp sigue activa. Las insignias y los roles los cambia el administrador.
    </p>
    <input v-model="buscar" aria-label="Buscar cuenta" placeholder="Nombre o celular (vacío: cuentas de prueba)" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base" />
    <article v-for="c in cuentas" :key="c.id" class="mt-2 rounded-lg border border-stone-200 p-3" :aria-label="`Cuenta de ${c.nombre}`">
      <p class="text-sm font-semibold">{{ c.nombre }}</p>
      <p class="text-xs text-stone-500">
        {{ c.rolCuenta }} · {{ c.nivel }} · {{ c.aprobadas }} aprobadas<template v-if="c.verificacion !== 'ninguna'"> · {{ c.verificacion }}</template>
        <template v-if="c.rolPlaza !== 'usuario'"> · {{ c.rolPlaza }}</template> · {{ c.aceptoReglas ? 'aceptó las reglas' : 'sin aceptar reglas' }}
      </p>
      <p v-if="c.sancion" class="mt-1 flex flex-wrap items-center gap-2 text-xs text-rose-800">
        Sancionada {{ hastaSancion(c.sancion) }} ({{ c.sancion.motivo }})
        <UiButton tamano="sm" variante="secundario" @click="levantar(c.sancion.id)">Levantar</UiButton>
      </p>
      <template v-else-if="c.rolPlaza !== 'admin'">
        <input v-model="motivoSancion[c.id]" :aria-label="`Motivo de la sanción de ${c.nombre}`" placeholder="Motivo de la sanción" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base" />
        <div class="mt-2 flex flex-wrap gap-2">
          <UiButton tamano="sm" variante="peligro" :disabled="!motivoSancion[c.id]?.trim()" @click="sancionar(c.id, 'un_dia')">1 día</UiButton>
          <UiButton tamano="sm" variante="peligro" :disabled="!motivoSancion[c.id]?.trim()" @click="sancionar(c.id, 'siete_dias')">7 días</UiButton>
          <UiButton v-if="esAdmin" tamano="sm" variante="peligro" :disabled="!motivoSancion[c.id]?.trim()" @click="sancionar(c.id, 'permanente')">Permanente</UiButton>
        </div>
      </template>
      <div v-if="esAdmin" class="mt-3 flex flex-col gap-2 border-t border-stone-100 pt-2">
        <div class="flex flex-wrap items-center gap-2">
          <select v-model="verificacionDe[c.id]" :aria-label="`Insignia de ${c.nombre}`" class="rounded-lg bg-stone-100 px-3 py-2 text-base">
            <option v-for="v in VERIFICACIONES.filter((x) => x !== 'negocio')" :key="v" :value="v">{{ INSIGNIA[v] ?? 'Sin insignia' }}</option>
          </select>
          <input
            v-if="verificacionDe[c.id] === 'entidad'"
            v-model="nombreVerificadoDe[c.id]"
            :aria-label="`Nombre de la entidad de ${c.nombre}`"
            placeholder="Nombre de la entidad"
            class="min-w-0 flex-1 rounded-lg bg-stone-100 px-3 py-2 text-base"
          />
          <UiButton tamano="sm" variante="secundario" @click="verificar(c.id)">Guardar insignia</UiButton>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <select v-model="rolDe[c.id]" :aria-label="`Rol en La Plaza de ${c.nombre}`" class="rounded-lg bg-stone-100 px-3 py-2 text-base">
            <option v-for="r in ROLES_PLAZA" :key="r" :value="r">{{ NOMBRE_ROL[r] }}</option>
          </select>
          <UiButton tamano="sm" variante="secundario" @click="cambiarRol(c.id)">Cambiar rol</UiButton>
        </div>
      </div>
    </article>

    <h3 class="mt-5 text-sm font-semibold">Palabras prohibidas</h3>
    <p class="mt-1 text-xs text-stone-500">Una por línea (también frases). Se comparan sin tildes ni letras repetidas. Solo el administrador la cambia.</p>
    <textarea v-model="palabras" aria-label="Palabras prohibidas" rows="6" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base" />
    <UiButton class="mt-2" tamano="sm" variante="secundario" :disabled="!esAdmin" @click="guardarPalabras">Guardar lista</UiButton>

    <h3 class="mt-5 text-sm font-semibold">Bitácora</h3>
    <p v-if="!bitacora.length" class="mt-1 text-sm text-stone-500">Todavía no hay acciones de moderación.</p>
    <ul v-else class="mt-1 flex flex-col gap-1 text-xs text-stone-600" aria-label="Bitácora de moderación">
      <li v-for="a in bitacora" :key="a.id">
        <span class="text-stone-400">{{ fechaHora(a.creadaEn) }}</span> · {{ a.quien }} {{ ACCION[a.accion] ?? a.accion }} {{ a.tipoObjetivo === 'palabras' ? '' : a.tipoObjetivo
        }}<template v-if="a.motivo"> ({{ a.motivo }})</template>
      </li>
    </ul>

    <h3 class="mt-5 text-sm font-semibold">Mercado · CU-96, CU-97, CU-102, CU-112</h3>
    <p class="mt-1 text-xs text-stone-500">
      Vencen a los {{ P.diasVigenciaMercado }} días y se avisa {{ P.diasAvisoVencimiento }} antes (RN-73). Máximo {{ P.maxActivasMercado }} activas por persona y
      {{ P.maxActivasMercadoNegocio }} por negocio (RN-72). Un vendedor o comprador sin teléfono abierto responde solo a los {{ P.segundosBotConfirmaRecogida }} s.
    </p>
    <ul class="mt-2 flex flex-col gap-1 text-xs text-stone-600" aria-label="Publicaciones del Mercado">
      <li v-for="m in mercado" :key="m.id">
        <span class="font-semibold">{{ m.titulo }}</span> · {{ m.vendedor }} · {{ m.estado }}<template v-if="m.estado === 'publicada'"> · {{ diasQueFaltan(m.venceEn) }}</template
        ><template v-if="m.avisada"> · avisada</template>
      </li>
    </ul>
    <p class="mt-3 text-xs font-semibold text-stone-500">Solicitudes de recogida</p>
    <p v-if="!recogidas.length" class="mt-1 text-sm text-stone-500">Nadie ha pedido que le traigan algo todavía.</p>
    <ul v-else class="mt-1 flex flex-col gap-1 text-xs text-stone-600" aria-label="Solicitudes de recogida">
      <li v-for="r in recogidas" :key="r.id">
        {{ r.comprador }} → {{ r.vendedor }}: <span class="font-semibold">{{ r.titulo }}</span> · {{ ESTADO_RECOGIDA[r.estado] ?? r.estado }}<template v-if="r.servicioId"> · mandado {{ r.servicioId }}</template>
      </li>
    </ul>

    <h3 class="mt-5 text-sm font-semibold">Escenario: venta con domicilio</h3>
    <p class="mt-1 text-xs text-stone-500">
      Un vecino bot le escribe al vendedor y pide que se lo traigan. Entra como el vendedor (la bicicleta es de Andrés, "Cliente verificado") para confirmar la recogida; luego el
      vecino pide el mandado y le llega a un domiciliario.
    </p>
    <select v-model="paraVender" aria-label="Publicación del Mercado para comprar" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
      <option v-for="m in mercado.filter((x) => x.estado === 'publicada')" :key="m.id" :value="m.id">{{ m.titulo }} ({{ m.vendedor }})</option>
    </select>
    <UiButton class="mt-2" tamano="sm" variante="secundario" @click="ventaConDomicilio">Un vecino la compra</UiButton>

    <h3 class="mt-5 text-sm font-semibold">Escenario: vencimiento</h3>
    <p class="mt-1 text-xs text-stone-500">Adelanta el reloj de toda la simulación: con 27 días llegan los avisos; con 3 más, las publicaciones vencen y se pueden renovar desde Mis publicaciones.</p>
    <div class="mt-2 flex flex-wrap gap-2">
      <UiButton tamano="sm" variante="secundario" @click="adelantar(27)">Adelantar 27 días</UiButton>
      <UiButton tamano="sm" variante="secundario" @click="adelantar(3)">Adelantar 3 días más</UiButton>
    </div>

    <h3 class="mt-5 text-sm font-semibold">Un vecino comenta · CU-98</h3>
    <p class="mt-1 text-xs text-stone-500">Un vecino bot comenta la publicación elegida. Si es de la cuenta con la que entraste, te llega el aviso.</p>
    <select v-model="paraComentar" aria-label="Publicación para comentar" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
      <option value="">La más reciente</option>
      <option v-for="p in publicadasLista" :key="p.id" :value="p.id">{{ p.texto.slice(0, 60) }}</option>
    </select>
    <UiButton class="mt-2" tamano="sm" variante="secundario" @click="vecinoComenta">Comentar como vecino</UiButton>
  </section>
</template>
