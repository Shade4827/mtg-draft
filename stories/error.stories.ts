import type { Meta, StoryObj } from "@storybook/vue3-vite";
import ErrorScreen from "../app/components/ErrorScreen.vue";

const meta = {
  title: "エラー",
  component: ErrorScreen,
} satisfies Meta<typeof ErrorScreen>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Missing: Story = {
  name: "ページが見つからない",
  args: { statusCode: 404 },
};

export const Failed: Story = {
  name: "表示できない",
  args: { statusCode: 500 },
};
