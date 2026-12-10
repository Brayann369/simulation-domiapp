<script setup lang="ts">
import { MessageSquareText } from 'lucide-vue-next'
import { useSms } from '@/stores/sms'
const sms = useSms()
</script>

<template>
  <div class="pt-seguro pointer-events-none fixed inset-x-0 top-0 z-[70]">
    <Transition enter-from-class="-translate-y-full opacity-0" leave-to-class="-translate-y-full opacity-0" enter-active-class="transition duration-300" leave-active-class="transition duration-300">
      <button
        v-if="sms.visible && sms.ultimo"
        type="button"
        class="contenedor-movil pointer-events-auto block px-3 pt-2"
        aria-label="Usar el código del mensaje"
        @click="sms.usar()"
      >
        <div class="flex items-start gap-3 rounded-2xl bg-white/95 p-3 text-left shadow-xl ring-1 ring-black/5 backdrop-blur">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-exito text-white">
            <MessageSquareText class="size-5" aria-hidden="true" />
          </div>
          <div class="min-w-0 flex-1">
            <p class="flex justify-between text-xs text-stone-500"><span class="font-semibold">Mensajes · SMS simulado</span><span>ahora</span></p>
            <p class="text-sm">Tu código de DomiApp es <b class="tracking-widest">{{ sms.ultimo.codigo }}</b>. No lo compartas con nadie.</p>
            <p class="mt-0.5 text-xs font-medium text-marca-600">Toca para usarlo</p>
          </div>
        </div>
      </button>
    </Transition>
  </div>
</template>
