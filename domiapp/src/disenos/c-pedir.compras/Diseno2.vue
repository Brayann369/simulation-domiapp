<script setup lang="ts">
// "Mandado de compras", Diseño 2: el estilo de hoy. "Dónde comprar" y la forma de pago se cambian por consejos, y
// cada producto tiene cantidad, lugar, foto y audio. La lógica está en usePedirCompras.ts (la comparte con el 3).
import { Check, ChevronLeft, Info, Plus } from 'lucide-vue-next'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import UiMap from '@/design/UiMap.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiStepper from '@/design/UiStepper.vue'
import { dinero } from '@/domain/formato'
import { SI_NO_HAY } from '@/domain/rules/compras'
import { limpiarReferencia } from '@/domain/rules/llevarme'
import DetalleProducto from '@/modules/compartido/DetalleProducto.vue'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import Direccion2 from '../comun/Direccion2.vue'
import HojaEnCurso from '../comun/HojaEnCurso.vue'
import Referencia2 from '../comun/Referencia2.vue'
import Consejos2 from './Consejos2.vue'
import Producto2 from './Producto2.vue'
import { AVISO_DIRECCION, AVISO_TOPE, CONSEJOS_FINAL, CONSEJOS_INICIO, cuantos, OPCIONES_SI_NO_HAY, usePedirCompras } from './usePedirCompras'

const p = usePedirCompras({ conFilaInicial: true })
const TITULOS = { direccion: '¿A dónde lo llevamos?', lista: 'Mi lista', revisa: 'Revisa y confirma' }
</script>

