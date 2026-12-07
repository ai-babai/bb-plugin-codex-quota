// @vitest-environment jsdom

import { useComposer } from "@get-bb/plugin-sdk/app";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { loadPluginApp, mountPluginContentScripts, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi, type TestContext } from "vitest";
import type { QuotaAdapter, QuotaReading } from "../lib/quota-adapter";
import { quotaAdapters } from "../lib/quota-adapters";
import { createQuotaPlugin, rpcContract } from "../server";

const providerId = "integration-orbit";
const providerLabel = "Orbit Lab";
const otherProviderId = "provider-without-quota";
const environmentId = "env-orbit";
const hostId = `host-for-${environmentId}`;

async function mountIntegration(onTestFinished: TestContext["onTestFinished"], initialEnvironmentId = environmentId) {
  const now = Date.now();
  const resetsAt = new Date(now + 26 * 60 * 60_000).toISOString();
  const reading = (remaining: number): QuotaReading => ({
    account: {
      plan: "Research",
      observedAt: now,
      windows: [{ id: "orbit-builds", kind: "custom", label: "Build minutes", remaining, resetsAt }],
    },
    error: null,
  });
  const readQuota = vi.fn<ReturnType<QuotaAdapter["create"]>["readQuota"]>()
    .mockImplementation(async ({ refresh }) => reading(refresh ? 22.5 : 37.5));
  const adapter = { id: providerId, label: providerLabel, create: () => ({ readQuota }) } satisfies QuotaAdapter;
  const getEnvironment = vi.fn(async (input: { environmentId: string }) => ({ hostId: `host-for-${input.environmentId}` }));
  const backend = createFakePluginHost({
    pluginId: "codex-quota",
    sdk: { environments: { get: getEnvironment } },
  });
  onTestFinished(() => backend.harness.lifecycle.dispose());
  const app = await loadPluginApp(() => import("../app"));
  const banner = app.composerCustomizations.find(item => item.scopes?.includes("new-thread"))?.banners?.[0];
  if (!banner) throw new Error("Expected the plugin's new-thread composer banner");
  const Banner = banner.component;

  function ComposerFixture() {
    const composer = useComposer();
    return <div data-app-composer-role="primary" data-promptbox-shell="">
      <button type="button" onClick={() => void composer.setSelection({ providerId })}>Select {providerLabel}</button>
      <button type="button" onClick={() => void composer.setSelection({
        providerId, environment: { type: "reuse", environmentId: `${initialEnvironmentId}-next` },
      })}>Select {providerLabel} on another machine</button>
      <button type="button" onClick={() => void composer.setSelection({ providerId: otherProviderId })}>Select other provider</button>
      <Banner />
      <div data-new-thread-footer=""><button type="button" aria-label="Permission mode" /></div>
    </div>;
  }

  createQuotaPlugin([...quotaAdapters, adapter])(backend.bb);
  const scripts = await mountPluginContentScripts(app, { pluginId: "codex-quota" });
  onTestFinished(() => scripts.lifecycle.dispose());
  const resolveSource = vi.fn((input: unknown) => backend.harness.behavior.callRpc("resolveSource", input));
  const callQuota = vi.fn((input: unknown) => backend.harness.behavior.callRpc("quota", input));
  const view = renderSlot({ component: ComposerFixture }, {}, {
    pluginId: "codex-quota",
    experimental_rpcContract: rpcContract,
    rpc: {
      listProviders: input => backend.harness.behavior.callRpc("listProviders", input),
      resolveSource,
      quota: callQuota,
      availableResets: input => backend.harness.behavior.callRpc("availableResets", input),
    },
    settings: { language: "en", refreshIntervalSeconds: 0, refreshOnHover: false, refreshOnPress: true },
    composer: {
      scope: { kind: "new-thread", projectId: "project-orbit" },
      selection: { providerId: otherProviderId, environment: { type: "reuse", environmentId: initialEnvironmentId } },
    },
  });
  onTestFinished(() => view.lifecycle.unmount());
  return { backend, callQuota, getEnvironment, reading, readQuota, resetsAt, resolveSource, view };
}

