declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<{}, {}, unknown>;
  export default component;
}

declare module "lucide-vue-next/dist/esm/icons/*" {
  import type { FunctionalComponent } from "vue";
  import type { LucideProps } from "lucide-vue-next";
  const icon: FunctionalComponent<LucideProps>;
  export default icon;
}
