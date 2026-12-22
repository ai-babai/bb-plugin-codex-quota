import { createHmac, randomBytes } from "node:crypto";
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import {
  quotaReadingSchema, type QuotaAdapter, type QuotaCollector, type QuotaReading, type QuotaScope, type QuotaSourceIdentity,
} from "./lib/quota-adapter";
import { quotaAdapters } from "./lib/quota-adapters";
import { listMethod, listResources, usageCollector } from "./lib/provider-usage";
import { resetContract } from "./lib/reset-contract";

export type { QuotaWindow } from "./lib/quota-adapter";

const quotaProviderSchema = z.object({
  id: z.string(),
  label: z.string(),
  brand: z.string(),
  capabilities: z.object({ resets: z.boolean() }),
});
export type QuotaProvider = z.infer<typeof quotaProviderSchema>;
export type Quota = QuotaReading;
const locationSchema = z.union([
  z.object({ threadId: z.string().min(1) }),
  z.object({ environmentId: z.string().min(1) }),
  z.object({ hostId: z.string().min(1) }),
]).and(z.object({ providerId: z.string().min(1).optional() }));
export type QuotaLocation = z.infer<typeof locationSchema>;
const expectedSourceKeySchema = z.string().min(1).optional();
export const rpcContract = defineRpcContract({
  listProviders: { input: z.object({}).strict(), output: z.object({ providers: z.array(quotaProviderSchema) }) },
  resolveSource: { input: locationSchema, output: z.object({ sourceKey: z.string().nullable() }) },
  availableResets: {
    input: locationSchema.and(z.object({ includeExpiries: z.boolean().optional(), expectedSourceKey: expectedSourceKeySchema })),
    output: resetContract.availableResets.output,
  },
  quota: {
    input: locationSchema.and(z.object({ refresh: z.boolean().default(false), expectedSourceKey: expectedSourceKeySchema })),
    output: quotaReadingSchema,
  },
});

type RegisteredCollector = { provider: QuotaProvider; collector: QuotaCollector };
type QuotaTarget = RegisteredCollector & { scope: QuotaScope };
type Registry = ReturnType<typeof createRegistry>;

/** A provider's own usage plugin keeps the bare provider ID; any other publisher is namespaced. */
function subscriptionId(pluginId: string, providerId: string) {
  return pluginId === `provider-${providerId}` ? providerId : `${pluginId}:${providerId}`;
}

/**
 * Collectors written for this plugin come first. Every other account published through BB's
 * `provider-usage.v1` contract joins automatically, so a new provider needs no code here.
 */
function createRegistry(bb: BbPluginApi, adapters: readonly QuotaAdapter[]) {
  const own = new Map<string, RegisteredCollector>();
  for (const adapter of adapters) {
    const { id, label, brand = id } = adapter;
    if (own.has(id)) throw new Error(`Duplicate quota provider: ${id}`);
    const collector = adapter.create(bb);
    const provider = { id, label, brand, capabilities: { resets: Boolean(collector.readAvailableResets) } };
    own.set(id, { collector, provider });
  }

  // Concurrent lookups share one discovery pass. It takes no caller's abort signal: one closed
  // page must not cut the list short for the others.
  let published = new Map<string, ReadonlyMap<string, RegisteredCollector>>();
  let pending: Promise<void> | null = null;
  function discover() {
    pending ??= scan().finally(() => { pending = null; });
    return pending;
  }

  /** A plugin that is gone takes its subscriptions along; one that is present keeps those it reported. */
  async function scan() {
    let methods: { pluginId: string }[];
    try {
      methods = await bb.sdk.plugins.experimental_discoverRpc({ method: listMethod });
    } catch { return; }
    const pluginIds = [...new Set(methods.map(method => method.pluginId))];
    published = new Map(await Promise.all(pluginIds.map(async pluginId => [pluginId, await publishedBy(pluginId)] as const)));
  }

  async function publishedBy(pluginId: string) {
    const collectors = new Map(published.get(pluginId));
    try {
      const { resources } = await listResources(bb, pluginId);
      for (const { providerId, label = providerId } of resources) {
        const id = subscriptionId(pluginId, providerId);
        if (own.has(id) || collectors.has(id)) continue;
        collectors.set(id, {
          provider: { id, label, brand: providerId, capabilities: { resets: false } },
          collector: usageCollector(bb, { pluginId, providerId }, label),
        });
      }
    } catch { /* Keep what this plugin reported before. */ }
    return collectors;
  }

  function all() {
    return new Map([own, ...published.values()].flatMap(collectors => [...collectors]));
  }

  return {
    async list() {
      await discover();
      return [...all().values()].map(({ provider }) => provider);
    },
    async get(id: string) {
      if (!all().has(id)) await discover();
      return all().get(id);
    },
  };
}

