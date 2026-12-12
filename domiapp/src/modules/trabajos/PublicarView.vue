<script setup lang="ts">
// CU-78 Publicar lo que necesito: tipo (trabajo puntual o empleo con cupos) → qué necesita, con el
// oficio que sugiere el texto (paso 3) → sector y para cuándo (RN-56, decisiones 15 y 17) → fotos y
// presupuesto, o cupos, horario y pago → resumen. Si el texto le cobra al trabajador o habla de algo
// ilegal no se publica y se dice por qué (5a). Al publicar se recomienda a los trabajadores (CU-79).
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { BriefcaseBusiness, CircleAlert, Hammer, Minus, Plus, Sparkles, X } from 'lucide-vue-next'
import { api, ApiError, mensajeDe, type DatosPublicacion } from '@/api'
import type { CuandoPublicacion, TipoPublicacion } from '@/domain/types'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import UiStepper from '@/design/UiStepper.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import { useDatos } from '@/composables/useDatos'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { CONFIG } from '@/domain/config'
import { sugerirOficioDeTexto } from '@/domain/rules/oficios'
import { textoCuando, textoPresupuesto } from './formulario'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const toasts = useToasts()
const T = CONFIG.trabajos

const { datos, cargando, error, reintentar } = useDatos(async () => {
  const [categorias, municipios] = await Promise.all([api.trabajos.oficios(), api.geo.municipios()])
  return { categorias, municipios }
})
const catalogo = computed(() => (datos.value?.categorias ?? []).flatMap((c) => c.oficios))
const municipio = computed(() => datos.value?.municipios.find((m) => m.id === sesion.usuario?.municipioId)?.nombre ?? '')

const paso = ref(0)
const tipo = ref<TipoPublicacion>('puntual')
const descripcion = ref('')
// El oficio que eligió a mano (o el de la búsqueda de la que viene); si no, el que sugiere el texto.
const oficioManual = ref(typeof route.query.oficio === 'string' ? route.query.oficio : '')
const cambiandoOficio = ref(false)
const sugerido = computed(() => sugerirOficioDeTexto(descripcion.value, catalogo.value))
const oficioId = computed(() => oficioManual.value || sugerido.value?.id || '')
const oficio = computed(() => catalogo.value.find((o) => o.id === oficioId.value))

const sector = ref('')
const sectorOtro = ref('')
const esOtro = ref(false)
const cuando = ref<CuandoPublicacion['tipo']>('semana')
const hoy = computed(() => dayjs(api.reloj.ahora()).format('YYYY-MM-DD'))
const ultimoDia = computed(() => dayjs(api.reloj.ahora()).add(T.vigenciaDias, 'day').format('YYYY-MM-DD'))
const dia = ref(dayjs(api.reloj.ahora()).add(1, 'day').format('YYYY-MM-DD'))

const fotos = ref<string[]>([])
const presupuesto = ref<'a_convenir' | 'monto' | 'ninguno'>('a_convenir')
const monto = ref('')
const cupos = ref(1)
const horario = ref('')
const pago = ref('')

const errorPaso = ref<string | null>(null)
const errorTexto = ref<string | null>(null)
const errorEnvio = ref<string | null>(null)
const enviando = ref(false)

// Cada foto que toma se agrega a la lista (máximo 3) y el selector queda listo para la siguiente.
const nuevaFoto = ref<string>()
watch(nuevaFoto, (f) => {
  if (!f) return
  fotos.value = [...fotos.value, f].slice(0, T.maximoFotosPublicacion)
  nuevaFoto.value = undefined
})
function quitarFoto(i: number) {
  fotos.value = fotos.value.filter((_, k) => k !== i)
}

const sectorFinal = computed(() => (esOtro.value ? sectorOtro.value.trim() : sector.value))
const cuandoFinal = computed<CuandoPublicacion>(() => (cuando.value === 'fecha' ? { tipo: 'fecha', dia: dia.value } : { tipo: cuando.value }))
const montoNumero = computed(() => Number(monto.value.replace(/\D/g, '')))
const presupuestoFinal = computed(() => (presupuesto.value === 'a_convenir' ? 'a_convenir' : presupuesto.value === 'monto' ? montoNumero.value : undefined))

