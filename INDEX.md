---
type: Project Index
description: Find user documentation, runtime entry points and release materials for the Codex Quota plugin.
created: "2026-11-17"
---
# Codex Quota

## User documentation

- [English README](README.md) — primary GitHub README with installation, usage, privacy and development instructions.
- [Русский README](README.ru.md) — те же инструкции на русском языке.

The GitHub READMEs begin with their visible heading because GitHub displays YAML front matter as a metadata table. Maintenance documents use YAML front matter.

## Runtime

- [app.tsx](app.tsx) and [sidebar-quota.tsx](lib/sidebar-quota.tsx) pick the chat or machine and render [the subscriptions indicator](lib/subscriptions.tsx): one feed per subscription, the ring or columns from [sector-ring.tsx](lib/sector-ring.tsx) and the card from [quota-windows.tsx](lib/quota-windows.tsx).
- [ring-choice.ts](lib/ring-choice.ts) holds the chosen limits and style; [ring-settings.tsx](lib/ring-settings.tsx) is their part of the settings card; [subscription-style.ts](lib/subscription-style.ts) is the validated five-colour palette.
- [use-quota.ts](lib/use-quota.ts) connects each subscription to the [quota store](lib/quota-store.ts). Indicators that read the same source share readings, refreshes and the polling timer.
- [server.ts](server.ts) discovers every plugin that publishes `provider-usage.v1` and reads it through the [generic collector](lib/provider-usage.ts); [collectors written here](lib/quota-adapters.ts) come first. The [Codex collector](lib/codex-adapter.ts) adds manual resets.
- [host.ts](host.ts) — read the count and expiry dates of available manual resets from Codex CLI on the thread’s machine.
- [lib/usage-footer.ts](lib/usage-footer.ts) — footer placement and cleanup.
- [lib/quota-popover.tsx](lib/quota-popover.tsx) — hover, click and keyboard behavior; on phones [quota-sheet.tsx](lib/quota-sheet.tsx) shows the same card as a sheet docked above the indicator, so a second tap on the same spot closes it. [card-layout.tsx](lib/card-layout.tsx) is the frame both sides of the card share: a scrolling body and a fixed row of actions.

## Development

- [Add a subscription](docs/PROVIDERS.md) — publish `provider-usage.v1` from any plugin, or write a collector here.

## Release materials

- [Release guide](docs/RELEASE.md) — validation, publication and approval requirements.
- [Store overview](PLUGIN_OVERVIEW.md) — long-form marketplace description.
- [Marketplace entry](marketplace/entries/codex-quota.json) — prepared catalog entry.
- [README screenshots](docs/screenshots/) — the card, reading the pace, settings and the provider contract, in English and Russian. They frame real BB captures with illustrative data.
- [Gallery images](marketplace/screenshots/codex-quota/) — the English set the marketplace entry selects.
