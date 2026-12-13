<script setup lang="ts">
// V9 · Simulador, sección Trabajos (P12). Entrega 1: probador de sinónimos de la lista de oficios
// (RN-49, CU-75 2a, CU-78 paso 3). Entrega 2: selfies de prestadores (RN-50, decisión 3) y registros
// asistidos (RN-64). Las entregas siguientes agregan lo que hace el negocio en Trabajos.
import { computed, onBeforeUnmount, ref } from 'vue'
import { mensajeDe } from '@/api'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import { escuchar } from '@/mock/bus'
import { leer } from '@/mock/db'
import { trabajosAdmin } from '@/mock/server/trabajos/admin'
import { admin, ESCENARIOS_TRABAJOS } from '@/mock/server/admin'
import { CONFIG } from '@/domain/config'
import { fechaHora } from '@/domain/formato'
import { useToasts } from '@/stores/toasts'
import { esBusquedaDeNegocio, oficiosParecidos, porCategoria, reconocerOficio, sugerirOficioDeTexto } from '@/domain/rules/oficios'

const version = ref(0)
const quitar = escuchar(() => version.value++)
onBeforeUnmount(quitar)

const oficios = computed(() => (version.value, leer().oficios))
const categorias = computed(() => porCategoria(oficios.value))
const texto = ref('')

const prueba = computed(() => {
  const t = texto.value.trim()
  if (!t) return null
  const reconocido = reconocerOficio(t, oficios.value)
  const negocio = esBusquedaDeNegocio(t)
  return {
    reconocido,
    // Como en la búsqueda (CU-75): a quien busca un negocio no se le sugieren oficios.
    parecidos: reconocido || negocio ? [] : oficiosParecidos(t, oficios.value),
    deTexto: t.includes(' ') ? sugerirOficioDeTexto(t, oficios.value) : null,
    negocio,
  }
})

// --- Entrega 2 ---
const toasts = useToasts()
function intentar(fn: () => void, exito: string) {
  try {
    fn()
    toasts.exito(exito)
  } catch (e) {
    toasts.error(mensajeDe(e))
  }
}
const selfies = computed(() => (version.value, trabajosAdmin.selfiesPendientes()))
const asistidos = computed(() => (version.value, trabajosAdmin.asistidosEnEspera()))
const perfiles = computed(() => (version.value, leer().perfilesTrabajador))
const motivos = ref<Record<string, string>>({})
const municipios = computed(() => (version.value, leer().municipios))

const asistido = ref({ nombre: '', celular: '', oficioId: 'albanil', municipioBaseId: 'barbosa' })
function crearAsistido() {
  intentar(() => {
    const a = asistido.value
    const r = trabajosAdmin.registrarAsistido({ nombre: a.nombre, celular: a.celular, mayorDeEdad: true, oficios: [{ oficioId: a.oficioId, anios: 1 }], municipioBaseId: a.municipioBaseId, municipios: [] })
    asistido.value = { ...a, nombre: '', celular: '' }
    toasts.exito(`Código ${r.codigo}`)
  }, 'Perfil creado: espera el código')
}


// --- Entrega 3 ---
const alertas = computed(() => (version.value, trabajosAdmin.alertasActivas()))
const trabajadores = computed(() =>
  (version.value, perfiles.value).flatMap((p) => {
    const u = leer().usuarios.find((x) => x.id === p.usuarioId)
    return u && p.estado === 'activo' ? [{ id: u.id, nombre: u.nombre }] : []
  }),
)
const aQuien = ref('c-oficio')
const chatsHoy = computed(() => (version.value, leer().chatsTrabajo.filter((c) => !c.id.startsWith('cht-seed')).length))

