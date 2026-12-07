import type { QuotaAdapter } from "./quota-adapter";
import { usageCollector } from "./provider-usage";
import { resetContract } from "./reset-contract";

/** Codex adds manual resets, read from Codex CLI on the chat's machine, to BB's usage report. */
export const codexAdapter: QuotaAdapter = {
  id: "codex",
  label: "Codex",
  create(bb) {
    const host = bb.hosts.experimental_client({ contract: resetContract });
    const usage = usageCollector(bb, { pluginId: "provider-codex", providerId: "codex" }, "Codex");
    return {
      resolveSource: usage.resolveSource,
      readQuota: usage.readQuota,
      async readAvailableResets({ hostId, includeExpiries, signal, source }) {
        const accountKey = source?.accountKey ?? (await usage.findResource(hostId, signal))?.accountKey;
        if (!accountKey) return { count: null };
        // The host compares this account with the account in the same app-server reply as the count.
        const result = await host.call("availableResets", { accountKey, includeExpiries }, { hostId, signal });
        return { ...result, source };
      },
    };
  },
};
