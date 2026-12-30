<script setup lang="ts">
import { onBeforeUnmount } from "vue";

let stop = (): void => {};
let cancelled = false;
let active: HTMLCanvasElement | null = null;

// クライアント専用コンポーネントは、マウント後の再描画で canvas を出す。
// onMounted の時点では要素がまだ無いので、ref が付いたときに初期化する。
function bindCanvas(element: Element | null): void {
  if (element === active) return;
  stop();
  stop = () => {};
  active = null;
  if (!(element instanceof HTMLCanvasElement) || cancelled || import.meta.client === false) return;
  active = element;
  const node = element;
  void import("../display/shader-background")
    .then(({ mountShaderBackground }) => {
      if (cancelled || active !== node) return;
      stop = mountShaderBackground(node);
    })
    .catch(() => {
      node.hidden = true;
    });
}

onBeforeUnmount(() => {
  cancelled = true;
  stop();
});
</script>

<template>
  <canvas :ref="bindCanvas" class="shader-background" aria-hidden="true" />
</template>

<style scoped>
.shader-background {
  position: fixed;
  inset: 0;
  z-index: -1;
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  background: var(--bg);
}

.shader-background[hidden] {
  display: none;
}
</style>
