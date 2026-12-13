<script setup lang="ts">
// V10, La Plaza, Fase 5 (CU-102): en qué va "Pedir que me lo traigan" y lo que toca hacer. El vendedor
// confirma dónde se recoge (o dice que no); el comprador pide el domicilio con la pantalla de siempre.
// RN-88: el comprador nunca ve la dirección; el vendedor ve la suya.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Bike, CircleCheck, Clock, PackageCheck, PackageX } from 'lucide-vue-next'
import { api, type LugarServicio, type RecogidaPlazaVista } from '@/api'
import UiAddressPicker from '@/design/UiAddressPicker.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import { useAccion } from '@/composables/useAccion'
import { useDatos } from '@/composables/useDatos'
import { esCliente } from '@/domain/types'
import { useSesion } from '@/stores/sesion'

const props = defineProps<{ r: RecogidaPlazaVista }>()
const emit = defineEmits<{ cambio: [] }>()
const router = useRouter()
const sesion = useSesion()

const estado = computed(() => {
  const r = props.r
  if (r.estado === 'rechazada')
    return { icono: PackageX, clase: 'bg-stone-100 text-stone-700', texto: r.soyVendedor ? 'Dijiste que no puedes entregarlo a domicilio.' : `${r.otro} no puede entregarlo a domicilio.` }
  if (r.estado === 'esperando_vendedor')
    return r.soyVendedor
      ? { icono: Clock, clase: 'bg-amber-50 text-amber-900', texto: `${r.otro} quiere que se lo lleven. Confirma dónde se recoge: tu dirección solo la verá el domiciliario.` }
      : { icono: Clock, clase: 'bg-amber-50 text-amber-900', texto: `Le pediste a ${r.otro} que te lo envíe. Te avisamos cuando confirme dónde se recoge.` }
  if (r.servicioId)
    return { icono: Bike, clase: 'bg-marca-50 text-marca-900', texto: r.soyVendedor ? `${r.otro} pidió el domicilio. El código de recogida está en la conversación.` : 'Ya pediste el domicilio.' }
  return r.soyVendedor
    ? { icono: CircleCheck, clase: 'bg-emerald-50 text-emerald-900', texto: `Confirmaste la recogida. Falta que ${r.otro} pida el domicilio.` }
    : { icono: PackageCheck, clase: 'bg-emerald-50 text-emerald-900', texto: `${r.otro} confirmó la recogida. Ya puedes pedir el domicilio.` }
})

function pedirDomicilio() {
  void router.push({ name: 'c-pedir', params: { tipo: 'paquete' }, query: { plaza: props.r.id } })
}

// ---------- el vendedor responde ----------
const hojaConfirmar = ref(false)
const hojaNo = ref(false)
const direccion = ref<LugarServicio | null>(null)
const motivo = ref('')
const accion = useAccion()
const { datos: municipios } = useDatos(() => api.geo.municipios())
const municipio = computed(() => municipios.value?.find((m) => m.id === sesion.usuario?.municipioId) ?? municipios.value?.[0])
const guardadas = computed(() => (sesion.usuario && esCliente(sesion.usuario) ? sesion.usuario.direcciones : []))

async function confirmar() {
  if (!direccion.value) return
  const ok = await accion.ejecutar(() => api.plaza.responderRecogida(props.r.id, true, direccion.value!), { exito: 'Listo, le avisamos', toastError: true })
  if (ok) {
    hojaConfirmar.value = false
    emit('cambio')
  }
}
async function rechazar() {
  const ok = await accion.ejecutar(() => api.plaza.responderRecogida(props.r.id, false, undefined, motivo.value.trim() || undefined), { toastError: true })
  if (ok) {
    hojaNo.value = false
    emit('cambio')
  }
}
</script>

<template>
  <div class="flex flex-col gap-2 rounded-2xl p-3" :class="estado.clase" role="status">
    <p class="flex items-start gap-2 text-sm">
      <component :is="estado.icono" class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <span>
        {{ estado.texto }}
        <template v-if="r.motivoRechazo"><br />Motivo: {{ r.motivoRechazo }}</template>
        <template v-if="r.soyVendedor && r.origen && r.estado === 'confirmada'"><br />Se recoge en: <span class="font-semibold">{{ r.origen.texto }}</span></template>
      </span>
    </p>
    <template v-if="r.soyVendedor && r.estado === 'esperando_vendedor'">
      <UiButton bloque tamano="sm" @click="hojaConfirmar = true">Confirmar la recogida</UiButton>
      <UiButton bloque tamano="sm" variante="fantasma" @click="hojaNo = true">No puedo enviarlo</UiButton>
    </template>
    <UiButton v-else-if="r.puedePedirDomicilio && sesion.cliente" bloque tamano="sm" @click="pedirDomicilio">Pedir el domicilio</UiButton>
    <UiButton v-else-if="r.servicioId && !r.soyVendedor && sesion.cliente" bloque tamano="sm" variante="secundario" @click="router.push({ name: 'c-servicio', params: { id: r.servicioId } })">
      Ver el domicilio
    </UiButton>
  </div>

  <UiBottomSheet v-model="hojaConfirmar" titulo="¿Dónde se recoge?">
    <div class="flex flex-col gap-4">
      <p class="text-sm text-stone-600">Solo la verá el domiciliario que acepte el mandado. {{ r.otro }} no la verá.</p>
      <UiAddressPicker v-if="municipio" v-model="direccion" etiqueta="Dirección de recogida" :centro="municipio.centro" :municipio-id="municipio.id" :guardadas="guardadas" />
      <UiButton bloque :disabled="!direccion" :cargando="accion.cargando.value" @click="confirmar">Confirmar</UiButton>
    </div>
  </UiBottomSheet>

  <UiBottomSheet v-model="hojaNo" titulo="¿No puedes enviarlo?">
    <div class="flex flex-col gap-4">
      <UiInput v-model="motivo" etiqueta="Cuéntale por qué (opcional)" placeholder="Ej. Ya está apartado" :maxlength="120" />
      <UiButton bloque variante="peligro" :cargando="accion.cargando.value" @click="rechazar">No puedo enviarlo</UiButton>
    </div>
  </UiBottomSheet>
</template>
