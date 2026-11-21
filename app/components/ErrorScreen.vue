<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import AppShell from "./AppShell.vue";

defineProps<{ statusCode: number }>();

const emit = defineEmits<{ home: [] }>();
</script>

<template>
  <AppShell>
    <section class="panel stack error-page">
      <h1>{{ statusCode === 404 ? "ページが見つかりません" : "表示できません" }}</h1>
      <p class="error-banner" role="alert">
        <AppIcon name="alert" />
        <span>{{
          statusCode === 404
            ? "このページはありません。トップから部屋を作れます。"
            : "表示できませんでした。時間をおいて再度試してください。"
        }}</span>
      </p>
      <button type="button" class="btn btn-primary" @click="emit('home')">
        <AppIcon name="enter" />
        <span>トップへ戻る</span>
      </button>
    </section>
  </AppShell>
</template>

<style scoped>
.error-page {
  max-width: 32rem;
}
</style>
