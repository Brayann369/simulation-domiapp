<script setup lang="ts">
const acepta = defineModel<boolean>({ default: false })
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="max-h-56 overflow-y-auto rounded-2xl bg-stone-100 p-4 text-sm text-stone-600">
      <p class="font-semibold text-tinta">Política de tratamiento de datos (resumen)</p>
      <ul class="mt-2 list-disc space-y-1 pl-5">
        <li>Usamos tu nombre y tu celular para crear tu cuenta y para que el prestador te pueda contactar durante un servicio.</li>
        <li>Las llamadas se hacen desde la app: nadie ve tu número.</li>
        <li>Al terminar un servicio, ni tú ni el prestador ven los datos del otro.</li>
        <li>Tu ubicación solo se usa mientras pides o sigues un servicio.</li>
        <li>Las fotos de tu cédula y selfie solo las revisa el equipo de DomiApp para verificarte.</li>
        <li>Puedes pedir que borremos tus datos cuando quieras.</li>
      </ul>
      <p class="mt-2 text-xs">Texto de ejemplo del prototipo; el texto legal definitivo lo debe redactar DomiApp.</p>
    </div>
    <label class="flex items-start gap-3 rounded-2xl p-1">
      <input v-model="acepta" type="checkbox" class="mt-1 size-5 accent-marca-500" />
      <span class="text-sm">Acepto la política de tratamiento de datos de DomiApp.</span>
    </label>
  </div>
</template>