// --- Entrega 4 (CU-78 a CU-83) ---
const publicaciones = computed(() => (version.value, trabajosAdmin.publicacionesActivas()))
const recomendaciones = computed(() => (version.value, trabajosAdmin.recomendacionesHoy().filter((r) => r.recibidas > 0 || r.silenciado)))
const escenarioActivo = computed(() => {
  void version.value
  const b = leer().config.bots
  return { nadie_se_postula: b.probPostularse === 0, trabajador_no_acepta: b.probAceptarContratacion === 0 } as Record<string, boolean>
})
const enNormal = computed(() => !Object.values(escenarioActivo.value).some(Boolean))
const negocios = computed(() => (version.value, leer().negocios))
const empleo = ref({ negocioId: 'n-03', oficioId: 'recolector', descripcion: 'Busco recolectores para la cosecha de mora en la finca', sector: CONFIG.trabajos.sectores.veredas[0]!, cupos: 2, horario: 'Lunes a viernes, 6 a. m. a 1 p. m.', pago: '$50.000 el día' })
function publicarEmpleo() {
  intentar(() => {
    const e = empleo.value
    const r = trabajosAdmin.publicarComoNegocio(e.negocioId, {
      tipo: 'empleo',
      oficioId: e.oficioId,
      descripcion: e.descripcion,
      sector: e.sector,
      cuando: { tipo: 'semana' },
      fotos: [],
      empleo: { cupos: e.cupos, horario: e.horario, pago: e.pago },
    })
    toasts.mostrar(r.sinTrabajadores ? 'Nadie del oficio va a ese municipio' : `Se notificó a ${r.notificados} trabajador(es)`)
  }, 'El negocio publicó el empleo')
}

// --- Entrega 5 (CU-82, CU-84) ---
const interesadosNegocios = computed(() => (version.value, trabajosAdmin.interesadosDeNegocios()))
const enCurso = computed(() => (version.value, trabajosAdmin.acuerdosEnCurso()))
const ESTADO_ACUERDO: Record<string, string> = { propuesto: 'Espera respuesta', rechazado: 'No aceptó', confirmado: 'Acordado', terminado: 'Terminado', cerrado: 'Cerrado' }

// --- Entrega 6 (CU-86, CU-87, CU-88) ---
const reportes = computed(() => (version.value, trabajosAdmin.reportesPendientes()))
const propuestos = computed(() => (version.value, trabajosAdmin.propuestosPendientes()))
const nombresCategorias = computed(() => [...new Set(oficios.value.map((o) => o.categoria))])
const unirA = ref<Record<string, string>>({})
const categoriaNueva = ref<Record<string, string>>({})
const motivoRechazo = ref<Record<string, string>>({})
const TIPO_OBJETIVO: Record<string, string> = { publicacion: 'Publicación', perfil: 'Perfil', chat: 'Chat' }

const oficioElegido = ref('albanil')
const oficio = computed(() => oficios.value.find((o) => o.id === oficioElegido.value))
const sinonimoNuevo = ref('')
function agregarSinonimo() {
  intentar(() => {
    trabajosAdmin.agregarSinonimo(oficioElegido.value, sinonimoNuevo.value)
    sinonimoNuevo.value = ''
  }, 'Sinónimo agregado')
}
const nuevoOficio = ref({ nombre: '', categoria: '', sinonimos: '', exigeVerificado: false })
function crearOficio() {
  intentar(() => {
    const n = nuevoOficio.value
    const o = trabajosAdmin.crearOficio({ nombre: n.nombre, categoria: n.categoria || nombresCategorias.value[0]!, sinonimos: n.sinonimos.split(','), exigeVerificado: n.exigeVerificado })
    nuevoOficio.value = { nombre: '', categoria: '', sinonimos: '', exigeVerificado: false }
    oficioElegido.value = o.id
  }, 'Oficio creado')
}

const EJEMPLOS = ['pañete', 'cotero', 'señora del aseo', 'plomeo', 'Busco maestro para una habitación', 'empanadas']
</script>

