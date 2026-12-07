---
type: Marketplace Submission
description: Review notes for the Codex Quota 0.3.0 listing, gallery and overview in BB Community.
created: "2026-11-17"
---
# Codex Quota 0.3.0: Codex and Claude Code limits in one indicator

Codex Quota now shows every subscription on the chat's machine in one indicator: Codex, Claude Code and any plugin that publishes BB's `provider-usage.v1`. Each chosen limit gets a sector of a ring, or a column; the fill is the quota left and a band marks the time left until the reset. Users pick up to four limits, the style and a colour per limit in the card's settings.

The four English images frame real BB captures with illustrative data: the card in a chat, how to read the pace, the settings next to the dark theme, and the provider contract for plugin authors.

To try it, open any chat, hover over the indicator beside the context meter, then select the gear. Tick or untick limits, switch Ring and Columns, pick a colour and Save. Keyboard: focus the indicator, Enter opens the card, Esc closes it.

The source range moves from `^0.2.0` to `^0.3.0` for [v0.3.0](https://github.com/ai-babai/bb-plugin-codex-quota/releases/tag/v0.3.0). Existing installs switch with `bb plugin update codex-quota --range '^0.3.0'` and keep their settings. The server reads quota through `provider-usage.v1` and, for Codex manual resets, a read-only Codex CLI request on the chat's machine; account identifiers stay on the server.

[Plugin source](https://github.com/ai-babai/bb-plugin-codex-quota) · [BB Marketplace listing](https://getbb.app/marketplace/codex-quota)
