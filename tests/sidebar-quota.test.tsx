// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ComposerSelection, PluginAppBuilder, PluginComposerApi } from "@get-bb/plugin-sdk/app";
import type { ComponentType } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { QuotaScope } from "../lib/subscriptions";

const state = vi.hoisted(() => ({
  settings: {} as Record<string, boolean>,
  composer: { scope: { kind: "thread", threadId: "main" }, selection: { providerId: "codex" } } as PluginComposerApi,
  composers: [] as PluginComposerApi[],
  context: { threadId: "main" as string | null },
  sdk: { threads: { get: vi.fn() } },
  rpc: { call: vi.fn() },
}));
vi.mock("@get-bb/plugin-sdk/app", () => ({
  experimental_usePluginId: () => "codex-quota",
  useSettings: () => ({ values: state.settings }),
  useComposer: () => state.composer,
  useComposers: () => state.composers,
  useBbContext: () => state.context,
  useSdk: () => state.sdk,
  useRpc: () => state.rpc,
  useRealtimeConnectionState: () => "connected",
}));
import { environmentLocation, mountSidebarQuota, registerSidebarQuota } from "../lib/sidebar-quota";

function select(selection: ComposerSelection) {
  state.composer = { ...state.composer, selection };
}

let dispose: (() => void) | undefined;
const anchorSelector = "[data-codex-quota-sidebar]";

function rail(mobile = false) {
  const panel = document.createElement("div");
  panel.dataset.sidebar = "panel";
  if (mobile) { panel.setAttribute("role", "dialog"); panel.dataset.state = "open"; }
  panel.innerHTML = `<div data-sidebar="sidebar"><div>
    <nav data-sidebar-navigation-placement="rail"></nav>
    <div class="col-start-1 row-start-2"><button aria-label="Settings"></button></div>
  </div></div>`;
  const inset = document.createElement("main");
  inset.dataset.sidebar = "inset";
  inset.dataset.sidebarShelf = "open";
  document.body.append(panel, inset);
  return { panel, inset, footer: panel.querySelector<HTMLElement>(".row-start-2")!, settings: panel.querySelector("button")! };
}

function showQuota() {
  let Overlay: ComponentType = () => null;
  const Quota = ({ scope }: { scope: QuotaScope }) => <button aria-label="Quota">{JSON.stringify(scope)}</button>;
  const register = vi.fn(({ component }: { component: ComponentType }) => { Overlay = component; });
  registerSidebarQuota({ slots: { experimental_appOverlay: register } } as unknown as PluginAppBuilder, Quota);
  expect(register).toHaveBeenCalledWith(expect.objectContaining({ id: "sidebar-quota" }));
  const result = render(<Overlay />);
  return { ...result, update: () => result.rerender(<Overlay />) };
}

beforeEach(() => {
  state.settings = {};
  state.composer = { scope: { kind: "thread", threadId: "main" }, selection: { providerId: "codex" } } as PluginComposerApi;
  state.composers = [];
  state.context.threadId = "main";
  state.sdk.threads.get.mockReset();
  state.rpc = { call: vi.fn().mockResolvedValue({ providers: [{ id: "codex", label: "Codex", capabilities: { resets: true } }] }) };
});
afterEach(() => { cleanup(); dispose?.(); dispose = undefined; document.body.replaceChildren(); });

it("places one shared control above Settings by default, independently of the chat ring", async () => {
  const layout = rail();
  state.settings.showInChat = false;
  const view = showQuota();
  expect(await screen.findByRole("button", { name: "Quota" })).toBeTruthy();
  const anchor = document.querySelector(anchorSelector)!;
  expect(anchor.nextElementSibling).toBe(layout.settings);
  expect(layout.footer.style.flexDirection).toBe("column");
  expect(anchor.getAttribute("data-bb-plugin")).toBe("codex-quota");
  expect(anchor.textContent).toBe('{"threadId":"main"}');
  expect(state.sdk.threads.get).not.toHaveBeenCalled();
  state.settings.showInSidebar = false;
  view.update();
  expect(screen.queryByRole("button", { name: "Quota" })).toBeNull();
  expect(document.querySelector(anchorSelector)).toBeNull();
  expect(layout.footer.style.flexDirection).toBe("");
  state.settings.showInSidebar = true;
  view.update();
  expect(await screen.findByRole("button", { name: "Quota" })).toBeTruthy();
});