function selectProvider(name: string) {
  fireEvent.click(screen.getByRole("button", { name: `Select ${name}` }));
}

it("shows a registered collector's custom limit in a new chat whatever provider it uses", async ({ onTestFinished }) => {
  const { callQuota, getEnvironment, reading, readQuota, resetsAt, resolveSource } = await mountIntegration(onTestFinished);
  const ring = await screen.findByRole("button", { name: "Subscription limits: Orbit Lab, Build minutes 22.5%" });
  expect(screen.getByRole("button", { name: "Permission mode" }).nextElementSibling?.contains(ring)).toBe(true);

  fireEvent.pointerOver(ring, { pointerType: "mouse" });
  const panel = await screen.findByRole("dialog", { name: "Subscription limits" });
  const card = within(panel);
  expect(card.getByRole("heading", { name: "Orbit Lab · Research" })).toBeTruthy();
  expect(card.getByRole("meter", { name: "Build minutes: left" }).getAttribute("aria-valuenow")).toBe("22.5");
  expect(card.getByText("Resets in")).toBeTruthy();
  expect(panel.querySelector("time")?.dateTime).toBe(resetsAt);
  expect(card.queryByRole("button", { name: /Available resets/i })).toBeNull();

  // One fresh read when the indicator first shows the subscription, on the chat's machine.
  expect(readQuota).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ hostId, environmentId, refresh: true }));
  expect(getEnvironment).toHaveBeenCalledWith({ environmentId });
  expect(resolveSource).toHaveBeenCalledWith({ providerId, environmentId });
  const { sourceKey } = rpcContract.resolveSource.output.parse(
    await resolveSource.mock.results[resolveSource.mock.calls.findIndex(([input]) => (input as { providerId: string }).providerId === providerId)].value);
  const orbitCalls = callQuota.mock.calls.filter(([input]) => (input as { providerId: string }).providerId === providerId);
  expect(orbitCalls).toEqual([[{ providerId, environmentId, expectedSourceKey: sourceKey, refresh: true }]]);
  await expect(callQuota.mock.results[callQuota.mock.calls.indexOf(orbitCalls[0])].value).resolves.toStrictEqual(reading(22.5));
});

it("drops the previous machine's quota and its late refresh when the composer selects another machine", async ({ onTestFinished }) => {
  const initialEnvironmentId = "env-orbit-switch";
  const nextEnvironmentId = `${initialEnvironmentId}-next`;
  const { readQuota, reading, resolveSource } = await mountIntegration(onTestFinished, initialEnvironmentId);
  let finishPrevious!: (value: QuotaReading) => void;
  let finishCurrent!: (value: QuotaReading) => void;
  readQuota.mockReset();
  readQuota.mockResolvedValueOnce(reading(37.5))
    .mockImplementationOnce(() => new Promise(resolve => { finishPrevious = resolve; }))
    .mockImplementationOnce(() => new Promise(resolve => { finishCurrent = resolve; }));

  const first = await screen.findByRole("button", { name: /Orbit Lab, Build minutes 37\.5%/ });
  fireEvent.click(first);
  await waitFor(() => expect(readQuota).toHaveBeenCalledTimes(2));

  selectProvider(`${providerLabel} on another machine`);
  await waitFor(() => expect(readQuota).toHaveBeenCalledTimes(3));
  expect(screen.queryByRole("button", { name: /37\.5%/ })).toBeNull();
  expect(resolveSource).toHaveBeenCalledWith({ providerId, environmentId: nextEnvironmentId });

  await act(async () => { finishCurrent(reading(59)); });
  const ring = await screen.findByRole("button", { name: /Orbit Lab, Build minutes 59%/ });
  await act(async () => { finishPrevious(reading(91)); });
  expect(screen.getByRole("button", { name: /Orbit Lab, Build minutes 59%/ })).toBe(ring);
  expect(screen.queryByRole("button", { name: /91%/ })).toBeNull();
});
