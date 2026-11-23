<script setup lang="ts">
import { site } from "#shared/site";
import { cardDataError, formatUpdated, type HomeScreenProps } from "../display/home-screen";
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
  <AppShell :help-open="helpOpen">
    <div class="home">
      <section class="intro">
        <h1>{{ site.name }}</h1>
        <p class="lede">リアルカードでオンラインドラフトを</p>
        <ul class="points">
          <li>開けたMTGのパックを登録して、全員の画面でピック</li>
          <li>終了後のプールを手元に保存</li>
        </ul>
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
          <span>{{ creating ? "接続中…" : "部屋を作る" }}</span>
        </button>
        <p v-if="metaError || (meta && meta.cardCount === 0)" class="error-banner" role="alert">
          <AppIcon name="alert" />
          <span>{{ cardDataError }}</span>
        </p>
        <p v-else-if="meta && meta.cardCount > 0" class="meta-note">
          カードデータ更新日
          <time v-if="meta.updatedAt" :datetime="meta.updatedAt">{{
            formatUpdated(meta.updatedAt)
          }}</time>
          <span v-else>不明</span>
        </p>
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

.meta-note {
  color: var(--faint);
  font-size: 0.75rem;
}

@media (min-width: 860px) {
  .home {
    grid-template-columns: 1.15fr 0.85fr;
    gap: 2rem;
    min-height: 0;
  }
}
</style>
