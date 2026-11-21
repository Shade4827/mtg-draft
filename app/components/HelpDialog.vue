<script setup lang="ts">
import type { IconName } from "./AppIcon.vue";
import AppIcon from "./AppIcon.vue";

defineProps<{ open: boolean }>();

const emit = defineEmits<{ close: [] }>();

const steps: { icon: IconName; title: string; text: string[] }[] = [
  {
    icon: "plus",
    title: "部屋を作る",
    text: [
      "主催者が表示名を入れて部屋を作ります。",
      "表示されたリンクを友達に送ると、その人がこの部屋へ参加できます。",
    ],
  },
  {
    icon: "enter",
    title: "参加する",
    text: [
      "友達はリンクを開き、自分の表示名を入れて参加します。ログインはありません。",
      "同じブラウザでそのリンクを開き直すと、同じ人として続きに戻れます。",
    ],
  },
  {
    icon: "users",
    title: "始める",
    text: [
      "4人そろったら、主催者が始め方を一度選びます。",
      "「各自が自分のパックを登録して始める」では、各参加者が手元のパックを登録します。「主催者が4人分を登録して始める」では、主催者が4人分を登録して配ります。",
      "選んだ方法は3巡とも同じで、途中では変えられません。始まると、新しい人は参加できません。",
    ],
  },
  {
    icon: "layers",
    title: "パックを登録する",
    text: [
      "各巡のはじめに、その巡のパックを登録します。カード名で1枚ずつ探すか、リストを貼ってまとめて入れます。",
      "セットと番号は無視します。空行と、Deck、Sideboard、About は読み飛ばします。",
      "最初のパックで枚数を確認します。確認した枚数と違っても、気づいたうえで登録できます。4人分がそろうと、その巡のピックが始まります。ピックの前なら、登録し直せます。",
    ],
  },
  {
    icon: "check",
    title: "ピックする",
    text: [
      "自分の番が来たら、1枚選んで確定します。確定する前なら、別のカードを選べます。",
      "確定すると、そのカードが自分のピックになり、残りは次の人の画面へ回ります。カードを手渡す必要はありません。",
      "見えるのは、自分のカードだけです。手元にパックがなければ、前の人が確定するまで待ちます。",
    ],
  },
  {
    icon: "download",
    title: "保存する",
    text: [
      "3巡が終わると、自分が選んだカードをテキストか HTML で保存できます。言語は日本語か英語です。",
      "日本語名がないカードは英語名になります。HTML を開くと、カード画像を Scryfall から読み込みます。",
    ],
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
      <div class="help-body">
        <ol class="flow">
          <li v-for="(step, index) in steps" :key="step.title">
            <div class="step-head">
              <span class="step-icon">
                <AppIcon :name="step.icon" />
              </span>
              <p class="step-title">{{ index + 1 }}. {{ step.title }}</p>
            </div>
            <p v-for="paragraph in step.text" :key="paragraph" class="muted">{{ paragraph }}</p>
          </li>
        </ol>
        <section class="help-block">
          <h3>リストの例</h3>
          <pre class="sample">
1 Lightning Bolt
1 稲妻</pre>
        </section>
        <section class="help-block">
          <h3>途中で閉じたとき</h3>
          <p class="muted">
            開始前に「出る」と、参加者から外れます。主催者が出ると、先に参加した人が主催者になります。
          </p>
          <p class="muted">
            開始後に画面を閉じても、ドラフトは続きます。同じリンクを開けば、自分の番に戻れます。
          </p>
        </section>
        <section class="help-block">
          <h3>部屋の期限</h3>
          <p class="muted">
            最後に部屋の中身が変わってから24時間たつと、部屋は消えます。リンクを開き直しただけでは延びません。
          </p>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-card.help {
  display: flex;
  flex-direction: column;
  width: min(40rem, 100%);
  height: min(92vh, 900px);
  min-height: 0;
  padding: 0;
  overflow: hidden;
}

.modal-head {
  flex: none;
  padding: 1rem 1rem 0.75rem;
  background: #141416;
}

.help-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1.1rem;
  min-height: 0;
  padding: 0 1rem 1.15rem;
  overflow: auto;
  overflow-wrap: anywhere;
}

.flow {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.flow li {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.75rem;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface-2);
}

.step-head {
  display: flex;
  gap: 0.7rem;
  align-items: center;
}

.step-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 10px;
  background: var(--bg-accent);
  color: var(--accent-text);
}

.step-title {
  font-weight: 700;
}

.help-block {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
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
</style>
