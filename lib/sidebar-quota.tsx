import { useEffect, useLayoutEffect, useMemo, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import {
  experimental_usePluginId, useBbContext, useComposer, useSettings,
  type ComposerSelection, type PluginAppBuilder, type PluginComposerApi,
} from "@get-bb/plugin-sdk/app";
import type { QuotaScope } from "./subscriptions";

type QuotaComponent = ComponentType<{ scope: QuotaScope; surface: "sidebar" }>;

export function environmentLocation(environment: ComposerSelection["environment"]): QuotaScope | null {
  switch (environment?.type) {
    case "reuse": return environment.environmentId ? { environmentId: environment.environmentId } : null;
    case "host": return environment.hostId ? { hostId: environment.hostId } : null;
    case "provider": return environment.machine?.type === "existing" && environment.machine.hostId
      ? { hostId: environment.machine.hostId } : null;
    default: return null;
  }
}

function composerScope(composer: PluginComposerApi): QuotaScope | null {
  return composer.scope.kind === "new-thread"
    ? environmentLocation(composer.selection?.environment) : { threadId: composer.scope.threadId };
}

/** The focused composer's chat or chosen machine, else the routed chat. System pages have neither. */
function useSidebarScope(enabled: boolean) {
  const current = useComposer();
  const { threadId } = useBbContext();
  const scope = composerScope(current) ?? (current.scope.kind !== "new-thread" && threadId ? { threadId } : null);
  const key = scope ? JSON.stringify(scope) : null;
  // Keep identity across composer edits.
  const stable = useMemo<QuotaScope | null>(() => key ? JSON.parse(key) : null, [key]);
  return enabled ? stable : null;
}

function panelVisible(panel: HTMLElement | null) {
  if (!panel || document.hidden || panel.hidden || panel.getAttribute("aria-hidden") === "true") return false;
  if (panel.getAttribute("role") === "dialog" &&
    document.querySelector('[data-sidebar="inset"]')?.getAttribute("data-sidebar-shelf") !== "open") return false;
  if (panel.closest('[data-collapsible="offcanvas"]')) return false;
  const style = getComputedStyle(panel);
  return style.display !== "none" && style.visibility !== "hidden";
}

function railSettings() {
  // Observed BB rail DOM, wide and mobile shelf. Do not claim the exclusive
  // navigation-provider slot, or accidentally insert into the top-list footer.
  const rails = document.querySelectorAll<HTMLElement>('[data-sidebar-navigation-placement="rail"]');
  for (const rail of rails) {
    const grid = rail.parentElement;
    const footer = grid?.querySelector<HTMLElement>(":scope > .col-start-1.row-start-2");
    const settings = footer?.querySelector<HTMLButtonElement>(":scope > button");
    if (!footer || !settings) continue;
    const panel = rail.closest<HTMLElement>('[data-sidebar="panel"]');
    if (!panelVisible(panel)) continue;
    return { footer, settings };
  }
  return null;
}

/** Mounts only a plugin-owned anchor; restores the host footer on removal. */
export function mountSidebarQuota(pluginId: string, onTarget: (target: HTMLElement | null) => void) {
  let placement: { footer: HTMLElement; settings: HTMLElement; direction: string; priority: string } | null = null;
  let anchor: HTMLSpanElement | null = null;
  let frame = 0;
  function clear() {
    if (!anchor) return;
    onTarget(null);
    anchor.remove();
    anchor = null;
    if (placement?.footer.style.flexDirection === "column") {
      if (placement.direction) placement.footer.style.setProperty("flex-direction", placement.direction, placement.priority);
      else placement.footer.style.removeProperty("flex-direction");
    }
    placement = null;
  }
  function place() {
    const next = railSettings();
    if (!next) { clear(); return; }
    if (next.footer === placement?.footer && next.settings === placement.settings && anchor?.isConnected) {
      if (anchor.nextElementSibling !== next.settings) next.settings.before(anchor);
      return;
    }
    clear();
    placement = { ...next, direction: next.footer.style.getPropertyValue("flex-direction"),
      priority: next.footer.style.getPropertyPriority("flex-direction") };
    next.footer.style.flexDirection = "column";
    anchor = document.createElement("span");
    anchor.dataset.bbPluginRoot = "";
    anchor.dataset.bbPlugin = pluginId;
    anchor.dataset.codexQuotaSidebar = "";
    // The shared trigger is 32px with -4px margins. This supplies a full rail
    // control row without changing its hover, keyboard or popover behavior.
    Object.assign(anchor.style, { display: "none", alignItems: "center", justifyContent: "center",
      width: "var(--bb-sidebar-control-size, 32px)", minHeight: "36px", flexShrink: "0" });
    next.settings.before(anchor);
    onTarget(anchor);
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); };
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true,
    attributeFilter: ["class", "style", "hidden", "aria-hidden", "data-state", "data-collapsible", "data-sidebar-shelf"] });
  window.addEventListener("resize", schedule);
  document.addEventListener("visibilitychange", schedule);
  place();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", schedule);
    document.removeEventListener("visibilitychange", schedule);
    clear();
  };
}

function SidebarQuota({ Quota }: { Quota: QuotaComponent }) {
  const { values } = useSettings();
  const pluginId = experimental_usePluginId();
  const enabled = values?.showInSidebar !== false;
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (enabled) return mountSidebarQuota(pluginId, setTarget);
  }, [enabled, pluginId]);
  const scope = useSidebarScope(enabled && target !== null);
  useLayoutEffect(() => {
    if (target) target.style.display = scope ? "flex" : "none";
  }, [target, scope]);
  return enabled && target && scope
    ? createPortal(<Quota key={JSON.stringify(scope)} scope={scope} surface="sidebar" />, target) : null;
}

/** Call inside definePluginApp; SubscriptionsQuota supplies the indicator and card. */
export function registerSidebarQuota(app: PluginAppBuilder, Quota: QuotaComponent) {
  app.slots.experimental_appOverlay({ id: "sidebar-quota", component: () => <SidebarQuota Quota={Quota} /> });
}
