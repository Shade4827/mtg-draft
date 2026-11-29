<script setup lang="ts">
import type { FunctionalComponent } from "vue";
import type { LucideProps } from "lucide-vue-next";
import Plus from "lucide-vue-next/dist/esm/icons/plus";
import LogIn from "lucide-vue-next/dist/esm/icons/log-in";
import Copy from "lucide-vue-next/dist/esm/icons/copy";
import Check from "lucide-vue-next/dist/esm/icons/check";
import Download from "lucide-vue-next/dist/esm/icons/download";
import LogOut from "lucide-vue-next/dist/esm/icons/log-out";
import UserX from "lucide-vue-next/dist/esm/icons/user-x";
import Layers from "lucide-vue-next/dist/esm/icons/layers";
import Search from "lucide-vue-next/dist/esm/icons/search";
import CircleQuestionMark from "lucide-vue-next/dist/esm/icons/circle-question-mark";
import X from "lucide-vue-next/dist/esm/icons/x";
import FileText from "lucide-vue-next/dist/esm/icons/file-text";
import Users from "lucide-vue-next/dist/esm/icons/users";
import Crown from "lucide-vue-next/dist/esm/icons/crown";
import TriangleAlert from "lucide-vue-next/dist/esm/icons/triangle-alert";
import Info from "lucide-vue-next/dist/esm/icons/info";
import Pencil from "lucide-vue-next/dist/esm/icons/pencil";
import Orbit from "lucide-vue-next/dist/esm/icons/orbit";
import Eye from "lucide-vue-next/dist/esm/icons/eye";

const icons = {
  plus: Plus,
  enter: LogIn,
  copy: Copy,
  check: Check,
  download: Download,
  leave: LogOut,
  kick: UserX,
  layers: Layers,
  search: Search,
  help: CircleQuestionMark,
  close: X,
  file: FileText,
  users: Users,
  star: Crown,
  alert: TriangleAlert,
  info: Info,
  pencil: Pencil,
  orbit: Orbit,
  eye: Eye,
} satisfies Record<string, FunctionalComponent<LucideProps>>;

export type IconName = keyof typeof icons;

defineProps<{ name: IconName }>();
</script>

<template>
  <component :is="icons[name]" class="icon" :size="18" aria-hidden="true" />
</template>