async function resolveEnvironmentTarget(
  bb: BbPluginApi, registered: RegisteredCollector | undefined, scope: { environmentId: string; threadId?: string },
): Promise<QuotaTarget | null> {
  if (!registered) return null;
  const { hostId } = await bb.sdk.environments.get({ environmentId: scope.environmentId });
  return hostId ? { ...registered, scope: { ...scope, hostId } } : null;
}

// A queued first turn can have a selected machine before BB creates its environment.
// The dispatch context supplies that machine even when a different plugin holds the turn.
function observePendingHosts(bb: BbPluginApi) {
  const hosts = new Map<string, string>();
  bb.experimental_hooks.on("message.dispatch", ({ thread, host }) => {
    if (thread.status === "pending" && !thread.environmentId && host) hosts.set(thread.id, host.id);
    else hosts.delete(thread.id);
    return { action: "proceed" };
  });
  for (const event of ["thread.active", "thread.failed", "thread.archived", "thread.deleted"] as const) {
    bb.events.on(event, ({ thread }) => { hosts.delete(thread.id); });
  }
  return hosts;
}

// Any subscription can be read for a chat: the chat only supplies the machine.
async function resolveTarget(
  bb: BbPluginApi, registry: Registry, location: QuotaLocation, pendingHosts: ReadonlyMap<string, string>,
): Promise<QuotaTarget | null> {
  if ("threadId" in location) {
    const { threadId, providerId } = location;
    const thread = await bb.sdk.threads.get({ threadId });
    const registered = await registry.get(providerId ?? thread.providerId);
    if (thread.environmentId) return resolveEnvironmentTarget(bb, registered, { threadId, environmentId: thread.environmentId });
    const hostId = pendingHosts.get(threadId);
    return registered && hostId ? { ...registered, scope: { threadId, hostId } } : null;
  }

  const registered = await registry.get(location.providerId ?? "codex");
  if ("environmentId" in location) return resolveEnvironmentTarget(bb, registered, { environmentId: location.environmentId });
  return registered ? { ...registered, scope: { hostId: location.hostId } } : null;
}

function sourceKeyFor(secret: Buffer, target: QuotaTarget, source?: QuotaSourceIdentity | null) {
  const { hostId, environmentId, threadId } = target.scope;
  let identity;
  if (target.collector.resolveSource) {
    if (!source) return null;
    identity = ["resource", source.resourceId, source.accountKey];
  } else {
    identity = ["scope", environmentId ?? null, threadId ?? null];
  }
  const keyMaterial = JSON.stringify([target.provider.id, hostId, ...identity]);
  return createHmac("sha256", secret).update(keyMaterial).digest("base64url");
}

function matchesSource(secret: Buffer, target: QuotaTarget, expected?: string, source?: QuotaSourceIdentity | null) {
  return expected === undefined || sourceKeyFor(secret, target, source) === expected;
}

async function lookupSource(target: QuotaTarget, signal: AbortSignal) {
  return target.collector.resolveSource?.({ ...target.scope, signal });
}

export function createQuotaPlugin(adapters: readonly QuotaAdapter[]) {
  return (bb: BbPluginApi) => registerPlugin(bb, adapters);
}

