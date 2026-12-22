import type { QuotaAdapter } from "./quota-adapter";
import { usageCollector } from "./provider-usage";
import { resetContract } from "./reset-contract";

/** Reading the count starts a Codex process, so every page and poll shares one for a while. */
const countLifetimeMs = 10 * 60_000;

/** Codex adds manual resets, read from Codex CLI on the chat's machine, to BB's usage report. */
export const codexAdapter: QuotaAdapter = {
  id: "codex",
  label: "Codex",
  create(bb) {
    const host = bb.hosts.experimental_client({ contract: resetContract });
    const usage = usageCollector(bb, { pluginId: "provider-codex", providerId: "codex" }, "Codex");
    const counts = new Map<string, { count: number; readAt: number }>();
    return {
      resolveSource: usage.resolveSource,
      readQuota: usage.readQuota,
      async readAvailableResets({ hostId, includeExpiries, signal, source }) {
        const accountKey = source?.accountKey ?? (await usage.findResource(hostId, signal))?.accountKey;
        if (!accountKey) return { count: null };
        const key = JSON.stringify([hostId, accountKey]);
        const known = counts.get(key);
        if (!includeExpiries && known && Date.now() - known.readAt < countLifetimeMs) return { count: known.count, source };
        // The host compares this account with the account in the same app-server reply as the count.
        const result = await host.call("availableResets", { accountKey, includeExpiries }, { hostId, signal });
        if (result.count !== null) counts.set(key, { count: result.count, readAt: Date.now() });
        return { ...result, source };
      },
    };
  },
};