it("follows the live rail when rebuilt and restores the footer's original inline style", async () => {
  const first = rail();
  first.footer.style.setProperty("flex-direction", "row-reverse", "important");
  const targets: (HTMLElement | null)[] = [];
  dispose = mountSidebarQuota("codex-quota", target => targets.push(target));
  expect(first.settings.previousElementSibling?.matches(anchorSelector)).toBe(true);
  first.panel.remove();
  const second = rail();
  await waitFor(() => expect(second.settings.previousElementSibling?.matches(anchorSelector)).toBe(true));
  expect(first.footer.style.flexDirection).toBe("row-reverse");
  expect(first.footer.style.getPropertyPriority("flex-direction")).toBe("important");
  expect(document.querySelectorAll(anchorSelector)).toHaveLength(1);
  dispose();
  expect(targets.at(-1)).toBeNull();
  expect(second.footer.style.flexDirection).toBe("");
  expect(second.settings.isConnected).toBe(true);
});

it("unmounts quota when the mobile shelf closes or the desktop sidebar is hidden", async () => {
  const { panel, inset } = rail(true);
  showQuota();
  expect(await screen.findByRole("button", { name: "Quota" })).toBeTruthy();
  inset.dataset.sidebarShelf = "closed";
  await waitFor(() => expect(screen.queryByRole("button", { name: "Quota" })).toBeNull());
  expect(document.querySelector(anchorSelector)).toBeNull();
  inset.dataset.sidebarShelf = "open";
  expect(await screen.findByRole("button", { name: "Quota" })).toBeTruthy();
  panel.dataset.collapsible = "offcanvas";
  await waitFor(() => expect(screen.queryByRole("button", { name: "Quota" })).toBeNull());
  panel.dataset.collapsible = "rail";
  expect(await screen.findByRole("button", { name: "Quota" })).toBeTruthy();
});

it("does not decorate a top-list footer or resolve context while the sidebar is hidden", () => {
  const { panel } = rail();
  panel.querySelector("nav")!.dataset.sidebarNavigationPlacement = "list";
  select({ providerId: "other" });
  showQuota();
  expect(document.querySelector(anchorSelector)).toBeNull();
  expect(state.sdk.threads.get).not.toHaveBeenCalled();
});

it("follows the focused composer's chat whatever provider it uses", async () => {
  rail();
  select({ providerId: "other" });
  expect((await (async () => { showQuota(); return screen.findByRole("button", { name: "Quota" }); })()).textContent).toBe('{"threadId":"main"}');
  expect(state.sdk.threads.get).not.toHaveBeenCalled();
});

it("shows the limits of an explicitly selected machine on a new chat of any provider", async () => {
  rail();
  state.context.threadId = null;
  state.composer.scope = { kind: "new-thread", projectId: null };
  select({ providerId: "other", environment: { type: "host", hostId: "selected-machine", workspace: { type: "unmanaged", path: null } } });
  const view = showQuota();
  expect((await screen.findByRole("button", { name: "Quota" })).textContent).toBe('{"hostId":"selected-machine"}');
  select({ providerId: "other", environment: { type: "host", workspace: { type: "unmanaged", path: null } } });
  view.update();
  expect(screen.queryByRole("button", { name: "Quota" })).toBeNull();
  expect(document.querySelector<HTMLElement>(anchorSelector)?.style.display).toBe("none");
  expect(state.sdk.threads.get).not.toHaveBeenCalled();
});

it("moves to the next chat at once and hides on a page without a chat or machine", async () => {
  rail();
  const view = showQuota();
  expect((await screen.findByRole("button", { name: "Quota" })).textContent).toBe('{"threadId":"main"}');
  state.context.threadId = "next";
  state.composer = { ...state.composer, scope: { kind: "thread", threadId: "next" } };
  view.update();
  expect(screen.getByRole("button", { name: "Quota" }).textContent).toBe('{"threadId":"next"}');
  state.context.threadId = null;
  state.composer = { ...state.composer, scope: { kind: "new-thread", projectId: null }, selection: { providerId: "codex" } };
  view.update();
  expect(screen.queryByRole("button", { name: "Quota" })).toBeNull();
});

it("maps only explicitly known environments and machines", () => {
  expect(environmentLocation({ type: "reuse", environmentId: "env" })).toEqual({ environmentId: "env" });
  expect(environmentLocation({ type: "provider", environmentProviderId: "remote", inputs: {}, machine: { type: "existing", hostId: "remote-host" } })).toEqual({ hostId: "remote-host" });
  expect(environmentLocation({ type: "project-default" })).toBeNull();
  expect(environmentLocation(undefined)).toBeNull();
});
