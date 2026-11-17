import type { Meta, StoryObj } from "@storybook/vue3-vite";
import HomeScreen from "../app/components/HomeScreen.vue";
import { createErrorText } from "../app/display/home-screen";
import { homeReady } from "./fixtures";

const meta = {
  title: "トップ",
  component: HomeScreen,
} satisfies Meta<typeof HomeScreen>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Initial: Story = {
  name: "初期表示",
  args: homeReady,
};

export const Help: Story = {
  name: "使い方",
  args: { ...homeReady, helpOpen: true },
};

export const Creating: Story = {
  name: "ルームを作成しています",
  args: { ...homeReady, displayName: "アカリ", creating: true },
};

export const InvalidName: Story = {
  name: "表示名が不正",
  args: {
    ...homeReady,
    createError: createErrorText({ statusMessage: "invalid_name" }),
  },
};

export const RoomsUnavailable: Story = {
  name: "ルームに接続できない",
  args: {
    ...homeReady,
    displayName: "アカリ",
    createError: createErrorText({ statusMessage: "rooms_unavailable" }),
  },
};

export const CreateFailed: Story = {
  name: "ルームを作成できない",
  args: {
    ...homeReady,
    displayName: "アカリ",
    createError: createErrorText({}),
  },
};

export const NoCardData: Story = {
  name: "カードデータ未取り込み",
  args: {
    ...homeReady,
    meta: { updatedAt: null, scryfallUpdatedAt: null, cardCount: 0 },
  },
};

export const MetaUnavailable: Story = {
  name: "カードデータベースに接続できない",
  args: { ...homeReady, meta: null, metaError: true },
};
