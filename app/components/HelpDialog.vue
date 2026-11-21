<script setup lang="ts">
import type { IconName } from "./AppIcon.vue";
import AppIcon from "./AppIcon.vue";

defineProps<{ open: boolean }>();

const emit = defineEmits<{ close: [] }>();

const steps: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "plus",
    title: "部屋を作る",
    text: "主催者が表示名を入れて部屋を作り、リンクを友達に送ります。",
  },
  {
    icon: "enter",
    title: "参加する",
    text: "友達はリンクを開き、自分の表示名を入れて参加します。",
  },
  {
    icon: "layers",
    title: "パックを登録する",
    text: "開けたパックの中身を画面に登録します。誰が登録するかは、開始時に決まります。",
  },
  {
    icon: "check",
    title: "ピックする",
    text: "自分の番が来たら1枚選んで確定します。残りは次の人に回ります。",
  },
  {
    icon: "download",
    title: "ピックを保存する",
    text: "3巡が終わったら、自分のピックを書き出します。",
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
          <p class="step-no">{{ index + 1 }}</p>
          <p class="step-title">{{ step.title }}</p>
          <p class="muted">{{ step.text }}</p>
        </li>
      </ol>

      <section class="help-block">
        <h3>進め方</h3>
        <ul>
          <li>4人そろったら、主催者が始め方を選びます。</li>
          <li>
            各自が自分のパックを登録するか、主催者が4人分を登録するかです。選んだ方法は3巡とも同じです。
          </li>
          <li>席順は自動で決まります。あなたが確定すると、残りのパックは次の人に回ります。</li>
          <li>見えるのは、自分のカードだけです。</li>
          <li>確定したピックは取り消せません。確定前なら、別のカードを選べます。</li>
          <li>同じブラウザなら、リンクを開き直すと続きから戻れます。</li>
          <li>
            あなたが開始前に退室すると、参加者から外れます。開始後に離れても進行は続き、同じリンクから戻れます。
          </li>
          <li>最後の操作から24時間たつと、部屋は消えます。</li>
        </ul>
      </section>

      <section class="help-block">
        <h3>パックの登録</h3>
        <p class="muted">
          カード名で1枚ずつ探すか、リストのテキストを貼ってまとめて入れます。セットと番号は無視します。
        </p>
        <pre class="sample">
1 Lightning Bolt
1 稲妻</pre>
        <p class="muted">
          空行と Deck、Sideboard、About
          は読み飛ばします。最初のパックで枚数を確認します。違う枚数でも、確認すれば登録できます。
        </p>
      </section>

      <section class="help-block">
        <h3>保存</h3>
        <p class="muted">
          3巡のあと、自分のピックを日本語か英語で保存できます。日本語名がないカードは英語名になります。HTMLを開くと、画像を
          Scryfall から読み込みます。
        </p>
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
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.7rem;
  margin: 0.2rem 0 0;
  padding: 0;
  list-style: none;
}

.flow li {
  display: grid;
  grid-template-columns: auto 1fr;
  grid-template-rows: auto auto auto;
  column-gap: 0.75rem;
  align-items: center;
  padding: 0.7rem;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface-2);
}

.step-icon {
  grid-row: 1 / span 3;
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 12px;
  background: var(--bg-accent);
  color: var(--accent-text);
}

.step-no {
  color: var(--faint);
  font-size: 0.75rem;
  font-weight: 700;
}

.step-title {
  font-weight: 700;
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
  margin: 0;
  padding: 0.7rem 0.8rem;
  overflow: auto;
  border-radius: 12px;
  background: var(--bg);
  color: var(--ink);
  font-family: ui-monospace, "Cascadia Code", "Source Code Pro", monospace;
  font-size: 0.85rem;
}

@media (min-width: 720px) {
  .flow {
    grid-template-columns: 1fr 1fr;
  }
}

@media (min-width: 980px) {
  .flow {
    grid-template-columns: 1fr 1fr 1fr;
  }
}
</style>
