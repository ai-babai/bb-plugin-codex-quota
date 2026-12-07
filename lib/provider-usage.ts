import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { quotaWindowSchema, type QuotaCollector, type QuotaSourceIdentity } from "./quota-adapter";

/** BB's public usage contract. Codex, Claude Code, ACP agents and any other plugin can publish it. */
export const listMethod = "provider-usage.v1.listResources";
const getMethod = "provider-usage.v1.getResource";

const resourceSchema = z.object({
  id: z.string(), providerId: z.string(), label: z.string().optional(), accountKey: z.string().nullish(),
  scope: z.object({ kind: z.string(), hostId: z.string().optional() }),
});
const resourcesSchema = z.object({ resources: z.array(resourceSchema) });
type UsageResource = z.infer<typeof resourceSchema>;

const providerUsageSchema = z.object({ accountKey: z.unknown().optional(), observedAt: z.number().nullable(), usage: z.object({
  status: z.string(), planLabel: z.string().nullable().optional(),
  windows: z.array(z.object({
    id: z.string(), kind: quotaWindowSchema.shape.kind, label: z.string(),
    usedPercent: z.number().nonnegative(), resetsAt: z.string().nullable(), model: z.string().nullish(),
  })).optional(),
}) });

/** One publishing plugin and the provider whose accounts it reports. */
type UsageSource = { pluginId: string; providerId: string };

export function listResources(bb: BbPluginApi, pluginId: string, signal?: AbortSignal) {
  return bb.sdk.plugins.callRpc({ pluginId, method: listMethod, input: {}, outputSchema: resourcesSchema, signal });
}

function sourceIdentity(resourceId: string, accountKey: unknown): QuotaSourceIdentity | null {
  return typeof accountKey === "string" && accountKey.length ? { resourceId, accountKey } : null;
}

/**
 * A machine's own account comes first; an account shared by every machine applies otherwise. Two
 * candidates at the same level would make the choice arbitrary, so the subscription stays unknown.
 */
function resourceFor(resources: readonly UsageResource[], providerId: string, hostId: string) {
  const own = resources.filter(r => r.providerId === providerId);
  for (const level of [own.filter(r => r.scope.kind === "host" && r.scope.hostId === hostId), own.filter(r => r.scope.kind === "shared")]) {
    if (level.length) return level.length === 1 ? level[0] : undefined;
  }
  return undefined;
}

export function usageCollector(bb: BbPluginApi, { pluginId, providerId }: UsageSource, fallbackPlan: string) {
  async function findResource(hostId: string, signal: AbortSignal) {
    return resourceFor((await listResources(bb, pluginId, signal)).resources, providerId, hostId);
  }

  function getUsage(resourceId: string, refresh: boolean, signal: AbortSignal) {
    return bb.sdk.plugins.callRpc({
      pluginId, method: getMethod, input: { resourceId, refresh }, outputSchema: providerUsageSchema, signal,
    });
  }

  return {
    findResource,
    async resolveSource({ hostId, signal }) {
      const resource = await findResource(hostId, signal);
      if (!resource) return null;
      const known = sourceIdentity(resource.id, resource.accountKey);
      if (known) return known;
      const { accountKey } = await getUsage(resource.id, false, signal);
      return sourceIdentity(resource.id, accountKey);
    },
    async readQuota({ hostId, refresh, signal }) {
      const resource = await findResource(hostId, signal);
      if (!resource) return { account: null, error: "unavailable" };
      let reading = await getUsage(resource.id, refresh, signal);
      // A failed fresh collection must not hide a measurement the provider may still serve.
      // Account states such as "unauthenticated" are final. The caller still checks this
      // reading's account against the expected source.
      if (refresh && reading.usage.status === "error") reading = await getUsage(resource.id, false, signal);
      const { accountKey, observedAt, usage } = reading;
      if (usage.status !== "ok" || observedAt === null || !usage.windows?.length) {
        return { account: null, error: "unavailable" };
      }
      return { source: sourceIdentity(resource.id, accountKey) ?? undefined, error: null, account: {
        plan: usage.planLabel || fallbackPlan, observedAt,
        windows: usage.windows.map((window) => ({
          id: window.id, label: window.label, kind: window.kind, ...(window.model ? { model: window.model } : {}),
          remaining: Math.max(0, 100 - window.usedPercent), resetsAt: window.resetsAt,
        })),
      } };
    },
  } satisfies QuotaCollector & { findResource: unknown };
}
