<script setup lang="ts">
import { ref, watch } from "vue";
import { fanContentNotice, fanContentPolicyUrl, scryfallUrl, site } from "#shared/site";
import AppIcon from "./AppIcon.vue";
import HelpDialog from "./HelpDialog.vue";

const props = defineProps<{
  helpOpen?: boolean;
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
    </footer>
    <HelpDialog :open="help" @close="help = false" />
  </div>
</template>