function elegirSector(s: string) {
  esOtro.value = false
  sector.value = s
}

function seguir() {
  errorPaso.value = null
  if (paso.value === 1) {
    if (descripcion.value.trim().length < 10) return void (errorPaso.value = 'Cuenta un poco más de lo que necesitas')
    if (!oficio.value) return void (errorPaso.value = 'Elige el oficio de la lista')
  }
  if (paso.value === 2) {
    if (sectorFinal.value.length < 2) return void (errorPaso.value = 'Elige el barrio o la vereda')
    if (cuando.value === 'fecha' && (dia.value < hoy.value || dia.value > ultimoDia.value)) return void (errorPaso.value = `Elige un día de aquí a ${T.vigenciaDias} días`)
  }
  if (paso.value === 3) {
    if (tipo.value === 'puntual' && presupuesto.value === 'monto' && !montoNumero.value) return void (errorPaso.value = 'Escribe el presupuesto')
    if (tipo.value === 'empleo' && (horario.value.trim().length < 2 || pago.value.trim().length < 2)) return void (errorPaso.value = 'Escribe el horario y el pago')
  }
  paso.value++
  window.scrollTo({ top: 0 })
}

function atras() {
  errorPaso.value = null
  paso.value--
}

async function publicar() {
  if (enviando.value) return
  enviando.value = true
  errorEnvio.value = null
  errorTexto.value = null
  const d: DatosPublicacion = {
    tipo: tipo.value,
    oficioId: oficioId.value,
    descripcion: descripcion.value,
    sector: sectorFinal.value,
    cuando: cuandoFinal.value,
    fotos: fotos.value,
    presupuesto: tipo.value === 'puntual' ? presupuestoFinal.value : undefined,
    empleo: tipo.value === 'empleo' ? { cupos: cupos.value, horario: horario.value, pago: pago.value } : undefined,
  }
  try {
    const r = await api.trabajos.publicar(d)
    toasts.exito(r.notificados ? `Publicada: se la enviamos a ${r.notificados === 1 ? '1 trabajador' : `${r.notificados} trabajadores`}` : 'Publicada')
    await router.replace({ name: 'trabajos-publicacion', params: { id: r.id } })
  } catch (e) {
    if (e instanceof ApiError && e.codigo === 'texto_no_permitido') errorTexto.value = e.message
    else errorEnvio.value = mensajeDe(e)
  } finally {
    enviando.value = false
  }
}

function corregirTexto() {
  errorTexto.value = null
  paso.value = 1
}

const TIPOS = [
  { id: 'puntual' as const, icono: Hammer, titulo: 'Necesito a alguien', texto: 'Para un trabajo: un arreglo, una obra, un aseo, un día de cosecha…' },
  { id: 'empleo' as const, icono: BriefcaseBusiness, titulo: 'Ofrezco un empleo', texto: 'Con cupos, horario y pago, como recolectores o ayudantes.' },
]
const CUANDO = [
  { id: 'hoy' as const, texto: 'Hoy' },
  { id: 'semana' as const, texto: 'Esta semana' },
  { id: 'fecha' as const, texto: 'Un día' },
]
</script>

