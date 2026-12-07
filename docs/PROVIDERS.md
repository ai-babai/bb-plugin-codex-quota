---
type: Integration Guide
description: Add a subscription to the Codex Quota indicator by publishing BB's provider-usage.v1 contract, or with a collector inside this plugin.
created: "2026-11-19"
---
# Add a subscription

## Publish provider-usage.v1 from your plugin

The indicator shows every subscription that a BB plugin publishes through
BB's usage contract: `provider-usage.v1.listResources` and
`provider-usage.v1.getResource`, registered with `experimental_discoverable`.
Codex, Claude Code and ACP agents already do. Another plugin, for example one
that knows a relay, a team plan or a coding plan, registers the same two
methods. Codex Quota finds it on the next refresh, and BB's own Provider usage
card shows it too. Nothing in this repository changes.

```ts
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

const accountKey = "acme:claude-team"; // stable, never an email or a secret

const usage = defineRpcContract({
  "provider-usage.v1.listResources": { input: z.object({}), output: z.unknown() },
  "provider-usage.v1.getResource": {
    input: z.object({ resourceId: z.string(), refresh: z.boolean() }), output: z.unknown(),
  },
});

export default function plugin(bb: BbPluginApi) {
  bb.rpc.register(usage, {
    "provider-usage.v1.listResources": () => ({ label: "Acme", resources: [{
      id: "team", providerId: "claude-code", label: "Claude", accountKey, scope: { kind: "shared" },
    }] }),
    "provider-usage.v1.getResource": async ({ refresh }) => {
      const quota = await readAcmeQuota({ fresh: refresh }); // your own API call
      return { accountKey, observedAt: quota.observedAt, usage: {
        status: "ok", plan: null, accountEmail: null, planLabel: "Team",
        windows: [
          { id: "five-hour", kind: "five-hour", label: "5 hours", usedPercent: quota.shortUsed,
            resetsAt: quota.shortResetsAt, model: null, cost: null },
          { id: "weekly-opus", kind: "weekly", label: "Weekly · Opus", usedPercent: quota.opusUsed,
            resetsAt: quota.weekResetsAt, model: "Opus", cost: null },
        ],
      } };
    },
  }, { experimental_discoverable: true, experimental_description: "Acme Claude Team limits" });
}
```

The subscription ID is `<plugin-id>:<provider-id>`, or the bare provider ID
when the plugin is `provider-<provider-id>`. `observedAt` is the time of the
measurement in Unix milliseconds, `usedPercent` runs from 0 to 100 and
`resetsAt` is an ISO 8601 time or `null`. Report a failed collection as
`status: "error"` with a short `message`, and an account that is signed out as
`status: "unauthenticated"`; the indicator then treats it as unknown. With
`refresh: false`, return the last measurement you have. Check that BB sees
the methods:

```sh
bb plugin rpc list --method provider-usage.v1.listResources
```

Three details decide whether a subscription shows up:

- Give every account a stable `accountKey`, on the resource or in the usage
  reply. Without one the plugin cannot confirm whose quota it reads and
  shows nothing.
- Scope a resource to one machine (`{ kind: "host", hostId, hostName }`) or to all of
  them (`{ kind: "shared" }`). Publish one account per provider and scope;
  two candidates at the same level leave the subscription unknown.
- Standard periods get a time band in the indicator. A `custom` window shows
  its quota but no band, because its length is unknown.

Write a collector here only for something the contract cannot carry, such as
Codex's manual resets.

## A collector in this plugin

In [lib/quota-adapters.ts](../lib/quota-adapters.ts), add this example before
the `quotaAdapters` array. Replace `example-agent` with an additional provider
ID you can select in BB and `your-bb-host-id` with the ID of its execution host.

```ts
const demoUsageByHost = new Map([["your-bb-host-id", 62.5]]);

const exampleQuota: QuotaAdapter = {
  id: "example-agent",
  label: "Example Agent",
  create: () => ({
    async readQuota({ hostId }) {
      const remaining = demoUsageByHost.get(hostId);
      if (remaining === undefined) return { account: null, error: "unavailable" };
      return {
        error: null,
        account: {
          plan: "Demo",
          observedAt: Date.now(),
          windows: [{
            id: "six-hour",
            kind: "custom",
            label: "6 hours",
            remaining,
            resetsAt: null,
          }],
        },
      };
    },
  }),
};
```

Add `exampleQuota` to `quotaAdapters`. The chat and sidebar get its label
and capabilities through `listProviders`. With your local checkout installed,
run `npm run build && bb plugin reload codex-quota` and open a chat for that
provider on the configured host. If you move the collector into a separate
file, include its path in `package.json` under `files` for npm rebuilds.

- Read usage for the supplied `hostId`, which is the chat’s execution machine.
  The collector also receives `refresh` and an abort `signal` for I/O.
- Set `observedAt` to the time the source was read in Unix milliseconds.
  Report `remaining` as a percentage from 0 to 100, so `62.5` means 62.5%
  left. Use a stable `id` and a display `label` for each custom window.
  Keep credentials, account identifiers and raw provider errors out of the
  result.
- Set `resetsAt` to an ISO 8601 timestamp with a time zone or `null` if it is
  unknown. Manual resets are a separate capability. Omit
  `readAvailableResets` to hide the manual reset control. If you implement it,
  report credit `expiries` in Unix seconds, with `null` for a credit that
  never expires.

## Source keys

`resolveSource(location)` returns `{ sourceKey }`. The browser can pass the key
as `expectedSourceKey` to `quota` and `availableResets`. A source change or an
unconfirmed identity yields unavailable quota or a null reset count. Existing
calls may omit the key and keep their original behavior. A key is opaque and
valid for the lifetime of the plugin's server instance.

The example above has one fixed source per scope. It receives a default key
scoped to the provider, host, and any resolved environment and thread. For an
account or resource that can change within a scope, implement `resolveSource`
and return the server-only `{ resourceId, accountKey }` pair, or `null` when it
cannot be confirmed. Include `source` with that pair in `readQuota`, derived
from the same observation as the quota. Guarded `readAvailableResets` receives
the resolved `source` to read. Verify it against the reset result and include
the observed `source` with the result. The RPC layer keeps both identities
server-side and exposes only the opaque key.
