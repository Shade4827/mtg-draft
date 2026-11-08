<script setup lang="ts">
import { pageTitle, site } from "#shared/site";

useHead({
  title: pageTitle("ホーム"),
  htmlAttrs: { lang: "ja" },
  meta: [{ name: "description", content: site.description }],
});
</script>

<template>
  <main>
    <p class="eyebrow">{{ site.host }}</p>
    <h1>{{ site.name }}</h1>
    <p class="lead">{{ site.description }}</p>
    <p class="status">ステップ 1。土台だけです。カード検索とドラフト進行はまだありません。</p>
  </main>
</template>

<style scoped>
main {
  box-sizing: border-box;
  min-height: 100vh;
  margin: 0;
  padding: 4.5rem 1.5rem;
  font-family: "Iowan Old Style", Palatino, "Palatino Linotype", "Hiragino Mincho ProN", serif;
  color: #1c1915;
  background: #f4f0e6;
}

.eyebrow {
  margin: 0 0 0.75rem;
  font-family: ui-sans-serif, system-ui, sans-serif;
  font-size: 0.8rem;
  letter-spacing: 0.08em;
  text-transform: lowercase;
  color: #6b6256;
}

h1 {
  margin: 0;
  font-size: clamp(2.5rem, 6vw, 4.5rem);
  font-weight: 600;
  letter-spacing: -0.03em;
}

.lead {
  max-width: 36rem;
  margin: 1.25rem 0 0;
  font-size: 1.15rem;
  line-height: 1.7;
}

.status {
  max-width: 36rem;
  margin: 2rem 0 0;
  font-family: ui-sans-serif, system-ui, sans-serif;
  font-size: 0.95rem;
  line-height: 1.6;
  color: #4a433a;
}
</style>
