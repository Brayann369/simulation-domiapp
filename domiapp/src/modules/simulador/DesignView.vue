<script setup lang="ts">
import { ref } from 'vue'
import { Inbox } from 'lucide-vue-next'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import UiOtpInput from '@/design/UiOtpInput.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiAvatar from '@/design/UiAvatar.vue'
import UiRating from '@/design/UiRating.vue'
import UiStepper from '@/design/UiStepper.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import UiSwitchGrande from '@/design/UiSwitchGrande.vue'
import UiProgreso from '@/design/UiProgreso.vue'
import UiFotos, { type FotoGuardada } from '@/design/UiFotos.vue'
import UiImagen from '@/design/UiImagen.vue'
import UiCarrusel from '@/design/UiCarrusel.vue'
import { useToasts } from '@/stores/toasts'
import { dinero } from '@/domain/formato'

const texto = ref('')
const otp = ref('')
const hoja = ref(false)
const foto = ref<string>()
const toasts = useToasts()
const encendido = ref(false)
const progreso = ref(0.4)
const fotos = ref<FotoGuardada[]>([])
const DIBUJOS = ['/plaza/mochilas.svg', '/plaza/platano.svg', '/plaza/bicicleta.svg']
</script>

<template>
  <UiTopBar titulo="Componentes" atras="/sim" />
  <main class="flex flex-col gap-6 px-5 py-5">
    <section class="flex flex-col gap-2">
      <h2 class="font-bold">Botones</h2>
      <UiButton bloque>Primario</UiButton>
      <UiButton bloque variante="secundario">Secundario</UiButton>
      <UiButton bloque variante="oscuro">Oscuro</UiButton>
      <UiButton bloque variante="peligro">Peligro</UiButton>
      <UiButton bloque cargando>Cargando</UiButton>
    </section>
    <section class="flex flex-col gap-3">
      <h2 class="font-bold">Campos</h2>
      <UiInput v-model="texto" etiqueta="Celular" prefijo="+57" ayuda="Texto de ayuda" />
      <UiInput v-model="texto" etiqueta="Con error" error="Este campo tiene un error" />
      <UiOtpInput v-model="otp" />
    </section>
    <section class="flex flex-wrap items-center gap-2">
      <h2 class="w-full font-bold">Insignias, avatar, calificación, dinero</h2>
      <UiBadge>Neutro</UiBadge><UiBadge tono="marca">Marca</UiBadge><UiBadge tono="exito">Éxito</UiBadge>
      <UiBadge tono="alerta">Alerta</UiBadge><UiBadge tono="peligro">Peligro</UiBadge><UiBadge tono="info">Info</UiBadge>
      <UiAvatar nombre="Carlos Ruiz" /><UiRating :valor="4.8" :total="120" /><b>{{ dinero(3500) }}</b>
    </section>
    <section class="flex flex-col gap-3">
      <h2 class="font-bold">Progreso y carga</h2>
      <UiStepper :total="5" :actual="2" />
      <UiProgreso :valor="progreso" etiqueta="Progreso de ejemplo" />
      <UiProgreso :valor="1" tono="exito" etiqueta="Progreso completo" />
      <UiButton tamano="sm" variante="secundario" @click="progreso = progreso >= 1 ? 0 : progreso + 0.2">Avanzar progreso</UiButton>
      <UiSkeleton alto="3rem" />
    </section>
    <section class="flex flex-col gap-3">
      <h2 class="font-bold">Interruptor grande</h2>
      <UiSwitchGrande :encendido="encendido" texto-apagado="Iniciar turno" texto-encendido="Terminar turno" detalle="Toca para cambiar" @cambiar="encendido = !encendido" />
      <UiSwitchGrande :encendido="true" cargando texto-apagado="Activarme" texto-encendido="Quedar inactivo" />
      <UiSwitchGrande :encendido="false" deshabilitado texto-apagado="Iniciar turno" texto-encendido="Terminar turno" detalle="Deshabilitado" />
    </section>
    <UiPhotoPicker v-model="foto" etiqueta="Selector de foto" />
    <section class="flex flex-col gap-3">
      <h2 class="font-bold">Fotos guardadas como archivo (V10)</h2>
      <UiFotos v-model="fotos" etiqueta="Fotos" :maximo="5" :lado-max="1280" :lado-miniatura="400" ayuda="Cámara o galería, hasta 5" />
      <UiCarrusel :fotos="(fotos.length ? fotos.map((f) => f.ref) : DIBUJOS).map((src) => ({ src }))" />
      <div class="flex gap-2">
        <div class="size-16 overflow-hidden rounded-xl"><UiImagen src="/plaza/perro.svg" alt="Imagen fija" /></div>
        <div class="size-16 overflow-hidden rounded-xl"><UiImagen src="arch-que-no-existe" alt="Archivo que ya no está" /></div>
      </div>
    </section>
    <section class="flex gap-2">
      <UiButton tamano="md" variante="secundario" @click="hoja = true">Abrir hoja</UiButton>
      <UiButton tamano="md" variante="secundario" @click="toasts.exito('Aviso de éxito')">Toast</UiButton>
    </section>
    <UiEmptyState :icono="Inbox" titulo="Estado vacío" texto="Texto que explica qué va aquí." />
  </main>
  <UiBottomSheet v-model="hoja" titulo="Hoja inferior"><p>Contenido de la hoja.</p></UiBottomSheet>
</template>
