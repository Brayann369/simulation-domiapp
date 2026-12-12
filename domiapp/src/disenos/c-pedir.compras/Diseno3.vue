<script setup lang="ts">
// "Mandado de compras", Diseño 3: libreta de mercado. Tres hojas: a dónde va (con consejos como notas pegadas), la
// lista escrita renglón por renglón y la cuenta en forma de recibo. Misma lógica que el Diseño 2 (usePedirCompras.ts).
import { computed, ref, watch } from 'vue'
import { Camera, Check, ChevronLeft, CircleStop, Mic, Plus, Store, Trash2 } from 'lucide-vue-next'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { dinero } from '@/domain/formato'
import { leerRenglon, nombreDeFila, SI_NO_HAY } from '@/domain/rules/compras'
import { limpiarReferencia } from '@/domain/rules/llevarme'
import type { Referencia } from '@/domain/types'
import DetalleProducto from '@/modules/compartido/DetalleProducto.vue'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import HojaEnCurso from '../comun/HojaEnCurso.vue'
import Referencia2 from '../comun/Referencia2.vue'
import Simular from '../comun/Simular.vue'
import { useReferencia } from '../comun/useReferencia'
import DireccionLibreta from './DireccionLibreta.vue'
import Notas3 from './Notas3.vue'
import { AVISO_DIRECCION, AVISO_TOPE, CONSEJOS_FINAL, CONSEJOS_INICIO, cuantos, OPCIONES_SI_NO_HAY, usePedirCompras } from './usePedirCompras'
import './libreta.css'

const p = usePedirCompras()
const HOJAS = { direccion: 'Mandado de compras', lista: 'Mi lista de mercado', revisa: 'La cuenta' }

// ---------- escribir de corrido ----------
const escrito = ref('')
function anotar(): void {
  const r = leerRenglon(escrito.value)
  if (r.texto && p.agregar(r)) escrito.value = ''
}

// ---------- foto o audio sin escribir: crea el renglón con lo que haya en el campo ----------
const suelto = ref<Referencia | undefined>()
const grabadora = useReferencia(suelto, () => 'Producto')
const { ocupado, grabando, tiempo } = grabadora
watch(suelto, (r) => {
  if (!r?.foto && !r?.audio) return
  suelto.value = undefined
  const f = p.agregar({ ...leerRenglon(escrito.value), foto: r.foto, audio: r.audio })
  if (!f) return
  escrito.value = ''
  if (r.foto && !f.cantidad) p.abrir(f.id) // con solo la foto falta la cantidad
})

// ---------- hoja del renglón ----------
const fila = computed(() => p.filas.find((f) => f.id === p.abierta) ?? null)
const numero = computed(() => p.filas.findIndex((f) => f.id === p.abierta) + 1)
const hojaFila = computed({ get: () => !!fila.value && p.pasoActual === 'lista', set: (v) => !v && p.abrir(null) })
const adjuntos = computed<Referencia | undefined>({
  get: () => ({ foto: fila.value?.foto, audio: fila.value?.audio }),
  set: (r) => fila.value && Object.assign(fila.value, { foto: r?.foto, audio: r?.audio }),
})
const otrosLugares = computed(() => (fila.value?.lugar.trim() ? [] : p.lugares))

function seguir() {
  if (p.pasoActual === 'lista' && escrito.value.trim()) anotar()
  void p.siguiente()
}
const total = computed(() => {
  const t = p.cotizacion?.tarifa
  return t == null ? 'Factura + mandado' : `Factura + ${dinero(t)}`
})
const REDONDO = 'flex size-11 shrink-0 items-center justify-center rounded-full bg-marca-50 text-marca-700 ring-1 ring-marca-200 active:bg-marca-100 disabled:opacity-50'
</script>

