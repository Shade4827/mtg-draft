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
        <span class="brand-mark" aria-hidden="true"
          ><span></span><span></span><span></span><span></span
        ></span>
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
        · カードデータと画像は <a :href="scryfallUrl">Scryfall</a> を使っています。
      </p>
      <p>{{ site.host }}</p>
      <p v-if="metaError" class="error-banner" role="alert">
        <AppIcon name="alert" />
        <span>カードデータに接続できません。</span>
      </p>
      <p v-else-if="meta && meta.cardCount === 0">カードデータはまだありません。</p>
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
