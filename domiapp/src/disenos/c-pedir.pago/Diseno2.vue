<script setup lang="ts">
// "Pago o consignación", Diseño 2: dirección de pago opcional con referencias y atajos, respuestas rápidas
// de qué se paga, foto o audio del recibo, valor opcional y perfil de cada responsable antes de elegirlo.
// La lógica está en usePedirPago.ts.
import { Check, ChevronLeft, Info, TriangleAlert, Users } from 'lucide-vue-next'
import UiAvatar from '@/design/UiAvatar.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import UiMap from '@/design/UiMap.vue'
import UiRating from '@/design/UiRating.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiStepper from '@/design/UiStepper.vue'
import { CONFIG } from '@/domain/config'
import { dinero } from '@/domain/formato'
import { RAPIDAS_PAGO } from '@/domain/rules/pago'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import Direccion2 from '../comun/Direccion2.vue'
import HojaEnCurso from '../comun/HojaEnCurso.vue'
import Referencia2 from '../comun/Referencia2.vue'
import SinVerificar from '../comun/SinVerificar.vue'
import ElegirResponsable2 from './ElegirResponsable2.vue'
import { AVISO_DIRECCION, ETIQUETAS, usePedirPago } from './usePedirPago'

const p = usePedirPago()
const TITULOS = { lugares: '¿De dónde a dónde?', que: '¿Qué pagamos?', responsable: 'Elige tu domiciliario', revisa: 'Revisa y confirma' }
const AVISO = 'flex gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-800'
const minimo = String(CONFIG.responsableCalificacionMinima).replace('.', ',')
</script>