function registerPlugin(bb: BbPluginApi, adapters: readonly QuotaAdapter[]) {
  const registry = createRegistry(bb, adapters);
  const sourceSecret = randomBytes(32);
  const pendingHosts = observePendingHosts(bb);
  bb.settings.define({
    showInChat: { type: "boolean", label: "Show in chat", default: true },
    showInSidebar: { type: "boolean", label: "Show in left sidebar", default: true },
    refreshIntervalSeconds: {
      type: "number", label: "Auto-refresh interval (seconds)", default: 120,
      description: "Poll while the thread is visible. Set to 0 to turn off the timer.",
      experimental_schema: z.int().min(0).max(Math.floor(2_147_483_647 / 1000)),
    },
    ringWindows: {
      type: "string", label: "Limits in the ring", default: "",
      description: "Chosen in the ring's settings. A JSON list of up to five subscription/limit keys in display order; the ring shows the first four. Empty shows two limits.",
    },
    ringColors: {
      type: "string", label: "Limit colours", default: "",
      description: "Chosen in the indicator's settings. A JSON object from limit key to a palette colour.",
    },
    hiddenWindows: {
      type: "string", label: "Limits hidden from the card", default: "",
      description: "Chosen in the indicator's settings. A JSON list of subscription/limit keys the card leaves out; limits in the indicator always show.",
    },
    indicator: {
      type: "select", label: "Indicator", options: ["ring", "columns"],
      experimental_optionLabels: { ring: "Ring", columns: "Columns" }, default: "ring",
    },
    refreshOnHover: { type: "boolean", label: "Refresh when hovering over the ring", default: true },
    refreshOnPress: { type: "boolean", label: "Refresh when pressing the ring", default: true },
    language: {
      type: "select",
      label: "Language",
      options: ["en", "ru"],
      experimental_optionLabels: { en: "English", ru: "Русский" },
      default: "en",
    },
  });
  bb.rpc.register(rpcContract, {
    listProviders: async () => ({ providers: await registry.list() }),
    resolveSource: async (location, { experimental_signal: signal }) => {
      try {
        const target = await resolveTarget(bb, registry, location, pendingHosts);
        if (!target) return { sourceKey: null };
        const source = await lookupSource(target, signal);
        return { sourceKey: sourceKeyFor(sourceSecret, target, source) };
      } catch {
        return { sourceKey: null };
      }
    },
    availableResets: async ({ includeExpiries = false, expectedSourceKey, ...location }, { experimental_signal: signal }) => {
      try {
        const target = await resolveTarget(bb, registry, location, pendingHosts);
        if (!target?.collector.readAvailableResets) return { count: null };
        const source = expectedSourceKey === undefined ? undefined : await lookupSource(target, signal);
        if (!matchesSource(sourceSecret, target, expectedSourceKey, source)) return { count: null };
        const { source: observedSource, ...result } = await target.collector.readAvailableResets({
          ...target.scope, includeExpiries, signal, ...(source ? { source } : {}),
        });
        if (!matchesSource(sourceSecret, target, expectedSourceKey, observedSource)) return { count: null };
        const summary = resetContract.availableResets.output.parse(result);
        return includeExpiries ? summary : { count: summary.count };
      } catch {
        return { count: null };
      }
    },
    quota: async ({ refresh, expectedSourceKey, ...location }, { experimental_signal: signal }): Promise<Quota> => {
      try {
        const target = await resolveTarget(bb, registry, location, pendingHosts);
        if (!target) return { account: null, error: "unavailable" };
        const result = await target.collector.readQuota({ ...target.scope, refresh, signal });
        if (!matchesSource(sourceSecret, target, expectedSourceKey, result.source)) {
          return { account: null, error: "unavailable" };
        }
        return quotaReadingSchema.parse(result);
      } catch { return { account: null, error: "refresh_failed" }; }
    },
  });
}

export default createQuotaPlugin(quotaAdapters);