<template>
  <UiTopBar :atras="paso === 0" titulo="">
    <template v-if="paso > 0" #derecha>
      <button class="min-h-11 px-3 text-sm font-semibold text-stone-500" @click="atras">Atrás</button>
    </template>
  </UiTopBar>
  <main class="pb-seguro px-5">
    <UiStepper :total="5" :actual="paso" class="mb-6" />

    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargando || !datos" class="flex flex-col gap-3"><UiSkeleton alto="2.5rem" /><UiSkeleton alto="10rem" /></div>

    <!-- Paso 1: tipo -->
    <section v-else-if="paso === 0">
      <h1 class="text-3xl font-extrabold">¿Qué quieres publicar?</h1>
      <p class="mt-1 mb-5 text-stone-500">Se la mostramos a los trabajadores de {{ municipio || 'tu municipio' }}. Nunca se ve tu dirección.</p>
      <div class="flex flex-col gap-3" role="radiogroup" aria-label="Tipo de publicación">
        <button
          v-for="t in TIPOS"
          :key="t.id"
          type="button"
          role="radio"
          :aria-checked="tipo === t.id"
          class="tarjeta flex items-start gap-3 p-4 text-left ring-2 transition"
          :class="tipo === t.id ? 'ring-marca-500' : 'ring-transparent'"
          @click="tipo = t.id"
        >
          <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-marca-50 text-marca-600"><component :is="t.icono" class="size-6" aria-hidden="true" /></span>
          <span>
            <span class="block font-bold">{{ t.titulo }}</span>
            <span class="block text-sm text-stone-600">{{ t.texto }}</span>
          </span>
        </button>
      </div>
      <UiButton bloque class="mt-6" @click="seguir">Continuar</UiButton>
    </section>

    <!-- Paso 2: qué necesita y el oficio sugerido -->
    <section v-else-if="paso === 1">
      <h1 class="text-3xl font-extrabold">{{ tipo === 'empleo' ? 'Cuenta el empleo' : '¿Qué necesitas?' }}</h1>
      <p class="mt-1 mb-5 text-stone-500">Escríbelo como se lo dirías a un vecino.</p>
      <UiInput
        v-model="descripcion"
        multilinea
        etiqueta="Descripción"
        :maxlength="500"
        :placeholder="tipo === 'empleo' ? 'Ej.: Busco 3 recolectores para la cosecha de guayaba' : 'Ej.: Busco maestro para construir una habitación en el patio'"
      />
      <div class="tarjeta mt-4 p-4" aria-live="polite">
        <p class="text-sm text-stone-500">Oficio</p>
        <template v-if="oficio && !cambiandoOficio">
          <div class="mt-1 flex items-center justify-between gap-2">
            <p class="flex items-center gap-1.5 font-semibold">
              <Sparkles v-if="!oficioManual" class="size-4 text-marca-600" aria-hidden="true" />{{ oficio.nombre }}
            </p>
            <button type="button" class="min-h-11 px-2 text-sm font-semibold text-marca-700" @click="cambiandoOficio = true">Cambiar</button>
          </div>
          <p v-if="!oficioManual" class="text-xs text-stone-500">Lo sugerimos por lo que escribiste.</p>
        </template>
        <template v-else>
          <p v-if="!oficio && !cambiandoOficio" class="mt-1 text-sm text-stone-600">Cuando escribas, te sugerimos uno. También puedes elegirlo.</p>
          <label class="mt-2 block">
            <span class="sr-only">Elegir oficio</span>
            <select
              :value="oficioId"
              class="min-h-12 w-full rounded-2xl bg-stone-100 px-3 text-base ring-1 ring-stone-200 focus-visible:shadow-none focus-visible:ring-2 focus-visible:ring-marca-500 focus-visible:outline-none"
              @change="
                (e) => {
                  oficioManual = (e.target as HTMLSelectElement).value
                  cambiandoOficio = false
                }
              "
            >
              <option value="" disabled>Elige el oficio</option>
              <optgroup v-for="c in datos.categorias" :key="c.categoria" :label="c.categoria">
                <option v-for="o in c.oficios" :key="o.id" :value="o.id">{{ o.nombre }}</option>
              </optgroup>
            </select>
          </label>
        </template>
      </div>
      <p v-if="errorPaso" class="mt-3 text-sm text-peligro" role="alert">{{ errorPaso }}</p>
      <UiButton bloque class="mt-6" @click="seguir">Continuar</UiButton>
    </section>

    <!-- Paso 3: sector y para cuándo -->
    <section v-else-if="paso === 2">
      <h1 class="text-3xl font-extrabold">¿Dónde y cuándo?</h1>
      <p class="mt-1 mb-5 text-stone-500">Solo el barrio o la vereda. La dirección la das por chat a quien elijas.</p>
      <fieldset>
        <legend class="mb-2 font-semibold">Barrio o vereda en {{ municipio }}</legend>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="s in [...T.sectores.barrios, ...T.sectores.veredas]"
            :key="s"
            type="button"
            class="min-h-11 rounded-full px-4 text-sm font-medium ring-1"
            :class="!esOtro && sector === s ? 'bg-marca-500 text-white ring-marca-500' : 'bg-white text-stone-700 ring-stone-200'"
            :aria-pressed="!esOtro && sector === s"
            @click="elegirSector(s)"
          >
            {{ s }}
          </button>
          <button
            type="button"
            class="min-h-11 rounded-full px-4 text-sm font-medium ring-1"
            :class="esOtro ? 'bg-marca-500 text-white ring-marca-500' : 'bg-white text-stone-700 ring-stone-200'"
            :aria-pressed="esOtro"
            @click="esOtro = true"
          >
            Otro
          </button>
        </div>
        <UiInput v-if="esOtro" v-model="sectorOtro" class="mt-3" etiqueta="¿Cuál?" :maxlength="60" placeholder="Nombre del barrio o la vereda" />
      </fieldset>

      <fieldset class="mt-6">
        <legend class="mb-2 font-semibold">¿Para cuándo?</legend>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="c in CUANDO"
            :key="c.id"
            type="button"
            class="min-h-12 rounded-2xl text-sm font-semibold ring-1"
            :class="cuando === c.id ? 'bg-marca-500 text-white ring-marca-500' : 'bg-white text-stone-700 ring-stone-200'"
            :aria-pressed="cuando === c.id"
            @click="cuando = c.id"
          >
            {{ c.texto }}
          </button>
        </div>
        <label v-if="cuando === 'fecha'" class="mt-3 block">
          <span class="mb-1 block text-sm font-medium text-stone-700">Día</span>
          <input
            v-model="dia"
            type="date"
            :min="hoy"
            :max="ultimoDia"
            class="min-h-12 w-full rounded-2xl bg-white px-3 text-base ring-1 ring-stone-200 focus-visible:shadow-none focus-visible:ring-2 focus-visible:ring-marca-500 focus-visible:outline-none"
          />
        </label>
        <p class="mt-2 text-sm text-stone-500">
          {{ cuando === 'hoy' ? 'Las de hoy duran 24 horas.' : `Dura ${T.vigenciaDias} días; antes de que venza te preguntamos si quieres renovarla.` }}
        </p>
      </fieldset>
      <p v-if="errorPaso" class="mt-3 text-sm text-peligro" role="alert">{{ errorPaso }}</p>
      <UiButton bloque class="mt-6" @click="seguir">Continuar</UiButton>
    </section>

    <!-- Paso 4: detalles -->
    <section v-else-if="paso === 3">
      <h1 class="text-3xl font-extrabold">{{ tipo === 'empleo' ? 'Cupos y pago' : 'Fotos y presupuesto' }}</h1>
      <p class="mt-1 mb-5 text-stone-500">{{ tipo === 'empleo' ? 'Así los interesados saben a qué van.' : 'Una foto ayuda a que te den un mejor precio. Es opcional.' }}</p>

      <template v-if="tipo === 'empleo'">
        <div class="tarjeta flex items-center justify-between gap-3 p-4">
          <span class="font-semibold">Cupos</span>
          <div class="flex items-center gap-3">
            <button type="button" class="grid size-11 place-items-center rounded-full bg-stone-100 disabled:opacity-40" aria-label="Un cupo menos" :disabled="cupos <= 1" @click="cupos--">
              <Minus class="size-5" aria-hidden="true" />
            </button>
            <span class="w-6 text-center text-xl font-bold" aria-live="polite">{{ cupos }}</span>
            <button type="button" class="grid size-11 place-items-center rounded-full bg-stone-100 disabled:opacity-40" aria-label="Un cupo más" :disabled="cupos >= 20" @click="cupos++">
              <Plus class="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        <UiInput v-model="horario" class="mt-4" etiqueta="Horario" :maxlength="80" placeholder="Ej.: Lunes a sábado, 6 a. m. a 2 p. m." />
        <UiInput v-model="pago" class="mt-4" etiqueta="Pago" :maxlength="80" placeholder="Ej.: $55.000 el día, pago semanal" />
      </template>

      <template v-else>
        <fieldset>
          <legend class="mb-2 font-semibold">Presupuesto</legend>
          <div class="flex flex-col gap-2">
            <label v-for="o in [{ id: 'a_convenir', texto: 'A convenir con el trabajador' }, { id: 'monto', texto: 'Tengo un presupuesto' }, { id: 'ninguno', texto: 'Prefiero no decirlo' }]" :key="o.id" class="tarjeta flex min-h-12 cursor-pointer items-center gap-3 px-4">
              <input v-model="presupuesto" type="radio" name="presupuesto" :value="o.id" class="size-5 accent-marca-500" />
              <span>{{ o.texto }}</span>
            </label>
          </div>
          <UiInput v-if="presupuesto === 'monto'" v-model="monto" class="mt-3" etiqueta="¿Hasta cuánto?" prefijo="$" inputmode="numeric" placeholder="60000" />
        </fieldset>
      </template>

      <div class="mt-6">
        <ul v-if="fotos.length" class="mb-3 flex gap-2" aria-label="Fotos">
          <li v-for="(f, i) in fotos" :key="i" class="relative">
            <img :src="f" alt="" class="size-20 rounded-xl object-cover" />
            <button type="button" class="absolute -top-2 -right-2 grid size-8 place-items-center rounded-full bg-tinta text-white shadow" :aria-label="`Quitar la foto ${i + 1}`" @click="quitarFoto(i)">
              <X class="size-4" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <UiPhotoPicker v-if="fotos.length < T.maximoFotosPublicacion" v-model="nuevaFoto" :etiqueta="fotos.length ? 'Otra foto (opcional)' : 'Foto (opcional)'" :ayuda="`Hasta ${T.maximoFotosPublicacion} fotos`" />
      </div>
      <p v-if="errorPaso" class="mt-3 text-sm text-peligro" role="alert">{{ errorPaso }}</p>
      <UiButton bloque class="mt-6" @click="seguir">Continuar</UiButton>
    </section>

    <!-- Paso 5: resumen -->
    <section v-else>
      <h1 class="text-3xl font-extrabold">Revisa y publica</h1>
      <div class="tarjeta mt-5 divide-y divide-stone-100">
        <div class="p-4">
          <p class="text-sm text-stone-500">{{ tipo === 'empleo' ? 'Empleo de' : 'Busco' }}</p>
          <p class="font-semibold">{{ oficio?.nombre }}</p>
          <p class="mt-2 text-stone-700">{{ descripcion.trim() }}</p>
        </div>
        <div class="p-4 text-sm">
          <p><span class="text-stone-500">Dónde:</span> <span class="font-semibold">{{ sectorFinal }}, {{ municipio }}</span></p>
          <p class="mt-1"><span class="text-stone-500">Cuándo:</span> <span class="font-semibold">{{ textoCuando(cuandoFinal) }}</span></p>
          <p v-if="tipo === 'puntual' && textoPresupuesto(presupuestoFinal)" class="mt-1"><span class="text-stone-500">Presupuesto:</span> <span class="font-semibold">{{ textoPresupuesto(presupuestoFinal) }}</span></p>
          <template v-if="tipo === 'empleo'">
            <p class="mt-1"><span class="text-stone-500">Cupos:</span> <span class="font-semibold">{{ cupos }}</span></p>
            <p class="mt-1"><span class="text-stone-500">Horario:</span> <span class="font-semibold">{{ horario }}</span></p>
            <p class="mt-1"><span class="text-stone-500">Pago:</span> <span class="font-semibold">{{ pago }}</span></p>
          </template>
        </div>
        <div v-if="fotos.length" class="flex gap-2 p-4">
          <img v-for="(f, i) in fotos" :key="i" :src="f" alt="" class="size-16 rounded-xl object-cover" />
        </div>
      </div>

      <!-- CU-78 5a -->
      <div v-if="errorTexto" class="mt-4 rounded-2xl bg-rose-50 p-4 text-sm text-rose-900" role="alert">
        <p class="flex gap-2"><CircleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{{ errorTexto }}</span></p>
        <UiButton tamano="md" variante="secundario" class="mt-3" @click="corregirTexto">Corregir el texto</UiButton>
      </div>
      <p v-if="errorEnvio" class="mt-3 text-sm text-peligro" role="alert">{{ errorEnvio }}</p>
      <p class="mt-4 text-sm text-stone-500">DomiApp no cobra comisión. El precio y la dirección los acuerdas por chat con quien elijas.</p>
      <UiButton bloque class="mt-4" :cargando="enviando" @click="publicar">Publicar</UiButton>
    </section>
  </main>
</template>