<template>
  <div class="libreta libreta-fondo min-h-dvh">
    <header class="pt-seguro sticky top-0 z-20 bg-marca-500 text-white">
      <div class="flex h-14 items-center gap-1 pr-4 pl-2">
        <button class="flex size-11 items-center justify-center rounded-full active:bg-marca-600" aria-label="Volver" @click="p.atras"><ChevronLeft class="size-6" /></button>
        <h1 class="min-w-0 flex-1 truncate text-lg font-extrabold">{{ HOJAS[p.pasoActual] }}</h1>
        <p class="shrink-0 text-sm">Hoja {{ p.paso + 1 }} de 3</p>
      </div>
    </header>

    <main class="px-3 pt-3 pb-32">
      <!-- ===== Hoja 1: portada ===== -->
      <div v-if="p.pasoActual === 'direccion'" class="libreta-hoja">
        <div class="libreta-espiral" aria-hidden="true" />
        <div class="flex flex-col gap-8 px-4 pt-3 pb-6">
          <DireccionLibreta
            v-if="p.municipio"
            v-model="p.destino"
            v-model:texto="p.textoDestino"
            :municipio="p.municipio"
            :guardadas="p.sesion.cliente?.direcciones ?? []"
            :error="p.errorDireccion"
            :aviso="AVISO_DIRECCION"
            :data-con-error="p.errorDireccion ? '' : undefined"
          />
          <UiSkeleton v-else alto="8rem" />
          <Notas3 titulo="Antes de hacer tu lista" :consejos="CONSEJOS_INICIO" />
        </div>
      </div>

      <!-- ===== Hoja 2: la lista ===== -->
      <div v-else-if="p.pasoActual === 'lista'" class="libreta-hoja">
        <div class="libreta-espiral" aria-hidden="true" />
        <div class="libreta-margen relative pt-1">
          <ol>
            <li v-for="(f, i) in p.filas" :key="f.id" class="libreta-renglon" :data-con-error="p.errorFila(f) ? '' : undefined">
              <button type="button" class="flex min-h-11 w-full items-start gap-5 py-2 pr-3 text-left active:bg-marca-50" :aria-label="`Cambiar ${nombreDeFila(f, i + 1)}`" @click="p.abrir(f.id)">
                <span class="w-8 shrink-0 text-right text-sm leading-6 text-stone-500 tabular-nums">{{ i + 1 }}</span>
                <span class="min-w-0 flex-1">
                  <span class="libreta-escrito block break-words">{{ nombreDeFila(f, i + 1) }}</span>
                  <span v-if="f.lugar.trim() || f.audio" class="flex flex-wrap items-center gap-x-3 text-sm text-stone-600">
                    <span v-if="f.lugar.trim()" class="inline-flex items-center gap-1"><Store class="size-3.5" aria-hidden="true" />{{ f.lugar }}</span>
                    <span v-if="f.audio" class="inline-flex items-center gap-1"><Mic class="size-3.5" aria-hidden="true" />Audio, {{ f.audio.segundos }} s</span>
                  </span>
                  <span v-if="p.errorFila(f)" class="block text-sm text-peligro">{{ p.errorFila(f) }}</span>
                </span>
                <img v-if="f.foto" :src="f.foto" alt="Con foto" class="size-11 shrink-0 object-cover ring-1 ring-stone-300" />
                <span v-if="f.cantidad.trim()" class="libreta-escrito max-w-24 shrink-0 text-right break-words">{{ f.cantidad }}</span>
              </button>
            </li>
          </ol>

          <!-- Renglón para escribir -->
          <div v-if="grabando" class="libreta-renglon flex min-h-14 items-center gap-2 bg-rose-50 pr-2 pl-13" role="status">
            <span class="size-3 shrink-0 animate-pulse rounded-full bg-peligro" aria-hidden="true" />
            <span class="flex-1 font-semibold tabular-nums">{{ tiempo }}</span>
            <button type="button" class="min-h-11 px-2 text-sm font-medium" @click="grabadora.cancelar">Descartar</button>
            <button type="button" class="flex min-h-11 items-center gap-1 rounded-full bg-peligro px-3 text-sm font-semibold text-white" @click="grabadora.terminar"><CircleStop class="size-4" aria-hidden="true" /> Listo</button>
          </div>
          <form v-else class="relative flex items-center gap-1.5 py-1 pr-2 pl-13" @submit.prevent="anotar">
            <label for="renglon" class="sr-only">Producto, cantidad y lugar</label>
            <input id="renglon" v-model="escrito" class="libreta-campo" autocomplete="off" enterkeyhint="next" maxlength="180" :placeholder="p.filas.length ? 'Otro producto' : 'Escribe un producto'" aria-describedby="ayuda-renglon" />
            <button v-if="escrito.trim()" type="submit" :class="REDONDO" aria-label="Anotar producto"><Plus class="size-5" aria-hidden="true" /></button>
            <template v-else>
              <button type="button" :class="REDONDO" aria-label="Agregar producto con foto" :disabled="!!ocupado || p.fotosLlenas" @click="grabadora.foto"><Camera class="size-5" aria-hidden="true" /></button>
              <button type="button" :class="REDONDO" aria-label="Agregar producto con audio" :disabled="!!ocupado" @click="grabadora.audio"><Mic class="size-5" aria-hidden="true" /></button>
            </template>
          </form>
          <div id="ayuda-renglon" class="px-3 pt-1 pb-3 pl-13 text-sm text-stone-600">
            <p>Ejemplo: <span class="libreta-escrito">Jabón de polvo, 2 kg, Ara</span></p>
            <p class="mt-1">Toca un renglón para completarlo. Un audio por producto.</p>
          </div>
          <div class="pl-13"><Simular :medios="p.fotosLlenas ? ['audio'] : ['foto', 'audio']" :ocupado="!!ocupado || grabando" @usar="grabadora.simular[$event]()" /></div>
          <div class="libreta-vacia" aria-hidden="true" />
        </div>

        <div class="flex flex-col gap-6 border-t border-stone-200 px-4 py-5">
          <p v-if="p.errorLista" class="text-sm text-peligro" role="alert" data-con-error>{{ p.errorLista }}</p>
          <p v-if="p.avisoRecargo" class="border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900" role="status">{{ p.avisoRecargo }}</p>
          <fieldset>
            <legend class="text-lg font-extrabold">¿Y si no hay algo?</legend>
            <label v-for="o in OPCIONES_SI_NO_HAY" :key="o.id" class="libreta-renglon flex min-h-12 cursor-pointer items-center gap-3 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-marca-400">
              <input v-model="p.siNoHay" type="radio" name="si-no-hay" :value="o.id" class="sr-only" />
              <span class="flex size-6 shrink-0 items-center justify-center border-2 border-marca-700" aria-hidden="true"><Check v-if="p.siNoHay === o.id" class="size-5 text-marca-700" stroke-width="3.5" /></span>
              <span :class="p.siNoHay === o.id && 'libreta-escrito'">{{ o.titulo }}</span>
            </label>
          </fieldset>
          <section aria-label="Notas">
            <Referencia2 v-model="p.notas" titulo="Notas" etiqueta-texto="Notas (opcional)" ejemplo="Escríbelas o grábalas" :con-foto="false" :con-video="false" />
          </section>
        </div>
      </div>

      <!-- ===== Hoja 3: la cuenta ===== -->
      <template v-else>
        <div class="libreta-recibo px-4 pt-5">
          <p class="text-center text-lg font-extrabold">Mandado de compras</p>
          <div class="mt-3 text-sm">
            <p class="text-stone-500">Llevar a</p>
            <p class="libreta-escrito text-base break-words">{{ p.destino?.texto }}</p>
            <p v-if="p.destino?.sinPunto" class="font-semibold text-alerta">No está en el mapa</p>
            <VerReferencia :referencia="p.destino?.referencia" titulo="Dirección de entrega" class="mt-2" />
          </div>
          <div class="libreta-punteado mt-4 flex items-center justify-between pt-2">
            <p class="font-bold">{{ cuantos(p.llenas.length) }}</p>
            <button type="button" class="min-h-11 px-2 text-sm font-semibold text-marca-700 underline" @click="p.irA('lista')">Cambiar</button>
          </div>
          <ol>
            <li v-for="(i, k) in p.llenas" :key="i.id" class="flex gap-3 py-2">
              <span class="w-5 shrink-0 text-right text-stone-500 tabular-nums">{{ k + 1 }}</span>
              <div class="flex min-w-0 flex-1 flex-col gap-1.5">
                <p class="flex items-start justify-between gap-3"><span class="libreta-escrito min-w-0 break-words">{{ i.texto }}</span><span v-if="i.cantidad" class="libreta-escrito max-w-24 shrink-0 text-right break-words">{{ i.cantidad }}</span></p>
                <DetalleProducto :producto="i" />
              </div>
            </li>
          </ol>
          <div class="libreta-punteado mt-2 flex flex-col gap-2 pt-3 text-sm">
            <p>Si no hay algo: <b>{{ SI_NO_HAY[p.siNoHay].cliente.toLowerCase() }}</b></p>
            <div v-if="limpiarReferencia(p.notas)"><p class="text-stone-500">Notas</p><VerReferencia :referencia="p.notas" titulo="Notas" /></div>
          </div>
          <div class="libreta-punteado mt-3 pt-3">
            <UiSkeleton v-if="p.cotizando" alto="6rem" />
            <div v-else-if="p.errorCotizar" class="flex flex-col gap-3">
              <p class="text-sm text-peligro" role="alert">{{ p.errorCotizar }}</p>
              <UiButton variante="secundario" tamano="md" @click="p.cotizar">Reintentar</UiButton>
            </div>
            <dl v-else-if="p.cotizacion" class="flex flex-col gap-2">
              <div class="flex justify-between gap-3"><dt>Compras</dt><dd>Según la factura</dd></div>
              <div class="flex justify-between gap-3"><dt>Mandado</dt><dd class="font-bold tabular-nums">{{ p.cotizacion.tarifa === null ? 'Por acordar' : dinero(p.cotizacion.tarifa) }}</dd></div>
              <div class="flex flex-wrap justify-between gap-x-3 border-t border-stone-300 pt-2 text-lg font-extrabold"><dt>Pagas</dt><dd class="tabular-nums">{{ total }}</dd></div>
            </dl>
            <template v-if="p.cotizacion">
              <p v-if="p.avisoRecargo && p.cotizacion.tarifa !== null" class="mt-2 text-sm text-stone-600">{{ p.avisoRecargo }}</p>
              <p v-if="p.avisoPrecio" class="mt-3 border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900">{{ p.avisoPrecio }}</p>
              <p v-if="p.avisoNadie" class="mt-2 text-sm text-alerta">{{ p.avisoNadie }}</p>
            </template>
          </div>
        </div>

        <label class="libreta-hoja mt-4 flex cursor-pointer items-start gap-3 p-4 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-marca-600">
          <input v-model="p.pasaTope" type="checkbox" class="sr-only" />
          <span class="flex size-7 shrink-0 items-center justify-center border-2 border-marca-700" aria-hidden="true"><Check v-if="p.pasaTope" class="size-6 text-marca-700" stroke-width="3.5" /></span>
          <span class="min-w-0 flex-1"><b class="block">{{ AVISO_TOPE.titulo }}</b><span class="text-sm text-stone-600">{{ AVISO_TOPE.texto }}</span></span>
        </label>

        <div class="mt-6 px-1">
          <Notas3 titulo="Antes de pedir" :consejos="CONSEJOS_FINAL" />
          <p class="mt-5 text-sm">Cuando un domiciliario acepte, esta cuenta le llega por el chat.</p>
        </div>
      </template>
    </main>

    <div class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-stone-200 bg-white px-4 pt-3">
      <p v-if="p.pasoActual === 'lista'" class="shrink-0 font-bold" aria-live="polite">{{ cuantos(p.llenas.length) }}</p>
      <UiButton v-if="p.pasoActual !== 'revisa'" bloque class="min-w-0 flex-1" :cargando="p.revisando" :deshabilitado="!p.municipio" @click="seguir">{{ p.pasoActual === 'direccion' ? 'Hacer mi lista' : 'Revisar' }}</UiButton>
      <UiButton v-else bloque :cargando="p.enviando" :deshabilitado="!p.cotizacion || !p.solicitud" @click="p.confirmar">Pedir el mandado</UiButton>
    </div>

    <UiBottomSheet v-model="hojaFila" :titulo="`Producto ${numero}`">
      <div v-if="fila" class="libreta flex flex-col gap-4">
        <label class="block text-sm font-semibold">Producto<input v-model="fila.texto" class="libreta-campo" autocomplete="off" maxlength="120" placeholder="Jabón de polvo" /></label>
        <div class="grid grid-cols-2 gap-4">
          <label class="block min-w-0 text-sm font-semibold">Cantidad<input v-model="fila.cantidad" class="libreta-campo" autocomplete="off" maxlength="40" placeholder="2 kg" /></label>
          <label class="block min-w-0 text-sm font-semibold">Lugar (opcional)<input v-model="fila.lugar" class="libreta-campo" autocomplete="off" maxlength="60" placeholder="Ara" /></label>
        </div>
        <div v-if="otrosLugares.length" class="flex flex-wrap gap-2" role="group" aria-label="Lugares que ya usaste">
          <button v-for="l in otrosLugares" :key="l" type="button" class="inline-flex min-h-11 max-w-full items-center gap-1.5 bg-marca-50 px-3 text-sm font-semibold text-marca-700" @click="fila.lugar = l"><Store class="size-4 shrink-0" aria-hidden="true" /><span class="truncate">{{ l }}</span></button>
        </div>
        <Referencia2 v-model="adjuntos" :titulo="nombreDeFila(fila, numero)" :con-texto="false" :con-video="false" :con-foto="!!fila.foto || !p.fotosLlenas" />
        <p class="text-sm text-stone-600">Un audio por producto. Vale con solo el audio, o con una foto y la cantidad.</p>
        <p v-if="p.errorFila(fila)" class="text-sm text-peligro" role="alert">{{ p.errorFila(fila) }}</p>
        <div class="flex gap-3">
          <button type="button" class="flex min-h-13 items-center gap-1.5 px-3 font-semibold text-peligro" @click="p.quitar(fila.id)"><Trash2 class="size-5" aria-hidden="true" /> Quitar</button>
          <UiButton bloque class="flex-1" @click="p.abrir(null)">Listo</UiButton>
        </div>
      </div>
    </UiBottomSheet>
    <HojaEnCurso v-model="p.hojaEnCurso" tema="libreta" />
  </div>
</template>
