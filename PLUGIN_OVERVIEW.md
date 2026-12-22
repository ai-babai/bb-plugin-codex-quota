See how much of your OpenAI Codex and Claude Code subscriptions is left and when each limit resets, without leaving BB. A small indicator beside the prompt covers every subscription at once: 5-hour, weekly and per-model limits, reset countdowns and Codex manual resets. It also sits above Settings in the left sidebar and works on a phone.

## Read your pace at a glance

Each chosen limit gets a sector of the ring. The fill is the quota left; the band across it is the time left until the reset. When the fill stays below its band, the quota is running out faster than the clock. Two limits split the ring into halves that fill from the bottom, like communicating vessels. Prefer bars? Switch to columns.

Hover over the indicator or tap it to open the card. Every subscription lists its plan and limits with the amount left, a bar, the countdown and the reset time. A weekly limit for one model, such as Opus, is named after it. For Codex, the lightning bolt shows available manual resets and their expiry dates.

## Make it yours

Open Settings at the bottom of the card. Tick up to four limits for the ring or five for columns, drag them into the order you like, and give each one of five colours that stay distinct in light and dark themes; a newly connected subscription takes a colour nobody else wears. Hide limits you never use from the card with one tap on the eye. Set the refresh interval and show the indicator in the chat, the sidebar or both. By default it shows two limits, one from each of the first two subscriptions.

## Works with more than Codex and Claude

Codex Quota reads BB's `provider-usage.v1` contract, so any plugin that publishes it appears automatically: a relay, a team plan or a coding plan. Plugin authors and coding agents add a subscription with two RPC methods; the repository guide has a complete example.

Requires BB 0.49+ and Plugin SDK 0.6.132 or later in the 0.x series. Codex needs Codex CLI signed in on the chat's machine with an eligible ChatGPT plan; Claude Code needs BB's Claude Code provider signed in to a Claude subscription. Account identifiers stay on the BB server, and the plugin sends no telemetry.

[Source, installation and the provider guide](https://github.com/ai-babai/bb-plugin-codex-quota) · [Codex Quota on popkov.dev](https://popkov.dev/en/apps/#codex-quota)
