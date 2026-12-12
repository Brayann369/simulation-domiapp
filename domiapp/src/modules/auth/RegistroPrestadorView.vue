<script setup lang="ts">
// CU-06 Registrarse como domiciliario y CU-07 como conductor de carga (incluyen CU-03 y CU-08).
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api, mensajeDe } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiInput from '@/design/UiInput.vue'
import UiButton from '@/design/UiButton.vue'
import UiStepper from '@/design/UiStepper.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import { DOCUMENTOS_PRESTADOR, NOMBRE_DOCUMENTO, NOMBRE_VEHICULO, VEHICULOS_POR_TIPO } from '@/domain/config'
import type { TipoDocumento, TipoPrestador, TipoVehiculo } from '@/domain/types'
import {
  cedulaSchema,
  celularSchema,
  correoOpcionalSchema,
  errorDe,
  formatoPlacaEjemplo,
  formatearCelular,
  nombreSchema,
  normalizarPlaca,
  placaValida,
} from '@/domain/rules/validacion'
import { useSesion } from '@/stores/sesion'
import PasoVerificarCelular from './PasoVerificarCelular.vue'
import PoliticaDatos from './PoliticaDatos.vue'
import CasillaOficio from '@/modules/trabajos/CasillaOficio.vue'

const router = useRouter()
const sesion = useSesion()

const PASOS = ['Tipo', 'Datos', 'Código', 'Foto', 'Documentos', 'Vehículo', 'Revisar'] as const
const paso = ref(0)
const tipo = ref<TipoPrestador | null>(null)
const datos = reactive({ nombre: '', cedula: '', celular: '', correo: '' })
const foto = ref<string>()
const documentos = reactive<Partial<Record<TipoDocumento, string>>>({})
const vehiculo = reactive({ tipo: '' as TipoVehiculo | '', placa: '', marca: '', color: '' })
const acepta = ref(false)
/** V9 (CU-72, decisión 2): al terminar, sigue a registrar sus oficios mientras lo revisan. */
const conOficio = ref(false)
const errores = ref<Record<string, string | null>>({})
const cargando = ref(false)
const errorEnvio = ref<string | null>(null)
const yaExiste = ref(false)

const vehiculosPermitidos = computed(() => (tipo.value ? VEHICULOS_POR_TIPO[tipo.value] : []))
const AYUDA_DOC: Record<TipoDocumento, string> = {
  cedula: 'Por el frente, que se lean bien los datos',
  licencia: 'Vigente y de la categoría de tu vehículo',
  soat: 'Al día',
  tecnomecanica: 'Al día, si tu vehículo la necesita',
  tarjeta_propiedad: 'La del vehículo con el que vas a trabajar',
}

function elegirTipo(t: TipoPrestador) {
  tipo.value = t
  if (vehiculo.tipo && !VEHICULOS_POR_TIPO[t].includes(vehiculo.tipo as never)) vehiculo.tipo = ''
  paso.value = 1
}

async function validarDatos() {
  errores.value = {
    nombre: errorDe(nombreSchema, datos.nombre),
    cedula: errorDe(cedulaSchema, datos.cedula),
    celular: errorDe(celularSchema, datos.celular),
    correo: errorDe(correoOpcionalSchema, datos.correo),
  }
  if (Object.values(errores.value).some(Boolean)) return
  cargando.value = true
  try {
    const { existe } = await api.auth.existeCelular(datos.celular)
    if (existe) yaExiste.value = true
    else paso.value = 2
  } finally {
    cargando.value = false
  }
}

function validarFoto() {
  errores.value = { foto: foto.value ? null : 'Necesitamos una foto de tu cara para que el cliente te reconozca' }
  if (!errores.value.foto) paso.value = 4
}

function validarDocumentos() {
  errores.value = Object.fromEntries(DOCUMENTOS_PRESTADOR.map((d) => [d, documentos[d] ? null : 'Falta esta foto']))
  if (!Object.values(errores.value).some(Boolean)) paso.value = 5
}

function validarVehiculo() {
  errores.value = {
    tipoVehiculo: vehiculo.tipo ? null : 'Elige el tipo de vehículo',
    placa: vehiculo.tipo && !placaValida(vehiculo.tipo, vehiculo.placa) ? `Escribe la placa así: ${formatoPlacaEjemplo(vehiculo.tipo)}` : null,
    marca: vehiculo.marca.trim() ? null : 'Escribe la marca y la referencia',
    color: vehiculo.color.trim() ? null : 'Escribe el color',
  }
  if (!Object.values(errores.value).some(Boolean)) paso.value = 6
}

