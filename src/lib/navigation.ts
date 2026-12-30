import { useCallback, useMemo } from "react";
import { useNavigation, useRouter, type Href } from "expo-router";

const IDENTITY_PARAMS = [
  "id",
  "group",
  "friendId",
  "rideId",
  "mode",
  "conversationId",
  "profileId",
  "blogPostId",
] as const;

const TAB_PATHS = new Set([
  "/(tabs)",
  "/(tabs)/discover",
  "/(tabs)/rides",
  "/(tabs)/messages",
  "/(tabs)/friends",
  "/(tabs)/blog",
  "/discover",
  "/rides",
  "/messages",
  "/friends",
  "/blog",
]);

type NavRoute = {
  name: string;
  params?: Record<string, unknown>;
};

type NavState = {
  type?: string;
  index?: number;
  routes?: NavRoute[];
};

type AnyNav = {
  getParent?: () => AnyNav | undefined;
  getState?: () => NavState | undefined;
};

function getRootStack(navigation: AnyNav): AnyNav {
  let current: AnyNav = navigation;
  let highestStack: AnyNav | null = null;
  while (current) {
    const state = current.getState?.();
    if (state?.type === "stack") highestStack = current;
    const parent = current.getParent?.();
    if (!parent) break;
    current = parent;
  }
  return highestStack ?? current;
}

function normalizePath(rawPath: string): string {
  const withoutQuery = rawPath.split("?")[0] ?? rawPath;
  const trimmed = withoutQuery.replace(/^\/+/, "").replace(/\/+$/, "");
  if (!trimmed) return "index";
  if (trimmed === "profile") return "profile/index";
  if (trimmed === "account") return "account/settings";
  if (TAB_PATHS.has(`/${trimmed}`)) return "(tabs)";
  return trimmed;
}

function pickIdentityParams(params?: Record<string, unknown>): string {
  if (!params) return "";
  const parts: string[] = [];
  for (const key of IDENTITY_PARAMS) {
    const value = params[key];
    if (value === undefined || value === null || value === "") continue;
    parts.push(`${key}=${String(value)}`);
  }
  return parts.join("&");
}

function canonicalRouteKey(routeName: string, params?: Record<string, unknown>): string {
  const normalizedName = normalizePath(routeName);
  if (normalizedName === "(tabs)") return "(tabs)";
  const identity = pickIdentityParams(params);
  return identity ? `${normalizedName}?${identity}` : normalizedName;
}

function extractPathnameAndParams(href: Href): { pathname: string; params: Record<string, unknown> } {
  if (typeof href === "string") {
    const [pathnamePart, queryPart] = href.split("?");
    const params: Record<string, unknown> = {};
    if (queryPart) {
      for (const pair of queryPart.split("&")) {
        const [rawKey, rawValue] = pair.split("=");
        if (rawKey && rawValue !== undefined) {
          params[decodeURIComponent(rawKey)] = decodeURIComponent(rawValue);
        }
      }
    }
    return { pathname: pathnamePart ?? href, params };
  }
  return {
    pathname: href.pathname,
    params: (href.params ?? {}) as Record<string, unknown>,
  };
}

export function isTabHref(href: Href): boolean {
  const { pathname } = extractPathnameAndParams(href);
  const cleaned = pathname.replace(/\/+$/, "") || "/";
  return TAB_PATHS.has(cleaned);
}

function hrefToRouteKey(href: Href): string {
  const { pathname, params } = extractPathnameAndParams(href);
  return canonicalRouteKey(pathname, params);
}

export function useAppRouter() {
  const router = useRouter();
  const navigation = useNavigation();

  const navigateTab = useCallback((href: Href) => {
    const rootStack = getRootStack(navigation as unknown as AnyNav);
    const state = rootStack.getState?.();
    const routes = state?.routes ?? [];
    const currentIndex = typeof state?.index === "number" ? state.index : routes.length - 1;
    const currentRoute = routes[currentIndex];
    if (currentRoute && normalizePath(currentRoute.name) === "(tabs)") {
      router.navigate(href);
      return;
    }
    const hasTabsInStack = routes.slice(0, Math.max(0, currentIndex)).some((route) => normalizePath(route.name) === "(tabs)");
    if (hasTabsInStack) {
      router.dismissTo(href);
      return;
    }
    router.replace(href);
  }, [navigation, router]);

  const push = useCallback((href: Href) => {
    if (isTabHref(href)) {
      navigateTab(href);
      return;
    }
    const rootStack = getRootStack(navigation as unknown as AnyNav);
    const state = rootStack.getState?.();
    const routes = state?.routes ?? [];
    const currentIndex = typeof state?.index === "number" ? state.index : routes.length - 1;
    const targetKey = hrefToRouteKey(href);

    if (currentIndex >= 0 && routes[currentIndex]) {
      const topRoute = routes[currentIndex];
      const topKey = canonicalRouteKey(topRoute.name, topRoute.params as Record<string, unknown> | undefined);
      if (topKey === targetKey) return;
    }

    for (let i = currentIndex - 1; i >= 0; i -= 1) {
      const candidate = routes[i];
      if (!candidate) continue;
      const candidateKey = canonicalRouteKey(candidate.name, candidate.params);
      if (candidateKey === targetKey) {
        router.dismiss(currentIndex - i);
        return;
      }
    }

    router.push(href);
  }, [navigateTab, navigation, router]);

  const back = useCallback((fallback: Href = "/(tabs)/discover") => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(fallback);
  }, [router]);

  const replace = useCallback((href: Href) => {
    router.replace(href);
  }, [router]);

  const dismissTo = useCallback((href: Href) => {
    router.dismissTo(href);
  }, [router]);

  const canGoBack = useCallback(() => router.canGoBack(), [router]);

  return useMemo(() => ({
    push,
    navigateTab,
    replace,
    back,
    dismissTo,
    canGoBack,
    raw: router,
  }), [push, navigateTab, replace, back, dismissTo, canGoBack, router]);
}
