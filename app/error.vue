<script setup lang="ts">
import type { NuxtError } from "#app";
import ErrorScreen from "./components/ErrorScreen.vue";

const props = defineProps<{ error: NuxtError }>();

const statusCode = computed(() => props.error.statusCode || 500);

useSiteHead({
  title: computed(() => (statusCode.value === 404 ? "ページが見つかりません" : "表示できません")),
  robots: "noindex",
  canonical: false,
});

function goHome(): void {
  clearError({ redirect: "/" });
}
</script>

<template>
  <ShaderBackground />
  <ErrorScreen :status-code="statusCode" @home="goHome" />
</template>
