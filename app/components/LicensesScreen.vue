<script setup lang="ts">
import { fanContentNotice, fanContentPolicyUrl, scryfallUrl, site } from "#shared/site";
import { thirdPartyEntries } from "#shared/third-party-licenses";
import AppShell from "./AppShell.vue";

defineProps<{
  metaError?: boolean;
}>();
</script>

<template>
  <AppShell :meta-error="metaError">
    <article class="licenses">
      <h1>ライセンス</h1>
      <p class="muted">
        {{ site.name }} が画面で使っているカードデータ、フォント、アイコンの権利表記です。
      </p>

      <section class="panel stack">
        <h2>カードデータとファンコンテンツ</h2>
        <p>カード名と画像は <a :href="scryfallUrl">Scryfall</a> を使っています。</p>
        <p>
          ウィザーズ・オブ・ザ・コースト非公式のファンコンテンツです。承認や後援は受けていません。
        </p>
        <p class="legal">{{ fanContentNotice }}</p>
        <p>
          <a :href="fanContentPolicyUrl">Fan Content Policy</a>
        </p>
      </section>

      <section v-for="entry in thirdPartyEntries" :key="entry.packageName" class="panel stack">
        <h2>{{ entry.name }}</h2>
        <dl>
          <div>
            <dt>パッケージ</dt>
            <dd>{{ entry.packageName }}</dd>
          </div>
          <div>
            <dt>著作権</dt>
            <dd>{{ entry.copyright }}</dd>
          </div>
          <div>
            <dt>ライセンス</dt>
            <dd>{{ entry.license }}</dd>
          </div>
        </dl>
        <pre>{{ entry.text }}</pre>
      </section>
    </article>
  </AppShell>
</template>

<style scoped>
.licenses {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  max-width: 46rem;
}

dl {
  display: grid;
  gap: 0.45rem;
  margin: 0;
}

dl div {
  display: grid;
  gap: 0.15rem;
}

dt {
  color: var(--faint);
  font-size: 0.75rem;
  font-weight: 700;
}

dd {
  margin: 0;
  overflow-wrap: anywhere;
}

pre {
  margin: 0;
  padding: 0.75rem;
  overflow: auto;
  border-radius: 8px;
  background: var(--bg);
  color: var(--muted);
  font-family: ui-monospace, "Cascadia Code", "Source Code Pro", monospace;
  font-size: 0.75rem;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
