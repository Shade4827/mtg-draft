<script setup lang="ts">
import { site } from "#shared/site";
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
        <h1>{{ site.name }}</h1>
        <p class="lede">友達と手元のパックを開け、ブースタードラフトのピックを揃えるアプリです。</p>
        <ul class="points">
          <li>開けたパックを登録すると、選んだカードと残りのパックが全員の画面で揃います。</li>
          <li>カードを手渡ししなくても、確定すると次の人の番になります。</li>
          <li>3巡が終わると、自分のピックをテキストか HTML で保存できます。</li>
        </ul>
      </section>
      <form class="panel form" @submit.prevent="emit('create')">
        <label class="field">
          <span>あなたの表示名</span>
          <input
            id="display-name"
            :value="displayName"
            type="text"
            autocomplete="nickname"
            @input="emit('update:displayName', textValue($event))"
          />
        </label>
        <p class="muted">
          主催者であるあなたが部屋を作り、表示されたリンクを友達に送ると参加できます。
        </p>
        <p v-if="createError" class="error-banner" role="alert">
          <AppIcon name="alert" />
          <span>{{ createError }}</span>
        </p>
        <button class="btn btn-primary btn-block" type="submit" :disabled="creating">
          <AppIcon name="plus" />
          <span>{{ creating ? "部屋を作っています…" : "ドラフトの部屋を作る" }}</span>
        </button>
      </form>
    </div>
  </AppShell>
</template>

<style scoped>
.home {
  display: grid;
  gap: 1.25rem;
  align-items: start;
}

.intro {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.lede {
  font-size: 1.05rem;
}

.points {
  margin: 0;
  padding-left: 1.15rem;
}

.points li + li {
  margin-top: 0.4rem;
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
