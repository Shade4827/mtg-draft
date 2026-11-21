<script setup lang="ts">
import type { HomeScreenProps } from "../display/home-screen";
import AppIcon from "./AppIcon.vue";
import AppShell from "./AppShell.vue";
import PassDiagram from "./PassDiagram.vue";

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
        <div class="pass-row">
          <PassDiagram
            direction="ccw"
            title="1巡目・3巡目"
            caption="左へ渡します。席は 1→2→3→4 です。"
          />
          <PassDiagram direction="cw" title="2巡目" caption="右へ渡します。席は 1→4→3→2 です。" />
        </div>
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

.pass-row {
  display: grid;
  gap: 0.75rem;
}

@media (min-width: 520px) {
  .pass-row {
    grid-template-columns: 1fr 1fr;
    max-width: 28rem;
  }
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