async function enviar() {
  if (!tipo.value || !vehiculo.tipo || !foto.value) return
  cargando.value = true
  errorEnvio.value = null
  try {
    await api.auth.registrarPrestador({
      tipo: tipo.value,
      ...datos,
      foto: foto.value,
      vehiculo: { tipo: vehiculo.tipo, placa: vehiculo.placa, marca: vehiculo.marca, color: vehiculo.color },
      documentos: DOCUMENTOS_PRESTADOR.map((t) => ({ tipo: t, foto: documentos[t]! })),
    })
    await sesion.refrescar()
    if (conOficio.value) await router.replace({ name: 'trabajos-oficios', query: { siguiente: '/p/pendiente' } })
    else await router.replace({ name: 'p-pendiente' })
  } catch (e) {
    errorEnvio.value = mensajeDe(e)
  } finally {
    cargando.value = false
  }
}

function atras() {
  if (paso.value === 0) router.back()
  else paso.value = paso.value === 3 ? 1 : paso.value - 1 // no se vuelve al código ya verificado
}
</script>

<template>
  <UiTopBar titulo="" transparente>
    <template #derecha>
      <button class="px-3 text-sm font-semibold text-stone-500" @click="atras">{{ paso === 0 ? 'Cancelar' : 'Atrás' }}</button>
    </template>
  </UiTopBar>
  <main class="pb-seguro px-5 pb-8">
    <UiStepper :total="PASOS.length" :actual="paso" />
    <p class="mt-2 mb-5 text-xs font-medium text-stone-500">Paso {{ paso + 1 }} de {{ PASOS.length }} · {{ PASOS[paso] }}</p>

    <!-- 0. Tipo de prestador -->
    <section v-if="paso === 0" class="flex flex-col gap-4">
      <h1 class="text-3xl font-extrabold">¿Cómo quieres trabajar?</h1>
      <button class="tarjeta p-5 text-left ring-2" :class="tipo === 'domiciliario' ? 'ring-marca-400' : 'ring-transparent'" @click="elegirTipo('domiciliario')">
        <p class="text-3xl">🏍️</p>
        <p class="mt-2 text-lg font-bold">Domiciliario</p>
        <p class="text-sm text-stone-500">Llevas personas, recoges pedidos y haces mandados en moto, carro o motocarro.</p>
        <ul class="mt-3 list-disc space-y-0.5 pl-5 text-sm text-stone-600">
          <li>Turnos de mínimo 3 horas</li>
          <li>Puedes rechazar 2 servicios al día sin retardo</li>
        </ul>
      </button>
      <button class="tarjeta p-5 text-left ring-2" :class="tipo === 'conductor_carga' ? 'ring-marca-400' : 'ring-transparent'" @click="elegirTipo('conductor_carga')">
        <p class="text-3xl">🚚</p>
        <p class="mt-2 text-lg font-bold">Conductor de carga</p>
        <p class="text-sm text-stone-500">Solo haces acarreos con un vehículo de carga.</p>
        <ul class="mt-3 list-disc space-y-0.5 pl-5 text-sm text-stone-600">
          <li>Te activas cuando quieras, sin turno mínimo</li>
          <li>Precio acordado con el cliente por chat</li>
        </ul>
      </button>
      <p class="text-center text-xs text-stone-500">En los dos casos pagas una comisión diaria (rodamiento) después de los dos meses gratis.</p>
    </section>

    <!-- 1. Datos -->
    <form v-else-if="paso === 1" class="flex flex-col gap-5" @submit.prevent="validarDatos">
      <h1 class="text-3xl font-extrabold">Tus datos</h1>
      <UiInput v-model="datos.nombre" etiqueta="Nombre completo" autocomplete="name" :error="errores.nombre" />
      <UiInput v-model="datos.cedula" etiqueta="Número de cédula" inputmode="numeric" :maxlength="13" :error="errores.cedula" />
      <UiInput v-model="datos.celular" etiqueta="Celular" prefijo="+57" inputmode="tel" :maxlength="12" :error="errores.celular" ayuda="Solo podrás tener la sesión abierta en este celular." />
      <UiInput v-model="datos.correo" etiqueta="Correo (opcional)" tipo="email" inputmode="email" :error="errores.correo" />
      <UiButton bloque tipo="submit" :cargando="cargando">Continuar</UiButton>
    </form>

    <!-- 2. Código -->
    <PasoVerificarCelular v-else-if="paso === 2" :celular="datos.celular" @verificado="paso = 3" @cambiar-numero="paso = 1" />

    <!-- 3. Foto -->
    <section v-else-if="paso === 3" class="flex flex-col gap-5">
      <h1 class="text-3xl font-extrabold">Tu foto de perfil</h1>
      <p class="text-stone-500">El cliente la ve cuando aceptas un servicio. Sin gafas oscuras ni gorra, con buena luz.</p>
      <UiPhotoPicker v-model="foto" etiqueta="Foto de perfil" lente="frontal" redonda :error="errores.foto" />
      <UiButton bloque @click="validarFoto">Continuar</UiButton>
    </section>

    <!-- 4. Documentos (CU-08) -->
    <section v-else-if="paso === 4" class="flex flex-col gap-5">
      <h1 class="text-3xl font-extrabold">Tus documentos</h1>
      <p class="text-stone-500">El equipo de DomiApp los revisa a mano antes de aprobar tu cuenta.</p>
      <UiPhotoPicker v-for="d in DOCUMENTOS_PRESTADOR" :key="d" v-model="documentos[d]" :etiqueta="NOMBRE_DOCUMENTO[d]!" :ayuda="AYUDA_DOC[d]" :error="errores[d]" />
      <UiButton bloque @click="validarDocumentos">Continuar</UiButton>
    </section>

    <!-- 5. Vehículo (CU-08) -->
    <section v-else-if="paso === 5" class="flex flex-col gap-5">
      <h1 class="text-3xl font-extrabold">Tu vehículo</h1>
      <div>
        <p class="mb-2 text-sm font-medium text-stone-700">Tipo de vehículo</p>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="v in vehiculosPermitidos"
            :key="v"
            class="rounded-2xl px-2 py-3 text-sm font-semibold ring-2"
            :class="vehiculo.tipo === v ? 'bg-marca-50 text-marca-700 ring-marca-400' : 'bg-stone-100 ring-transparent'"
            @click="vehiculo.tipo = v"
          >
            {{ NOMBRE_VEHICULO[v] }}
          </button>
        </div>
        <p v-if="errores.tipoVehiculo" class="mt-1.5 text-sm text-peligro">{{ errores.tipoVehiculo }}</p>
      </div>
      <UiInput
        :model-value="vehiculo.placa"
        etiqueta="Placa"
        :placeholder="vehiculo.tipo ? formatoPlacaEjemplo(vehiculo.tipo) : 'ABC123'"
        :maxlength="7"
        :error="errores.placa"
        @update:model-value="vehiculo.placa = normalizarPlaca($event)"
      />
      <UiInput v-model="vehiculo.marca" etiqueta="Marca y referencia" placeholder="Ej. Honda CB 125" :error="errores.marca" />
      <UiInput v-model="vehiculo.color" etiqueta="Color" placeholder="Ej. Rojo" :error="errores.color" />
      <UiButton bloque @click="validarVehiculo">Continuar</UiButton>
    </section>

    <!-- 6. Revisar y enviar -->
    <section v-else class="flex flex-col gap-5">
      <h1 class="text-3xl font-extrabold">Revisa y envía</h1>
      <div class="tarjeta divide-y divide-stone-100">
        <div class="flex items-center gap-3 p-4">
          <img :src="foto" alt="Tu foto" class="size-14 rounded-full object-cover" />
          <div>
            <p class="font-bold">{{ datos.nombre }}</p>
            <p class="text-sm text-stone-500">{{ tipo === 'domiciliario' ? 'Domiciliario' : 'Conductor de carga' }} · CC {{ datos.cedula }}</p>
            <p class="text-sm text-stone-500">{{ formatearCelular(datos.celular) }}</p>
          </div>
        </div>
        <div class="p-4">
          <p class="text-sm text-stone-500">Vehículo</p>
          <p class="font-semibold">{{ vehiculo.tipo && NOMBRE_VEHICULO[vehiculo.tipo] }} · {{ vehiculo.placa }} · {{ vehiculo.marca }} · {{ vehiculo.color }}</p>
        </div>
        <div class="p-4">
          <p class="mb-2 text-sm text-stone-500">Documentos</p>
          <div class="grid grid-cols-5 gap-2">
            <img v-for="d in DOCUMENTOS_PRESTADOR" :key="d" :src="documentos[d]" :alt="NOMBRE_DOCUMENTO[d]" class="aspect-square rounded-lg object-cover" />
          </div>
        </div>
      </div>
      <PoliticaDatos v-model="acepta" />
      <CasillaOficio v-model="conOficio" />
      <p v-if="errorEnvio" class="text-sm text-peligro" role="alert">{{ errorEnvio }}</p>
      <UiButton bloque :deshabilitado="!acepta" :cargando="cargando" @click="enviar">Enviar a revisión</UiButton>
    </section>
  </main>

  <UiBottomSheet v-model="yaExiste" titulo="Ese celular ya tiene cuenta">
    <p class="text-stone-600">Ya hay una cuenta con este número. Inicia sesión para continuar.</p>
    <UiButton bloque class="mt-5" @click="router.replace({ name: 'entrar' })">Iniciar sesión</UiButton>
  </UiBottomSheet>
</template>
