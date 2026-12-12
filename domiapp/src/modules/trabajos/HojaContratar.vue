<script setup lang="ts">
// CU-82 pasos 1 y 2: quien contrata toca "Contraté a". El trabajador tiene que aceptar para que cuente
// en su perfil (RN-60). En un trabajo puntual, al aceptar se cierra la publicación (decisión 21).
import { api } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { useAccion } from '@/composables/useAccion'

const props = defineProps<{ chatId: string; nombre: string; tipo?: 'puntual' | 'empleo' }>()
const abierto = defineModel<boolean>({ default: false })
const emit = defineEmits<{ listo: [] }>()
const { cargando, error, ejecutar } = useAccion()

async function contratar() {
  const r = await ejecutar(() => api.trabajos.contratar(props.chatId), { exito: `Le preguntamos a ${props.nombre}` })
  if (!r) return
  abierto.value = false
  emit('listo')
}
</script>

<template>
  <UiBottomSheet v-model="abierto" :titulo="`¿Contrataste a ${nombre}?`">
    <p class="text-stone-600">
      Le preguntamos si están de acuerdo. Cuando acepte, el trabajo cuenta en su perfil{{
        tipo === 'puntual' ? ' y tu publicación se cierra' : tipo === 'empleo' ? ' y ocupa uno de los cupos' : ''
      }}.
    </p>
    <p class="mt-2 text-sm text-stone-500">DomiApp no cobra comisión ni interviene en el pago.</p>
    <p v-if="error" class="mt-3 text-sm text-peligro" role="alert">{{ error }}</p>
    <UiButton bloque class="mt-5" :cargando="cargando" @click="contratar">Sí, lo contraté</UiButton>
    <UiButton bloque variante="fantasma" class="mt-2" @click="abierto = false">Todavía no</UiButton>
  </UiBottomSheet>
</template>
