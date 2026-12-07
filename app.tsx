import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { definePluginApp, useComposer, useSettings } from "@get-bb/plugin-sdk/app";
import { environmentLocation, registerSidebarQuota } from "./lib/sidebar-quota";
import { SubscriptionsQuota, type QuotaScope } from "./lib/subscriptions";
import { mountUsageFooter } from "./lib/usage-footer";

/** A new chat reads the machine it is about to use. */
function DraftQuotaDisk() {
  const { selection } = useComposer();
  const scope = environmentLocation(selection?.environment);
  const key = scope ? JSON.stringify(scope) : null;
  // Keep identity across composer edits.
  const stable = useMemo<QuotaScope | null>(() => key ? JSON.parse(key) : null, [key]);
  return stable ? <QuotaFooter key={key} scope={stable} /> : null;
}

/** An existing chat reads its own machine, whatever provider it uses. */
function QuotaDisk() {
  const composer = useComposer();
  const threadId = composer.scope.kind === "thread" ? composer.scope.threadId : null;
  const scope = useMemo(() => threadId ? { threadId } : null, [threadId]);
  return scope ? <QuotaFooter key={threadId} scope={scope} /> : null;
}

function QuotaFooter({ scope }: { scope: QuotaScope }) {
  const { values } = useSettings();
  return values?.showInChat === false ? null : <ChatRing scope={scope} />;
}

function ChatRing({ scope }: { scope: QuotaScope }) {
  const { origin, target } = useFooterTarget();
  return <><span ref={origin} data-codex-quota-origin="" className="hidden" />{target &&
    createPortal(<SubscriptionsQuota scope={scope} surface="chat" />, target)}</>;
}

function useFooterTarget() {
  const origin = useRef<HTMLSpanElement>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const placed = (event: Event) => {
      const detail = (event as CustomEvent<{ origin: HTMLElement; target: HTMLElement | null }>).detail;
      if (detail?.origin === origin.current) setTarget(detail.target);
    };
    document.addEventListener("codex-quota:footer-placed", placed);
    document.dispatchEvent(new Event("codex-quota:place-footer"));
    return () => document.removeEventListener("codex-quota:footer-placed", placed);
  }, []);
  return { origin, target };
}

export default definePluginApp((app) => {
  registerSidebarQuota(app, SubscriptionsQuota);
  app.composer.customize({ id: "draft-quota", scopes: ["new-thread"], banners: [{ id: "disk", chrome: "bare", component: DraftQuotaDisk }] });
  app.contentScripts.register({ id: "quota-footer", mount: mountUsageFooter });
  app.composer.customize({ id: "quota-disk", scopes: ["thread"], banners: [{ id: "disk", chrome: "bare", component: QuotaDisk }] });
});
