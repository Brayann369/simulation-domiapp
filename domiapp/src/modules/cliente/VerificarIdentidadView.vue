<script setup lang="ts">
// CU-02 Verificar identidad con cédula y selfie (revisión manual del administrador, RN-26).
import { computed, ref } from 'vue'
import { BadgeCheck, Hourglass, TriangleAlert } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiStepper from '@/design/UiStepper.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import { fechaHora } from '@/domain/formato'
import { useSesion } from '@/stores/sesion'
import { useAccion } from '@/composables/useAccion'

const sesion = useSesion()
const c = computed(() => sesion.cliente!)
const estado = computed(() => (c.value.nivel === 'verificado' ? 'aprobada' : c.value.verificacion.estado))
const paso = ref(0)
const cedulaFoto = ref<string>()
const selfie = ref<string>()
const reintentando = ref(false)
const { cargando, error, ejecutar } = useAccion()

const mostrarFormulario = computed(() => estado.value === 'ninguna' || (estado.value === 'rechazada' && reintentando.value))

async function enviar() {
  const ok = await ejecutar(() => api.perfil.solicitarVerificacion({ cedulaFoto: cedulaFoto.value!, selfie: selfie.value! }), {
    exito: 'Enviamos tus fotos a revisión',
  })
  if (ok) {
    reintentando.value = false
    paso.value = 0
  }
}
</script>

<template>
  <UiTopBar titulo="Verificar identidad" atras="/c/perfil" />
  <main v-if="sesion.cliente" class="px-5 py-5">
    <!-- Ya verificado -->
    <section v-if="estado === 'aprobada'" class="flex flex-col items-center py-10 text-center">
      <div class="flex size-24 items-center justify-center rounded-full bg-emerald-50 text-exito"><BadgeCheck class="size-12" /></div>
      <h1 class="mt-4 text-2xl font-extrabold">Eres cliente verificado</h1>
      <p class="mt-1 text-stone-500">Ya puedes pedir traslados y servicios delicados. Los domiciliarios ven tu marca de verificación.</p>
    </section>

    <!-- En revisión -->
    <section v-else-if="estado === 'pendiente'" class="flex flex-col items-center py-10 text-center">
      <div class="flex size-24 items-center justify-center rounded-full bg-amber-50 text-alerta"><Hourglass class="size-12" /></div>
      <h1 class="mt-4 text-2xl font-extrabold">Estamos revisando tus fotos</h1>
      <p class="mt-1 text-stone-500">Una persona del equipo de DomiApp las revisa a mano. Te avisaremos aquí.</p>
      <p v-if="c.verificacion.enviadaEn" class="mt-2 text-xs text-stone-400">Enviadas el {{ fechaHora(c.verificacion.enviadaEn) }}</p>
    </section>

    <!-- Rechazada -->
    <section v-else-if="estado === 'rechazada' && !reintentando" class="flex flex-col items-center py-10 text-center">
      <div class="flex size-24 items-center justify-center rounded-full bg-rose-50 text-peligro"><TriangleAlert class="size-12" /></div>
      <h1 class="mt-4 text-2xl font-extrabold">No pudimos verificarte</h1>
      <p class="mt-2 rounded-2xl bg-rose-50 p-4 text-sm text-rose-900"><b>Motivo:</b> {{ c.verificacion.motivoRechazo }}</p>
      <UiButton class="mt-6" bloque @click="reintentando = true">Intentar de nuevo</UiButton>
    </section>

    <!-- Formulario -->
    <section v-if="mostrarFormulario" class="flex flex-col gap-5">
      <UiStepper :total="3" :actual="paso" />
      <template v-if="paso === 0">
        <h1 class="text-2xl font-extrabold">Foto de tu cédula</h1>
        <p class="text-stone-500">Por el frente, sin reflejos y que se lean bien tus datos.</p>
        <UiPhotoPicker v-model="cedulaFoto" etiqueta="Cédula por el frente" />
        <UiButton bloque :deshabilitado="!cedulaFoto" @click="paso = 1">Continuar</UiButton>
      </template>
      <template v-else-if="paso === 1">
        <h1 class="text-2xl font-extrabold">Tómate una selfie</h1>
        <p class="text-stone-500">Mira de frente a la cámara, con buena luz y sin gafas oscuras.</p>
        <UiPhotoPicker v-model="selfie" etiqueta="Selfie" lente="frontal" redonda />
        <UiButton bloque :deshabilitado="!selfie" @click="paso = 2">Continuar</UiButton>
        <UiButton bloque variante="fantasma" @click="paso = 0">Atrás</UiButton>
      </template>
      <template v-else>
        <h1 class="text-2xl font-extrabold">Revisa y envía</h1>
        <div class="grid grid-cols-2 gap-3">
          <img :src="cedulaFoto" alt="Cédula" class="aspect-[4/3] rounded-2xl object-cover" />
          <img :src="selfie" alt="Selfie" class="aspect-[4/3] rounded-2xl object-cover" />
        </div>
        <p class="text-sm text-stone-500">Solo el equipo de DomiApp ve estas fotos, para confirmar que eres mayor de edad y que eres tú.</p>
        <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
        <UiButton bloque :cargando="cargando" @click="enviar">Enviar a revisión</UiButton>
        <UiButton bloque variante="fantasma" @click="paso = 1">Atrás</UiButton>
      </template>
    </section>
  </main>
</template>