<template>
  <header class="pt-seguro sticky top-0 z-20 border-b border-stone-100 bg-white/95 backdrop-blur">
    <div class="flex h-14 items-center gap-1 px-2">
      <button class="flex size-11 items-center justify-center rounded-full active:bg-stone-100" aria-label="Volver" @click="p.atras"><ChevronLeft class="size-6" /></button>
      <h1 class="flex-1 truncate text-lg font-bold">Mandado de compras</h1>
    </div>
    <div class="px-4 pb-3"><UiStepper :total="p.pasos.length" :actual="p.paso" /></div>
  </header>

  <main class="flex flex-col gap-4 px-4 pt-4 pb-32">
    <h2 class="text-xl font-extrabold">{{ TITULOS[p.pasoActual] }}</h2>

    <!-- ===== Dirección ===== -->
    <template v-if="p.pasoActual === 'direccion'">
      <Direccion2
        v-if="p.municipio"
        v-model="p.destino"
        v-model:texto="p.textoDestino"
        etiqueta="Dirección de entrega"
        marca="destino"
        :municipio="p.municipio"
        :guardadas="p.sesion.cliente?.direcciones ?? []"
        :error="p.errorDireccion"
        :aviso="AVISO_DIRECCION"
        :con-video="false"
        :data-con-error="p.errorDireccion ? '' : undefined"
      />
      <UiSkeleton v-else alto="5rem" />
      <Consejos2 titulo="Para que tu compra salga bien" :consejos="CONSEJOS_INICIO" />
    </template>

    <!-- ===== Lista ===== -->
    <template v-else-if="p.pasoActual === 'lista'">
      <ul class="flex flex-col gap-3">
        <Producto2
          v-for="(f, i) in p.filas"
          :key="f.id"
          v-model="p.filas[i]!"
          :numero="i + 1"
          :abierta="p.abierta === f.id"
          :error="p.errorFila(f)"
          :lugares="p.lugares"
          :fotos-llenas="p.fotosLlenas"
          :unica="p.filas.length === 1"
          @abrir="p.abrir(f.id)"
          @quitar="p.quitar(f.id)"
        />
      </ul>
      <p v-if="p.errorLista" class="text-sm text-peligro" role="alert" data-con-error>{{ p.errorLista }}</p>
      <UiButton bloque variante="secundario" @click="p.agregar()"><Plus class="size-5" aria-hidden="true" /> Agregar otro producto</UiButton>
      <p v-if="p.avisoRecargo" class="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900" role="status">{{ p.avisoRecargo }}</p>

      <fieldset>
        <legend class="mb-2 text-sm font-medium text-stone-700">¿Y si no hay algo?</legend>
        <div class="tarjeta divide-y divide-stone-100">
          <label v-for="o in OPCIONES_SI_NO_HAY" :key="o.id" class="flex min-h-13 cursor-pointer items-center gap-3 px-3 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-marca-400">
            <input v-model="p.siNoHay" type="radio" name="si-no-hay" :value="o.id" class="sr-only" />
            <component :is="o.icono" class="size-5 shrink-0 text-marca-500" aria-hidden="true" />
            <span class="flex-1" :class="p.siNoHay === o.id && 'font-bold'">{{ o.titulo }}</span>
            <span class="flex size-6 items-center justify-center rounded-full ring-1" :class="p.siNoHay === o.id ? 'bg-marca-500 text-white ring-marca-500' : 'ring-stone-300'" aria-hidden="true"><Check v-if="p.siNoHay === o.id" class="size-4" /></span>
          </label>
        </div>
      </fieldset>

      <section class="flex flex-col gap-2" aria-label="Notas">
        <Referencia2 v-model="p.notas" titulo="Notas" etiqueta-texto="Notas (opcional)" ejemplo="Escríbelas o grábalas. Ej. Que los tomates estén maduros" :con-foto="false" :con-video="false" />
      </section>
    </template>

    <!-- ===== Revisa ===== -->
    <template v-else>
      <div class="tarjeta overflow-hidden">
        <div v-if="p.destino && !p.destino.sinPunto" class="h-36"><UiMap :centro="p.destino.punto" :marcadores="[{ id: 'b', punto: p.destino.punto, tipo: 'destino', titulo: 'Entrega' }]" :zoom="16" /></div>
        <div class="flex flex-col gap-2 p-4 text-sm">
          <p class="text-stone-500">Lo llevamos a</p>
          <p class="text-base font-semibold break-words">{{ p.destino?.texto }}<template v-if="p.destino?.sinPunto"> (no está en el mapa)</template></p>
          <VerReferencia :referencia="p.destino?.referencia" titulo="Dirección de entrega" />
        </div>
      </div>

      <section class="tarjeta p-4" aria-labelledby="titulo-lista">
        <div class="flex items-center justify-between gap-2">
          <h3 id="titulo-lista" class="font-bold">{{ cuantos(p.llenas.length) }}</h3>
          <button type="button" class="-my-2 min-h-11 px-2 text-sm font-semibold text-marca-700" @click="p.irA('lista')">Cambiar</button>
        </div>
        <ol class="divide-y divide-stone-100">
          <li v-for="(i, k) in p.llenas" :key="i.id" class="flex gap-3 py-3">
            <span class="w-5 shrink-0 text-right font-bold text-stone-400 tabular-nums">{{ k + 1 }}</span>
            <div class="flex min-w-0 flex-1 flex-col gap-1.5">
              <p class="font-semibold break-words">{{ i.texto }}</p>
              <DetalleProducto :producto="i" con-cantidad />
            </div>
          </li>
        </ol>
        <div class="flex flex-col gap-2 border-t border-stone-100 pt-3 text-sm">
          <p>Si no hay algo: <b>{{ SI_NO_HAY[p.siNoHay].cliente.toLowerCase() }}</b></p>
          <div v-if="limpiarReferencia(p.notas)"><p class="text-stone-500">Notas</p><VerReferencia :referencia="p.notas" titulo="Notas" /></div>
        </div>
      </section>

      <UiSkeleton v-if="p.cotizando" alto="6rem" />
      <div v-else-if="p.errorCotizar" class="tarjeta flex flex-col gap-3 p-4">
        <p class="text-sm text-peligro" role="alert">{{ p.errorCotizar }}</p>
        <UiButton variante="secundario" tamano="md" @click="p.cotizar">Reintentar</UiButton>
      </div>
      <div v-else-if="p.cotizacion" class="tarjeta flex flex-col gap-3 p-4">
        <div class="flex items-end justify-between gap-3">
          <div>
            <p class="text-sm text-stone-500">Precio del mandado</p>
            <p class="text-3xl font-extrabold">{{ p.cotizacion.tarifa === null ? 'Por acordar' : dinero(p.cotizacion.tarifa) }}</p>
          </div>
          <UiBadge v-if="p.cotizacion.fueraDelPueblo" tono="alerta">Fuera del pueblo</UiBadge>
        </div>
        <p class="text-sm text-stone-600">Las compras se pagan aparte, según la factura.</p>
        <p v-if="p.avisoRecargo && p.cotizacion.tarifa !== null" class="text-sm text-stone-600">{{ p.avisoRecargo }}</p>
        <p v-if="p.avisoPrecio" class="rounded-xl p-3 text-sm" :class="p.cotizacion.tarifaBase ? 'bg-sky-50 text-sky-800' : 'bg-amber-50 text-amber-800'">{{ p.avisoPrecio }}</p>
        <p v-if="p.avisoNadie" class="text-sm text-alerta">{{ p.avisoNadie }}</p>
      </div>

      <label class="tarjeta flex cursor-pointer items-start gap-3 p-4 ring-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-marca-400" :class="p.pasaTope ? 'ring-marca-500' : 'ring-transparent'">
        <input v-model="p.pasaTope" type="checkbox" class="sr-only" />
        <span class="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md ring-1" :class="p.pasaTope ? 'bg-marca-500 text-white ring-marca-500' : 'ring-stone-300'" aria-hidden="true"><Check v-if="p.pasaTope" class="size-4" /></span>
        <span class="min-w-0 flex-1"><b class="block">{{ AVISO_TOPE.titulo }}</b><span class="text-sm text-stone-600">{{ AVISO_TOPE.texto }}</span></span>
      </label>

      <Consejos2 titulo="Antes de pedir" :consejos="CONSEJOS_FINAL" />
      <p class="flex gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-800"><Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> Cuando un domiciliario acepte, este resumen le llega por el chat.</p>
    </template>
  </main>

  <div class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white px-4 pt-3">
    <UiButton v-if="p.pasoActual !== 'revisa'" bloque :cargando="p.revisando" :deshabilitado="!p.municipio" @click="p.siguiente">{{ p.pasoActual === 'direccion' ? 'Hacer mi lista' : 'Revisar mi lista' }}</UiButton>
    <UiButton v-else bloque :cargando="p.enviando" :deshabilitado="!p.cotizacion || !p.solicitud" @click="p.confirmar">Confirmar pedido</UiButton>
  </div>

  <HojaEnCurso v-model="p.hojaEnCurso" />
</template>
