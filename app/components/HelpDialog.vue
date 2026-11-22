<script setup lang="ts">
import type { IconName } from "./AppIcon.vue";
import AppIcon from "./AppIcon.vue";

defineProps<{ open: boolean }>();

const emit = defineEmits<{ close: [] }>();

const steps: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "plus",
    title: "部屋を作る",
    text: "部屋を作成して、表示されたリンクを共有します。",
  },
  {
    icon: "enter",
    title: "参加する",
    text: "共有されたリンクから部屋に参加します。途中で閉じても、同じリンクから戻れます。",
  },
  {
    icon: "layers",
    title: "パックを登録する",
    text: "実際に開けたパックの内容を登録します。まとめて登録することもできます。",
  },
  {
    icon: "check",
    title: "ドラフトする",
    text: "登録したカードでドラフトを行います。順番は自動的に決まります。",
  },
  {
    icon: "download",
    title: "保存する",
    text: "ドラフトが終わると、自分のピックをテキストファイルかHTMLファイルで手元に保存できます。",
  },
];
</script>

<template>
  <div v-if="open" class="modal" role="presentation" @keydown.esc="emit('close')">
    <button
      type="button"
      class="modal-backdrop"
      aria-label="閉じる"
      @click="emit('close')"
    ></button>
    <div class="modal-card help" role="dialog" aria-modal="true" aria-labelledby="help-title">
      <div class="modal-head">
        <h2 id="help-title">使い方</h2>
        <button type="button" class="btn btn-ghost btn-small" autofocus @click="emit('close')">
          <AppIcon name="close" />
          <span>閉じる</span>
        </button>
      </div>

      <ol class="flow">
        <li v-for="(step, index) in steps" :key="step.icon">
          <span class="step-icon">
            <AppIcon :name="step.icon" />
          </span>
          <div class="step-copy">
            <p class="step-heading">
              <span class="step-no">{{ index + 1 }}</span>
              {{ step.title }}
            </p>
            <p class="muted">{{ step.text }}</p>
            <template v-if="index === 2">
              <p class="muted">
                以下の形式でまとめて登録できます。日本語と英語のみに対応しています。
              </p>
              <pre class="sample">
1 Lightning Bolt
1 稲妻</pre>
            </template>
          </div>
        </li>
      </ol>

      <section class="note">
        <h3>
          <AppIcon name="info" />
          注意事項
        </h3>
        <ul>
          <li>4人用のドラフトボードです。</li>
          <li>ドラフトは3巡です。</li>
          <li>24時間たつと、部屋は消えます。</li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped>
.help {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.flow {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  margin: 0.2rem 0 0;
  padding: 0;
  list-style: none;
}

.flow li {
  display: flex;
  gap: 0.7rem;
  align-items: flex-start;
  padding: 0.7rem;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface-2);
}

.step-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 12px;
  background: var(--bg-accent);
  color: var(--accent-text);
}

.step-copy {
  min-width: 0;
}

.step-copy p {
  margin: 0;
}

.step-copy p + p {
  margin-top: 0.2rem;
}

.step-heading {
  font-weight: 700;
}

.step-no {
  margin-right: 0.4rem;
  color: var(--faint);
  font-size: 0.75rem;
}

.help-block {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.help-block ul {
  margin: 0;
  padding-left: 1.1rem;
}

.help-block li + li {
  margin-top: 0.28rem;
}

.sample {
  margin: 0.35rem 0 0;
  padding: 0.7rem 0.8rem;
  overflow: auto;
  border-radius: 12px;
  background: var(--bg);
  color: var(--ink);
  font-family: ui-monospace, "Cascadia Code", "Source Code Pro", monospace;
  font-size: 0.85rem;
}

.note {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.75rem 0.85rem;
  border: 1px solid #3d5c78;
  border-radius: 14px;
  background: #15202b;
}

.note h3 {
  display: flex;
  gap: 0.45rem;
  align-items: center;
  color: #b9d7ff;
}

.note ul {
  margin: 0;
  padding-left: 1.1rem;
}

.note li + li {
  margin-top: 0.28rem;
}
</style>
