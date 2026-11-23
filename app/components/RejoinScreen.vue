<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import AppShell from "./AppShell.vue";

defineProps<{
  displayName: string;
  error: string;
}>();

const emit = defineEmits<{
  "update:displayName": [value: string];
  rejoin: [];
}>();

function textValue(event: Event): string {
  return event.target instanceof HTMLInputElement ? event.target.value : "";
}
</script>

<template>
  <AppShell>
    <div class="center-stage">
      <form class="panel stack center-card" @submit.prevent="emit('rejoin')">
        <p>退室しました。</p>
        <label class="field">
          <span>表示名</span>
          <input
            id="rejoin-name"
            :value="displayName"
            type="text"
            autocomplete="nickname"
            @input="emit('update:displayName', textValue($event))"
          />
        </label>
        <p v-if="error" class="error-banner" role="alert">
          <AppIcon name="alert" />
          <span>{{ error }}</span>
        </p>
        <button class="btn btn-primary btn-block" type="submit">
          <AppIcon name="enter" />
          <span>この部屋に参加する</span>
        </button>
      </form>
    </div>
  </AppShell>
</template>

<style scoped>
.center-card {
  width: min(24rem, 100%);
}
</style>
