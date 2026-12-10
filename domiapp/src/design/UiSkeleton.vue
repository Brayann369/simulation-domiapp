<script setup lang="ts">
defineProps<{ alto?: string }>()
</script>

<template>
  <div aria-hidden="true" class="animate-pulse rounded-2xl bg-stone-200" :style="{ height: alto ?? '1rem' }" />
</template>
