import type { Meta, StoryObj } from "@storybook/vue3-vite";
import RejoinScreen from "../app/components/RejoinScreen.vue";

const meta = {
  title: "退出",
  component: RejoinScreen,
} satisfies Meta<typeof RejoinScreen>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Ready: Story = {
  name: "再入室",
  args: { displayName: "アカリ", error: "" },
};

export const Gone: Story = {
  name: "部屋がない",
  args: { displayName: "アカリ", error: "この部屋はもうありません。" },
};
