<script setup lang="ts">
defineProps<{
  direction: "ccw" | "cw";
  title: string;
  caption: string;
}>();

const seats = [
  { n: 1, x: 110, y: 36 },
  { n: 2, x: 36, y: 110 },
  { n: 3, x: 110, y: 184 },
  { n: 4, x: 184, y: 110 },
] as const;
</script>

<template>
  <figure class="pass-figure">
    <figcaption>{{ title }}</figcaption>
    <svg viewBox="0 0 220 220" role="img" :aria-label="caption">
      <circle v-for="seat in seats" :key="seat.n" class="seat" :cx="seat.x" :cy="seat.y" r="18" />
      <text v-for="seat in seats" :key="`n-${seat.n}`" :x="seat.x" :y="seat.y + 5">
        {{ seat.n }}
      </text>
      <template v-if="direction === 'ccw'">
        <path class="arrow" d="M92 50C58 58 42 82 40 96" />
        <path class="arrow head" d="M32 86l8 16 14-6" />
      </template>
      <template v-else>
        <path class="arrow" d="M128 50C162 58 178 82 180 96" />
        <path class="arrow head" d="M188 86l-8 16-14-6" />
      </template>
    </svg>
    <p class="muted">{{ caption }}</p>
  </figure>
</template>

<style scoped>
.pass-figure {
  margin: 0;
}

figcaption {
  margin-bottom: 0.35rem;
  font-weight: 700;
}

svg {
  width: min(100%, 220px);
  height: auto;
}

.seat {
  fill: var(--surface-2);
  stroke: var(--ink);
  stroke-width: 2;
}

text {
  fill: var(--ink);
  font-size: 14px;
  font-weight: 700;
  text-anchor: middle;
}

.arrow {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