<template>
  <section class="tarjeta p-4">
    <h2 class="font-bold">Trabajos · CU-72 a CU-88</h2>
    <p class="mt-1 text-xs text-stone-500">
      {{ oficios.length }} oficios en {{ categorias.length }} categorías · {{ oficios.filter((o) => o.exigeVerificado).length }} exigen el nivel verificado (RN-50)
    </p>

    <h3 class="mt-3 text-sm font-semibold">Probador de sinónimos · RN-49</h3>
    <input
      v-model="texto"
      aria-label="Palabra o texto para probar"
      placeholder="Escribe una palabra o una publicación"
      class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base"
    />
    <div class="mt-2 flex flex-wrap gap-1.5">
      <button v-for="e in EJEMPLOS" :key="e" class="min-h-9 rounded-full bg-stone-100 px-3 text-xs text-stone-700" @click="texto = e">{{ e }}</button>
    </div>

    <div v-if="prueba" class="mt-3 space-y-1.5 rounded-2xl bg-stone-50 p-3 text-sm" aria-live="polite">
      <p v-if="prueba.reconocido">
        Lleva a <strong>{{ prueba.reconocido.nombre }}</strong>
        <span class="text-stone-500">&nbsp;· {{ prueba.reconocido.categoria }}</span>
        <UiBadge v-if="prueba.reconocido.exigeVerificado" tono="alerta" class="ml-1">Exige verificado</UiBadge>
      </p>
      <p v-else-if="prueba.parecidos.length">
        No es un oficio. Parecidos (CU-75 2a):
        <strong>{{ prueba.parecidos.map((o) => o.nombre).join(', ') }}</strong>
      </p>
      <p v-else class="text-stone-500">No lleva a ningún oficio.</p>
      <p v-if="prueba.deTexto">
        Como publicación sugiere <strong>{{ prueba.deTexto.nombre }}</strong> (CU-78 paso 3)
      </p>
      <p v-if="prueba.negocio" class="text-amber-800">Parece un negocio o vendedor: se sugiere ir a Negocios (RN-66)</p>
    </div>

    <h3 class="mt-4 text-sm font-semibold">Perfiles de trabajador</h3>
    <p class="mt-1 text-xs text-stone-500">
      {{ perfiles.length }} perfiles · {{ perfiles.filter((p) => p.estado === 'pendiente_asistido').length }} esperan aprobación (RN-64)
    </p>

    <h3 class="mt-4 text-sm font-semibold">Chats · CU-77</h3>
    <p class="mt-1 text-xs text-stone-500">{{ chatsHoy }} chats nuevos (sin contar los del seed). Quien no tenga una pestaña abierta responde solo en 20–90 s.</p>
    <div class="mt-2 flex items-center gap-2">
      <select v-model="aQuien" aria-label="Trabajador al que le escribe el vecino" class="min-w-0 flex-1 rounded-lg bg-stone-100 px-2 py-2 text-sm">
        <option v-for="t in trabajadores" :key="t.id" :value="t.id">{{ t.nombre }}</option>
      </select>
      <UiButton tamano="sm" @click="intentar(() => trabajosAdmin.escribirComoVecino(aQuien), 'El vecino le escribió')">Un vecino le escribe</UiButton>
    </div>

    <h3 class="mt-4 text-sm font-semibold">Alertas «Avísame» · CU-85</h3>
    <p v-if="!alertas.length" class="mt-1 text-sm text-stone-500">No hay alertas activas.</p>
    <p v-for="a in alertas" :key="a.id" class="mt-1 text-sm">
      {{ a.usuario }}: <strong>{{ a.oficio }}</strong> en {{ a.municipio }} <span class="text-xs text-stone-500">· hasta {{ fechaHora(a.venceEn) }}</span>
    </p>

    <h3 class="mt-4 text-sm font-semibold">Publicaciones activas · CU-78 a CU-83</h3>
    <p v-if="!publicaciones.length" class="mt-1 text-sm text-stone-500">No hay publicaciones activas.</p>
    <p v-for="p in publicaciones" :key="p.id" class="mt-1 text-sm">
      <strong>{{ p.oficio }}</strong> · {{ p.autor }}
      <span class="text-xs text-stone-500">· {{ p.notificados }} notificados · {{ p.interesados }} interesados · vence {{ fechaHora(p.venceEn) }}</span>
    </p>

    <h3 class="mt-4 text-sm font-semibold">Recomendaciones de hoy · RN-57</h3>
    <p v-if="!recomendaciones.length" class="mt-1 text-sm text-stone-500">Nadie ha recibido recomendaciones hoy.</p>
    <p v-for="r in recomendaciones" :key="r.usuarioId" class="mt-1 flex items-center gap-2 text-sm">
      <span class="min-w-0 flex-1 truncate">{{ r.nombre }}</span>
      <UiBadge v-if="r.silenciado" tono="neutro">Silenciado</UiBadge>
      <UiBadge :tono="r.recibidas >= r.maximo ? 'alerta' : 'info'">{{ r.recibidas }}/{{ r.maximo }}</UiBadge>
    </p>

    <h3 class="mt-4 text-sm font-semibold">Bots de Trabajos · CU-80, CU-82, CU-84</h3>
    <p class="mt-1 text-xs text-stone-500">
      Los trabajadores bot que reciben una publicación dicen «Me interesa» con probabilidad {{ Math.round((leer().config.bots.probPostularse ?? 0.6) * 100) }} % a los 30 s–4 min.
      Aceptan un «Contraté a» a los 30 s–2 min, marcan terminado a las 1–3 h y califican a los 1–10 min. Quien publicó sin teléfono abierto contrata a los interesados reales.
    </p>
    <div class="mt-2 flex flex-wrap gap-2">
      <UiButton v-for="e in ESCENARIOS_TRABAJOS" :key="e.id" tamano="sm" :variante="escenarioActivo[e.id] ? 'primario' : 'secundario'" :title="e.ayuda" @click="intentar(() => admin.escenario(e.id), `Escenario: ${e.nombre}`)">{{ e.nombre }}</UiButton>
      <UiButton tamano="sm" :variante="enNormal ? 'primario' : 'secundario'" @click="intentar(() => admin.escenario('normal'), 'Escenario: Normal')">Normal</UiButton>
    </div>

    <h3 class="mt-4 text-sm font-semibold">El negocio contrata · decisión 4</h3>
    <p class="mt-1 text-xs text-stone-500">Interesados en los empleos de los negocios. El negocio bot contrata solo a los 1–5 min; aquí lo haces tú.</p>
    <p v-if="!interesadosNegocios.length" class="mt-1 text-sm text-stone-500">Nadie se ha postulado a un empleo de un negocio.</p>
    <div v-for="i in interesadosNegocios" :key="i.chatId" class="mt-1 flex items-center gap-2 text-sm">
      <span class="min-w-0 flex-1">
        <strong>{{ i.trabajador }}</strong> · {{ i.oficio }} <span class="text-xs text-stone-500">({{ i.negocio }})</span>
        <UiBadge v-if="i.acuerdo" tono="info" class="ml-1">{{ ESTADO_ACUERDO[i.acuerdo] }}</UiBadge>
      </span>
      <UiButton tamano="sm" :deshabilitado="!!i.noPuede" :title="i.noPuede" @click="intentar(() => trabajosAdmin.contratarComoNegocio(i.chatId), 'El negocio tocó «Contraté a»')">Contratar a</UiButton>
    </div>

    <h3 class="mt-4 text-sm font-semibold">Acuerdos en curso · CU-82, CU-84</h3>
    <p v-if="!enCurso.length" class="mt-1 text-sm text-stone-500">No hay acuerdos esperando algo.</p>
    <p v-for="a in enCurso" :key="a.id" class="mt-1 text-sm">
      {{ a.contratante }} → <strong>{{ a.trabajador }}</strong>
      <UiBadge tono="info" class="ml-1">{{ ESTADO_ACUERDO[a.estado] }}</UiBadge>
      <span class="text-xs text-stone-500"> · {{ a.calificaciones }}/2 calificaciones · desde {{ fechaHora(a.desde) }}</span>
    </p>

    <h3 class="mt-4 text-sm font-semibold">Un negocio publica un empleo · decisión 4</h3>
    <div class="mt-2 grid grid-cols-2 gap-2 text-sm">
      <label class="col-span-2 flex flex-col gap-1">
        Negocio
        <select v-model="empleo.negocioId" class="rounded-lg bg-stone-100 px-2 py-2">
          <option v-for="n in negocios" :key="n.id" :value="n.id">{{ n.nombre }}</option>
        </select>
      </label>
      <label class="col-span-2 flex flex-col gap-1">
        Oficio
        <select v-model="empleo.oficioId" class="rounded-lg bg-stone-100 px-2 py-2">
          <option v-for="o in oficios" :key="o.id" :value="o.id">{{ o.nombre }}</option>
        </select>
      </label>
      <label class="col-span-2 flex flex-col gap-1">Descripción<input v-model="empleo.descripcion" class="rounded-lg bg-stone-100 px-2 py-2" /></label>
      <label class="flex flex-col gap-1">
        Sector
        <select v-model="empleo.sector" class="rounded-lg bg-stone-100 px-2 py-2">
          <option v-for="x in [...CONFIG.trabajos.sectores.veredas, ...CONFIG.trabajos.sectores.barrios]" :key="x">{{ x }}</option>
        </select>
      </label>
      <label class="flex flex-col gap-1">Cupos<input v-model.number="empleo.cupos" type="number" min="1" max="20" class="rounded-lg bg-stone-100 px-2 py-2" /></label>
      <label class="flex flex-col gap-1">Horario<input v-model="empleo.horario" class="rounded-lg bg-stone-100 px-2 py-2" /></label>
      <label class="flex flex-col gap-1">Pago<input v-model="empleo.pago" class="rounded-lg bg-stone-100 px-2 py-2" /></label>
    </div>
    <UiButton tamano="sm" class="mt-2" @click="publicarEmpleo">Publicar el empleo</UiButton>

    <h3 class="mt-4 text-sm font-semibold">Reportes · CU-88</h3>
    <p class="mt-1 text-xs text-stone-500">Con {{ CONFIG.trabajos.reportesParaOcultar }} reportes de personas distintas, la publicación o el perfil se ocultan (RN-63). Un reporte desde el chat lo cierra para los dos.</p>
    <p v-if="!reportes.length" class="mt-1 text-sm text-stone-500">No hay reportes pendientes.</p>
    <div v-for="g in reportes" :key="`${g.objetivo.tipo}:${g.objetivo.id}`" class="mt-2 rounded-2xl bg-stone-50 p-3 text-sm">
      <p class="flex flex-wrap items-center gap-1.5">
        <UiBadge tono="neutro">{{ TIPO_OBJETIVO[g.objetivo.tipo] }}</UiBadge>
        <UiBadge v-if="g.oculto" tono="alerta">{{ g.objetivo.tipo === 'chat' ? 'Cerrado' : 'Oculto' }}</UiBadge>
        <span class="font-semibold">{{ g.reportes.length }} {{ g.reportes.length === 1 ? 'reporte' : 'reportes' }}</span>
      </p>
      <p class="mt-1">{{ g.descripcion }}</p>
      <p v-if="g.responsable" class="text-xs text-stone-500">Responde: {{ g.responsable }}</p>
      <ul class="mt-1 list-disc pl-5 text-xs text-stone-600">
        <li v-for="(r, i) in g.reportes" :key="i">{{ r.autor }}: {{ r.motivo }}<span v-if="r.texto"> («{{ r.texto }}»)</span> · {{ fechaHora(r.en) }}</li>
      </ul>
      <div class="mt-2 flex flex-wrap gap-2">
        <UiButton tamano="sm" variante="secundario" @click="intentar(() => trabajosAdmin.descartarReportes(g.objetivo), 'Reportes descartados: vuelve a mostrarse')">Descartar</UiButton>
        <UiButton v-if="g.objetivo.tipo !== 'chat'" tamano="sm" variante="secundario" @click="intentar(() => trabajosAdmin.retirarReportado(g.objetivo), 'Retirado')">Retirar</UiButton>
        <UiButton v-if="g.responsable" tamano="sm" variante="peligro" @click="intentar(() => trabajosAdmin.suspenderReportado(g.objetivo), 'Cuenta suspendida')">Suspender</UiButton>
      </div>
    </div>

    <h3 class="mt-4 text-sm font-semibold">Oficios escritos en «Otro» · CU-87</h3>
    <p v-if="!propuestos.length" class="mt-1 text-sm text-stone-500">No hay oficios por revisar.</p>
    <div v-for="o in propuestos" :key="o.id" class="mt-2 rounded-2xl bg-stone-50 p-3 text-sm">
      <p><strong>«{{ o.texto }}»</strong> <span class="text-xs text-stone-500">· {{ o.usuario }} · {{ fechaHora(o.en) }}</span></p>
      <div class="mt-2 flex items-center gap-2">
        <select v-model="unirA[o.id]" :aria-label="`Oficio al que se une ${o.texto}`" class="min-w-0 flex-1 rounded-lg bg-white px-2 py-2">
          <option :value="undefined" disabled>Unir a…</option>
          <option v-for="x in o.parecidos" :key="`p-${x.id}`" :value="x.id">{{ x.nombre }} (parecido)</option>
          <option v-for="x in oficios.filter((y) => y.activo)" :key="x.id" :value="x.id">{{ x.nombre }}</option>
        </select>
        <UiButton tamano="sm" :deshabilitado="!unirA[o.id]" @click="intentar(() => trabajosAdmin.unirPropuesto(o.id, unirA[o.id]!), 'Unido: le avisamos al trabajador')">Unir</UiButton>
      </div>
      <div class="mt-2 flex items-center gap-2">
        <select v-model="categoriaNueva[o.id]" :aria-label="`Categoría para ${o.texto}`" class="min-w-0 flex-1 rounded-lg bg-white px-2 py-2">
          <option :value="undefined" disabled>Categoría…</option>
          <option v-for="c in nombresCategorias" :key="c" :value="c">{{ c }}</option>
        </select>
        <UiButton tamano="sm" variante="secundario" :deshabilitado="!categoriaNueva[o.id]" @click="intentar(() => trabajosAdmin.aprobarPropuesto(o.id, categoriaNueva[o.id]!), 'Aprobado como oficio nuevo')">Aprobar</UiButton>
      </div>
      <div class="mt-2 flex items-center gap-2">
        <input v-model="motivoRechazo[o.id]" placeholder="Motivo del rechazo" :aria-label="`Motivo para rechazar ${o.texto}`" class="min-w-0 flex-1 rounded-lg bg-white px-3 py-2" />
        <UiButton tamano="sm" variante="peligro" @click="intentar(() => trabajosAdmin.rechazarPropuesto(o.id, motivoRechazo[o.id] ?? ''), 'Rechazado: le avisamos al trabajador')">Rechazar</UiButton>
      </div>
    </div>

    <h3 class="mt-4 text-sm font-semibold">Lista de oficios · CU-87</h3>
    <select v-model="oficioElegido" aria-label="Oficio para editar" class="mt-2 w-full rounded-lg bg-stone-100 px-2 py-2 text-sm">
      <option v-for="o in oficios" :key="o.id" :value="o.id">{{ o.nombre }}{{ o.activo ? '' : ' (desactivado)' }}</option>
    </select>
    <div v-if="oficio" class="mt-2 rounded-2xl bg-stone-50 p-3 text-sm">
      <p class="text-xs text-stone-500">{{ oficio.categoria }}</p>
      <div class="mt-2 flex flex-wrap gap-2">
        <UiButton tamano="sm" :variante="oficio.exigeVerificado ? 'primario' : 'secundario'" @click="intentar(() => trabajosAdmin.editarOficio(oficio!.id, { exigeVerificado: !oficio!.exigeVerificado }), oficio.exigeVerificado ? 'Ya no exige verificado' : 'Ahora exige verificado')">
          {{ oficio.exigeVerificado ? 'Exige verificado ✓' : 'Exigir verificado' }}
        </UiButton>
        <UiButton tamano="sm" :variante="oficio.activo ? 'secundario' : 'primario'" @click="intentar(() => trabajosAdmin.editarOficio(oficio!.id, { activo: !oficio!.activo }), oficio.activo ? 'Oficio desactivado' : 'Oficio activado')">
          {{ oficio.activo ? 'Desactivar' : 'Activar' }}
        </UiButton>
      </div>
      <p class="mt-3 text-xs font-semibold text-stone-500">Sinónimos</p>
      <div class="mt-1 flex flex-wrap gap-1.5">
        <button
          v-for="x in oficio.sinonimos"
          :key="x"
          type="button"
          class="min-h-9 rounded-full bg-white px-3 text-xs ring-1 ring-stone-200"
          :aria-label="`Quitar el sinónimo ${x}`"
          @click="intentar(() => trabajosAdmin.quitarSinonimo(oficio!.id, x), 'Sinónimo quitado')"
        >
          {{ x }} ✕
        </button>
      </div>
      <form class="mt-2 flex gap-2" @submit.prevent="agregarSinonimo">
        <input v-model="sinonimoNuevo" placeholder="Nueva palabra (ej.: rebocar)" aria-label="Sinónimo nuevo" class="min-w-0 flex-1 rounded-lg bg-white px-3 py-2" />
        <UiButton tamano="sm" tipo="submit" :deshabilitado="!sinonimoNuevo.trim()">Agregar</UiButton>
      </form>
    </div>
    <details class="mt-2 text-sm">
      <summary class="min-h-11 cursor-pointer py-2 font-semibold">Crear un oficio</summary>
      <div class="flex flex-col gap-2">
        <input v-model="nuevoOficio.nombre" placeholder="Nombre" aria-label="Nombre del oficio nuevo" class="rounded-lg bg-stone-100 px-3 py-2" />
        <select v-model="nuevoOficio.categoria" aria-label="Categoría del oficio nuevo" class="rounded-lg bg-stone-100 px-2 py-2">
          <option value="" disabled>Categoría</option>
          <option v-for="c in nombresCategorias" :key="c" :value="c">{{ c }}</option>
        </select>
        <input v-model="nuevoOficio.sinonimos" placeholder="Sinónimos separados por coma" aria-label="Sinónimos del oficio nuevo" class="rounded-lg bg-stone-100 px-3 py-2" />
        <label class="flex min-h-11 items-center gap-2"><input v-model="nuevoOficio.exigeVerificado" type="checkbox" class="size-5" />Exige el nivel verificado</label>
        <UiButton tamano="sm" class="self-start" :deshabilitado="!nuevoOficio.nombre.trim()" @click="crearOficio">Crear oficio</UiButton>
      </div>
    </details>

    <h3 class="mt-4 text-sm font-semibold">Selfies por revisar · RN-50</h3>
    <p v-if="!selfies.length" class="mt-1 text-sm text-stone-500">No hay selfies de prestadores por revisar.</p>
    <div v-for="s in selfies" :key="s.usuarioId" class="mt-2 rounded-2xl bg-stone-50 p-3 text-sm">
      <p class="font-semibold">{{ s.nombre }} <span class="text-xs font-normal text-stone-500">· {{ fechaHora(s.enviadaEn) }}</span></p>
      <div class="mt-2 flex gap-2">
        <figure class="text-center text-xs text-stone-500">
          <img :src="s.selfie" alt="Selfie" class="size-20 rounded-full object-cover" />
          <figcaption>Selfie</figcaption>
        </figure>
        <figure v-if="s.cedulaFoto" class="text-center text-xs text-stone-500">
          <img :src="s.cedulaFoto" alt="Cédula" class="h-20 w-28 rounded-lg object-cover" />
          <figcaption>Cédula del registro</figcaption>
        </figure>
      </div>
      <input v-model="motivos[s.usuarioId]" placeholder="Motivo si la rechazas" aria-label="Motivo del rechazo" class="mt-2 w-full rounded-lg bg-white px-3 py-2 text-sm" />
      <div class="mt-2 flex flex-wrap gap-2">
        <UiButton tamano="sm" @click="intentar(() => trabajosAdmin.aprobarSelfie(s.usuarioId), 'Selfie aprobada')">Aprobar</UiButton>
        <UiButton tamano="sm" variante="peligro" @click="intentar(() => trabajosAdmin.rechazarSelfie(s.usuarioId, motivos[s.usuarioId] ?? ''), 'Selfie rechazada')">Rechazar</UiButton>
      </div>
    </div>

    <h3 class="mt-4 text-sm font-semibold">Registros asistidos en espera · RN-64</h3>
    <p class="mt-1 text-xs text-stone-500">El SMS no se envía de verdad: el código sale aquí y en la bitácora.</p>
    <p v-if="!asistidos.length" class="mt-1 text-sm text-stone-500">Ninguno espera el código.</p>
    <div v-for="a in asistidos" :key="a.usuarioId" class="mt-2 rounded-2xl bg-stone-50 p-3 text-sm">
      <p class="font-semibold">{{ a.nombre }} · {{ a.celular }}</p>
      <p class="text-xs text-stone-500">Lo creó {{ a.porNombre }} · {{ fechaHora(a.en) }}</p>
      <p class="mt-1">Código: <strong class="font-mono text-base tracking-widest">{{ a.codigo }}</strong></p>
    </div>

    <details class="mt-3 text-sm">
      <summary class="min-h-11 cursor-pointer py-2 font-semibold">El administrador crea un perfil (RN-64)</summary>
      <div class="flex flex-col gap-2">
        <input v-model="asistido.nombre" placeholder="Nombre y apellido" aria-label="Nombre de la persona" class="rounded-lg bg-stone-100 px-3 py-2 text-base" />
        <input v-model="asistido.celular" placeholder="Celular (10 dígitos)" aria-label="Celular de la persona" inputmode="tel" class="rounded-lg bg-stone-100 px-3 py-2 text-base" />
        <div class="flex gap-2">
          <select v-model="asistido.oficioId" aria-label="Oficio" class="min-w-0 flex-1 rounded-lg bg-stone-100 px-2 py-2 text-sm">
            <option v-for="o in oficios.filter((x) => x.activo)" :key="o.id" :value="o.id">{{ o.nombre }}</option>
          </select>
          <select v-model="asistido.municipioBaseId" aria-label="Municipio" class="min-w-0 flex-1 rounded-lg bg-stone-100 px-2 py-2 text-sm">
            <option v-for="m in municipios" :key="m.id" :value="m.id">{{ m.nombre }}</option>
          </select>
        </div>
        <UiButton tamano="sm" class="self-start" @click="crearAsistido">Crear y enviar código</UiButton>
      </div>
    </details>

    <details class="mt-3 text-sm">
      <summary class="min-h-11 cursor-pointer py-2 font-semibold">Ver la lista de oficios</summary>
      <div v-for="c in categorias" :key="c.categoria" class="mt-2">
        <p class="text-xs font-semibold text-stone-500 uppercase">{{ c.categoria }}</p>
        <p v-for="o in c.oficios" :key="o.id" class="mt-1">
          {{ o.nombre }}{{ o.exigeVerificado ? ' *' : '' }}
          <span class="text-xs text-stone-500">· {{ o.sinonimos.join(', ') }}</span>
        </p>
      </div>
    </details>
  </section>
</template>
