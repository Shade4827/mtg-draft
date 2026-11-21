<script setup lang="ts">
import type { HomeScreenProps } from "../display/home-screen";
import AppIcon from "./AppIcon.vue";
import AppShell from "./AppShell.vue";

defineProps<HomeScreenProps>();

const emit = defineEmits<{
  "update:displayName": [value: string];
  create: [];
}>();

function textValue(event: Event): string {
  return event.target instanceof HTMLInputElement ? event.target.value : "";
}
</script>

<template>
  <AppShell :help-open="helpOpen" :meta="meta" :meta-error="metaError">
    <div class="home">
      <section class="intro">
        <h1>ルームを作る</h1>
        <p class="muted">参加する人には、作ったあとのリンクを渡します。</p>
        <svg class="sketch" viewBox="0 0 360 240" aria-hidden="true">
          <rect width="360" height="240" rx="20" fill="#1a1a1e" />
          <ellipse cx="180" cy="124" rx="78" ry="46" fill="#c81e2c" />
          <g fill="#f4f4f5" stroke="#3a3a42" stroke-width="2">
            <rect x="154" y="96" width="36" height="48" rx="4" transform="rotate(-8 172 120)" />
            <rect x="166" y="92" width="36" height="48" rx="4" />
            <rect x="178" y="96" width="36" height="48" rx="4" transform="rotate(8 196 120)" />
          </g>
          <g fill="#2a2a30" stroke="#f4f4f5" stroke-width="2">
            <rect x="148" y="22" width="64" height="28" rx="14" />
            <rect x="148" y="186" width="64" height="28" rx="14" />
            <rect x="28" y="104" width="64" height="28" rx="14" />
            <rect x="268" y="104" width="64" height="28" rx="14" />
          </g>
          <g fill="#ffd5d8">
            <circle cx="168" cy="36" r="4" />
            <circle cx="192" cy="36" r="4" />
            <circle cx="168" cy="200" r="4" />
            <circle cx="192" cy="200" r="4" />
            <circle cx="48" cy="118" r="4" />
            <circle cx="72" cy="118" r="4" />
            <circle cx="288" cy="118" r="4" />
            <circle cx="312" cy="118" r="4" />
          </g>
        </svg>
      </section>
      <form class="panel form" @submit.prevent="emit('create')">
        <label class="field">
          <span>表示名</span>
          <input
            id="display-name"
            :value="displayName"
            type="text"
            autocomplete="nickname"
            @input="emit('update:displayName', textValue($event))"
          />
        </label>
        <p v-if="createError" class="error-banner" role="alert">
          <AppIcon name="alert" />
          <span>{{ createError }}</span>
        </p>
        <button class="btn btn-primary btn-block" type="submit" :disabled="creating">
          <AppIcon name="plus" />
          <span>{{ creating ? "作成しています…" : "ルームを作る" }}</span>
        </button>
      </form>
    </div>
  </AppShell>
</template>

<style scoped>
.home {
  display: grid;
  gap: 1.25rem;
  align-items: center;
}

.intro {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.sketch {
  width: min(100%, 420px);
  height: auto;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

@media (min-width: 860px) {
  .home {
    grid-template-columns: 1.15fr 0.85fr;
    gap: 2rem;
    min-height: 0;
  }
}
</style>
