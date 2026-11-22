<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import AppShell from "./AppShell.vue";

defineProps<{ statusCode: number }>();

const emit = defineEmits<{ home: [] }>();
</script>

<template>
  <AppShell>
    <div class="center-stage">
      <section class="panel stack error-page">
        <h1>{{ statusCode === 404 ? "ページが見つかりません" : "表示できません" }}</h1>
        <p class="error-banner" role="alert">
          <AppIcon name="alert" />
          <span>{{
            statusCode === 404 ? "このページはありません。" : "表示できませんでした。"
          }}</span>
        </p>
        <button type="button" class="btn btn-primary" @click="emit('home')">
          <AppIcon name="enter" />
          <span>トップへ</span>
        </button>
      </section>
    </div>
  </AppShell>
</template>

<style scoped>
.error-page {
  width: min(32rem, 100%);
}
</style>