<template>
  <header class="pt-seguro sticky top-0 z-20 border-b border-stone-100 bg-white/95 backdrop-blur">
    <div class="flex h-14 items-center gap-1 px-2">
      <button class="flex size-11 items-center justify-center rounded-full active:bg-stone-100" aria-label="Volver" @click="p.atras"><ChevronLeft class="size-6" /></button>
      <h1 class="flex-1 truncate text-lg font-bold">Pago o consignación</h1>
    </div>
    <div v-if="!p.faltaVerificar" class="px-4 pb-3"><UiStepper :total="p.pasos.length" :actual="p.paso" /></div>
  </header>

  <SinVerificar v-if="p.faltaVerificar" para="pagos" />

  <main v-else class="flex flex-col gap-4 px-4 pt-4 pb-32">
    <h2 class="text-xl font-extrabold">{{ TITULOS[p.pasoActual] }}</h2>

    <!-- ===== Lugares ===== -->
    <template v-if="p.pasoActual === 'lugares'">
      <template v-if="p.municipio">
        <Direccion2 v-model="p.origen" v-model:texto="p.textoOrigen" :etiqueta="ETIQUETAS.origen" marca="origen" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.origen" :aviso="AVISO_DIRECCION" :con-video="false" :data-error-lugar="p.errores.origen ? '' : undefined" />
        <Direccion2 v-model="p.destino" v-model:texto="p.textoDestino" :etiqueta="ETIQUETAS.destino" marca="destino" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.destino" :aviso="AVISO_DIRECCION" :con-video="false" :data-error-lugar="p.errores.destino ? '' : undefined" />
        <p v-if="!p.destino" :class="AVISO">
          <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Si no sabes dónde se paga, déjalo vacío: el domiciliario paga donde le quede más cerca.
        </p>
      </template>
      <template v-else>
        <UiSkeleton alto="5rem" />
        <UiSkeleton alto="5rem" />
      </template>
    </template>

    <!-- ===== Qué pagamos ===== -->
    <template v-else-if="p.pasoActual === 'que'">
      <div class="flex flex-col gap-2" :data-error-lugar="p.errores.que ? '' : undefined">
        <div class="flex flex-wrap gap-2" role="group" aria-label="Respuestas rápidas">
          <button
            v-for="r in RAPIDAS_PAGO"
            :key="r"
            type="button"
            class="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium ring-1"
            :class="p.tieneRapida(r) ? 'bg-marca-500 text-white ring-marca-500' : 'bg-white text-stone-700 ring-stone-200 active:bg-stone-100'"
            :aria-pressed="p.tieneRapida(r)"
            @click="p.tocarRapida(r)"
          >
            <Check v-if="p.tieneRapida(r)" class="size-4" aria-hidden="true" />{{ r }}
          </button>
        </div>
        <UiInput v-model="p.que" etiqueta="Qué hay que pagar" placeholder="Toca una opción o escríbelo" :maxlength="p.MAXIMO_QUE" autocomplete="off" :error="p.errores.que" />
      </div>
      <div class="flex flex-col gap-2">
        <p class="text-sm font-medium text-stone-700">Foto o audio del recibo (opcional)</p>
        <p class="-mt-1 text-sm text-stone-500">La factura, o el número de cuenta o convenio. Solo lo ve el domiciliario que acepte.</p>
        <Referencia2 v-model="p.recibo" titulo="El recibo" etiqueta-texto="Datos del pago (opcional)" ejemplo="Ej. Convenio 1234, cuenta de ahorros a nombre de…" :con-video="false" />
      </div>
      <div class="flex flex-col gap-2">
        <UiInput v-model="p.valorTexto" etiqueta="Valor (opcional)" prefijo="$" inputmode="numeric" placeholder="Si no lo sabes, lo acuerdan en persona" autocomplete="off" />
        <p v-if="p.valorAlto" class="flex gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200" role="status">
          <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Pasa de {{ p.VALOR_ALTO }}: es bastante plata. Acuerda con el domiciliario cómo la va a cuidar.
        </p>
      </div>
      <UiInput v-model="p.notas" etiqueta="Notas para el domiciliario (opcional)" placeholder="Ej. Pedir el recibo con sello, llamar al llegar" multilinea :maxlength="200" />
    </template>

    <!-- ===== Responsable (CU-47) ===== -->
    <template v-else-if="p.pasoActual === 'responsable'">
      <p class="-mt-2 text-sm text-stone-600">Manejará tu dinero: solo te mostramos domiciliarios responsables en turno, con {{ minimo }} ★ o más.</p>
      <ElegirResponsable2 v-if="p.origen" v-model="p.responsable" :origen="p.origen.punto" />
    </template>

    <!-- ===== Revisa ===== -->
    <template v-else>
      <div class="tarjeta overflow-hidden">
        <div v-if="p.marcadores.length" class="h-40"><UiMap :centro="p.marcadores[0]!.punto" :marcadores="p.marcadores" :ruta="p.ruta" encuadrar /></div>
        <dl class="flex flex-col gap-4 p-4 text-sm">
          <div class="flex gap-2">
            <dt class="font-bold text-green-700">A</dt>
            <dd class="flex min-w-0 flex-1 flex-col gap-2 break-words">
              <span><span class="text-stone-500">Recogemos el dinero en</span> {{ p.origen?.texto }}<template v-if="p.origen?.sinPunto"> (no está en el mapa)</template></span>
              <VerReferencia :referencia="p.origen?.referencia" titulo="Dónde recoger el dinero" />
            </dd>
          </div>
          <div class="flex gap-2">
            <dt class="font-bold text-red-700">B</dt>
            <dd class="flex min-w-0 flex-1 flex-col gap-2 break-words">
              <span v-if="p.destino"><span class="text-stone-500">Paga en</span> {{ p.destino.texto }}<template v-if="p.destino.sinPunto"> (no está en el mapa)</template></span>
              <span v-else>Paga donde le quede más cerca</span>
              <VerReferencia :referencia="p.destino?.referencia" titulo="Dónde pagar" />
            </dd>
          </div>
          <div class="flex gap-2">
            <dt aria-label="Qué se paga">🧾</dt>
            <dd class="flex min-w-0 flex-1 flex-col gap-2 break-words">
              <b>{{ p.que.trim() || 'Lo que dice el recibo' }}</b>
              <span>Valor: <b>{{ p.valor > 0 ? dinero(p.valor) : 'lo acuerdan en persona' }}</b></span>
              <span v-if="p.notas.trim()" class="whitespace-pre-line text-stone-600">{{ p.notas }}</span>
              <VerReferencia :referencia="p.recibo" titulo="El recibo" />
            </dd>
          </div>
          <div v-if="p.responsable" class="flex items-center gap-3 rounded-2xl bg-stone-50 p-2">
            <dt class="sr-only">Domiciliario</dt>
            <UiAvatar :nombre="p.responsable.nombre" :foto="p.responsable.foto" :tamano="44" />
            <dd class="min-w-0 flex-1">
              <b class="block truncate">{{ p.responsable.nombre }}</b>
              <UiRating :valor="p.responsable.calificacion" />
            </dd>
            <button type="button" class="min-h-11 px-2 text-sm font-semibold text-marca-700" @click="p.paso = p.pasos.indexOf('responsable')">Cambiar</button>
          </div>
        </dl>
      </div>

      <UiSkeleton v-if="p.cotizando" alto="6rem" />
      <div v-else-if="p.errorCotizar" class="tarjeta flex flex-col gap-3 p-4">
        <p class="text-sm text-peligro" role="alert">{{ p.errorCotizar }}</p>
        <UiButton variante="secundario" tamano="md" @click="p.cotizar">Reintentar</UiButton>
      </div>
      <div v-else-if="p.cotizacion" class="tarjeta flex flex-col gap-3 p-4">
        <div class="flex items-end justify-between gap-3">
          <div>
            <p class="text-sm text-stone-500">{{ p.cotizacion.tarifaBase ? 'Tarifa base' : 'Tarifa del servicio' }}</p>
            <p class="text-3xl font-extrabold">{{ p.cotizacion.tarifa === null ? 'Por acordar' : dinero(p.cotizacion.tarifa) }}</p>
          </div>
          <UiBadge v-if="p.cotizacion.fueraDelPueblo" tono="alerta">Fuera del pueblo</UiBadge>
        </div>
        <p v-if="p.avisoPrecio" class="rounded-xl p-3 text-sm" :class="p.cotizacion.tarifaBase ? 'bg-sky-50 text-sky-800' : 'bg-amber-50 text-amber-800'">{{ p.avisoPrecio }}</p>
        <p class="flex items-center gap-2 text-sm text-stone-600"><Users class="size-4 shrink-0" aria-hidden="true" />Solo se le ofrece a {{ p.responsable?.nombre ?? 'quien elegiste' }}.</p>
      </div>
      <p class="px-1 text-sm text-stone-600">El servicio se le paga directo al domiciliario, en efectivo o por transferencia. DomiApp no recibe este dinero.</p>
      <p :class="AVISO"><Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> Cuando acepte, este resumen y la foto o el audio del recibo le llegan por el chat.</p>
    </template>
  </main>

  <div v-if="!p.faltaVerificar" class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white px-4 pt-3">
    <UiButton v-if="p.pasoActual !== 'revisa'" bloque :cargando="p.revisando" :deshabilitado="!p.municipio || (p.pasoActual === 'responsable' && !p.responsable)" @click="p.siguiente">
      {{ p.pasoActual === 'responsable' && p.responsable ? `Continuar con ${p.responsable.nombre}` : 'Continuar' }}
    </UiButton>
    <UiButton v-else bloque :cargando="p.enviando" :deshabilitado="!p.cotizacion || !p.solicitud" @click="p.confirmar">Pedir pago</UiButton>
  </div>

  <HojaEnCurso v-model="p.hojaEnCurso" />
</template>
