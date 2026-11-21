<script setup lang="ts">
import { ref, watch } from "vue";
import type { CardMetaResponse } from "#shared/cards";
import { fanContentNotice, fanContentPolicyUrl, scryfallUrl, site } from "#shared/site";
import { formatUpdated } from "../display/home-screen";
import AppIcon from "./AppIcon.vue";
import HelpDialog from "./HelpDialog.vue";

const props = defineProps<{
  helpOpen?: boolean;
  meta?: CardMetaResponse | null;
  metaError?: boolean;
}>();

const help = ref(Boolean(props.helpOpen));

watch(
  () => props.helpOpen,
  (value) => {
    if (value) help.value = true;
  },
);
</script>

<template>
  <div class="shell">
    <header class="shell-bar">
      <NuxtLink class="brand" to="/">
        <AppIcon name="orbit" />
        <span>{{ site.name }}</span>
      </NuxtLink>
      <button type="button" class="btn btn-ghost btn-small" @click="help = true">
        <AppIcon name="help" />
        <span>使い方</span>
      </button>
    </header>
    <div class="shell-main">
      <slot />
    </div>
    <footer class="site-footer">
      <p class="legal">
        ウィザーズ・オブ・ザ・コースト非公式のファンコンテンツです。承認や後援は受けていません。
      </p>
      <p class="legal">{{ fanContentNotice }}</p>
      <p>
        <a :href="fanContentPolicyUrl">Fan Content Policy</a>
        · カードデータと画像は <a :href="scryfallUrl">Scryfall</a> を使っています。 ·
        <NuxtLink to="/licenses">ライセンス</NuxtLink>
      </p>
      <p>{{ site.host }}</p>
      <p v-if="metaError" class="error-banner" role="alert">
        <AppIcon name="alert" />
        <span>カードデータを読み込めません。時間をおいて再度試してください。</span>
      </p>
      <p v-else-if="meta && meta.cardCount === 0">
        カードデータがまだないため、カード名を検索できません。
      </p>
      <p v-else-if="meta">
        カードデータ更新日
        <time v-if="meta.updatedAt" :datetime="meta.updatedAt">{{
          formatUpdated(meta.updatedAt)
        }}</time>
        <span v-else>不明</span>
      </p>
    </footer>
    <HelpDialog :open="help" @close="help = false" />
  </div>
</template>
