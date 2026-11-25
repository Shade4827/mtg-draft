import { toValue, type MaybeRefOrGetter } from "vue";
import { pageMeta, type PageRobots } from "#shared/site";

// title にはページ名だけを渡す。サイト名は titleTemplate が足す。
export function useSiteHead(options?: {
  title?: MaybeRefOrGetter<string | undefined>;
  robots?: MaybeRefOrGetter<PageRobots | undefined>;
  canonical?: boolean;
}): void {
  const route = useRoute();
  useHead(() =>
    pageMeta({
      path: route.path,
      title: options?.title === undefined ? undefined : toValue(options.title),
      robots: options?.robots === undefined ? undefined : toValue(options.robots),
      canonical: options?.canonical,
    }),
  );
}
