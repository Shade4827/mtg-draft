<script setup lang="ts">
import type { NuxtError } from "#app";
import { pageTitle } from "#shared/site";
import ErrorScreen from "./components/ErrorScreen.vue";

const props = defineProps<{ error: NuxtError }>();

const statusCode = computed(() => props.error.statusCode || 500);

useHead({
  title: pageTitle(statusCode.value === 404 ? "ページが見つかりません" : "表示できません"),
  htmlAttrs: { lang: "ja" },
});

function goHome(): void {
  clearError({ redirect: "/" });
}
</script>

<template>
  <ErrorScreen :status-code="statusCode" @home="goHome" />
</template>
