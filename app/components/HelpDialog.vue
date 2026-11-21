<script setup lang="ts">
import AppIcon from "./AppIcon.vue";

defineProps<{ open: boolean }>();

const emit = defineEmits<{ close: [] }>();

const steps = [
  { name: "create", title: "ルームを作る", text: "表示名を入れて作ります。" },
  { name: "join", title: "参加", text: "リンクを開き、表示名を入れます。" },
  { name: "register", title: "パックを登録", text: "開封したカードを入れます。" },
  { name: "pick", title: "ピック", text: "1枚選んで確定します。" },
  { name: "pass", title: "パス", text: "残りを隣へ渡します。" },
  { name: "save", title: "保存", text: "自分のピックを書き出します。" },
] as const;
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
        <li v-for="(step, index) in steps" :key="step.name">
          <svg class="glyph" viewBox="0 0 64 64" aria-hidden="true">
            <rect x="1" y="1" width="62" height="62" rx="16" fill="#2a1518" />
            <g
              fill="none"
              stroke="#ff9aa2"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <template v-if="step.name === 'create'">
                <rect x="18" y="16" width="28" height="32" rx="6" />
                <path d="M32 26v12M26 32h12" />
              </template>
              <template v-else-if="step.name === 'join'">
                <circle cx="24" cy="26" r="6" />
                <circle cx="42" cy="26" r="6" />
                <path d="M14 46c2-6 6-8 10-8s8 2 10 8M34 46c2-6 5-8 8-8s6 2 8 8" />
              </template>
              <template v-else-if="step.name === 'register'">
                <rect x="16" y="28" width="26" height="16" rx="3" />
                <rect x="20" y="22" width="26" height="16" rx="3" />
                <rect x="24" y="16" width="26" height="16" rx="3" />
              </template>
              <template v-else-if="step.name === 'pick'">
                <rect x="14" y="18" width="12" height="16" rx="2" />
                <rect x="28" y="16" width="14" height="20" rx="2" />
                <rect x="44" y="18" width="8" height="16" rx="2" />
                <path d="m31 42 4 5 8-10" />
              </template>
              <template v-else-if="step.name === 'pass'">
                <circle cx="32" cy="32" r="14" />
                <path d="M40 22c6 4 8 10 6 16" />
                <path d="m44 34 4 2-4 4" />
              </template>
              <template v-else>
                <path d="M22 16h14l8 8v24H22z" />
                <path d="M36 16v8h8" />
                <path d="M32 30v12M27 37l5 5 5-5" />
              </template>
            </g>
          </svg>
          <p class="step-no">{{ index + 1 }}</p>
          <p class="step-title">{{ step.title }}</p>
          <p class="muted">{{ step.text }}</p>
        </li>
      </ol>

      <section class="help-block">
        <h3>進め方</h3>
        <ul>
          <li>4人そろってから始めます。</li>
          <li>
            開始時に、各自で登録するか、ホストがまとめて登録するかを選びます。3巡とも同じです。
          </li>
          <li>ログインはありません。リンクと表示名で参加し、同じブラウザなら続きから戻れます。</li>
          <li>見えるのは自分のカードだけです。</li>
          <li>確定したピックは取り消せません。確定前なら選び直せます。</li>
          <li>
            開始前の退室は、参加者から外れます。開始後に画面を離れても席は残り、同じリンクから戻れます。
          </li>
          <li>最後の操作から24時間たつと、ルームは消えます。</li>
        </ul>
      </section>

      <section class="help-block">
        <h3>パスの向き</h3>
        <svg class="pass" viewBox="0 0 320 168" role="img" aria-label="4つの席と、左回りの矢印">
          <rect width="320" height="168" rx="16" fill="#121214" />
          <circle cx="160" cy="84" r="28" fill="#c81e2c" />
          <text x="160" y="89" text-anchor="middle" fill="#fff7f7" font-size="13" font-weight="700">
            左
          </text>
          <g fill="#2a2a30" stroke="#f4f4f5" stroke-width="2">
            <circle cx="160" cy="28" r="14" />
            <circle cx="78" cy="84" r="14" />
            <circle cx="160" cy="140" r="14" />
            <circle cx="242" cy="84" r="14" />
          </g>
          <g fill="#f4f4f5" font-size="12" font-weight="700" text-anchor="middle">
            <text x="160" y="33">1</text>
            <text x="78" y="89">2</text>
            <text x="160" y="145">3</text>
            <text x="242" y="89">4</text>
          </g>
          <path
            d="M146 40C112 46 92 62 84 74"
            fill="none"
            stroke="#ff9aa2"
            stroke-width="2.4"
            stroke-linecap="round"
          />
          <path
            d="m90 62-8 14 12-2"
            fill="none"
            stroke="#ff9aa2"
            stroke-width="2.4"
            stroke-linejoin="round"
          />
        </svg>
        <p class="muted">
          1巡目と3巡目は左へ渡します。席の番号は 1→2→3→4 です。2巡目は右へ渡します。
        </p>
      </section>

      <section class="help-block">
        <h3>パックの登録</h3>
        <p class="muted">検索で1枚ずつ追加するか、テキストを貼ります。セットと番号は無視します。</p>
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
          終了後、日本語か英語で保存できます。日本語名がないカードは英語名になります。HTMLを開くと、画像を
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

.glyph {
  grid-row: 1 / span 3;
  width: 64px;
  height: 64px;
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

.pass {
  width: min(100%, 320px);
  height: auto;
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
