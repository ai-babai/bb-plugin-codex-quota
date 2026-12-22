# Codex Quota for BB: Codex and Claude Code usage limits

[Русский](README.ru.md)

Codex Quota shows how much of your **OpenAI Codex** and **Claude Code** subscription quota is left and when each limit resets, right beside the prompt in BB. One small indicator covers every subscription: 5-hour, weekly and per-model limits, reset countdowns and Codex manual resets. Any other subscription joins through BB's `provider-usage.v1` contract, with no change to this plugin.

<img src="docs/screenshots/hero-en.png" width="900" alt="BB chat with the Codex Quota ring beside the prompt and the card listing Codex Pro and Claude Max limits with reset countdowns">

## Install

Requires BB 0.49+ and Plugin SDK 0.6.132 or later in the 0.x series.

```sh
bb plugin install 'git:https://github.com/ai-babai/bb-plugin-codex-quota.git@^0.3.0'
```

Already on 0.2.x? Switch the tracked range. BB keeps your settings.

```sh
bb plugin update codex-quota --range '^0.3.0'
```

Each subscription appears once its BB provider reports usage:

- **Codex**: BB's built-in Codex provider, with Codex CLI signed in to a ChatGPT plan that includes Codex on the chat's machine.
- **Claude Code**: BB's built-in Claude Code provider, signed in to a Claude subscription.
- **Anything else**: any plugin that publishes `provider-usage.v1`. See [Add a subscription](#add-a-subscription).

## Read the indicator

The indicator sits beside the context meter in every chat, whatever provider the chat uses, and above Settings in the left sidebar. It reads the machine the chat runs on. In a new chat, pick a machine to see its limits before the first message.

<img src="docs/screenshots/pace-en.png" width="900" alt="Three enlarged indicators: a ring split into two halves, three columns, and a ring with four sectors, each with a fill and a band across it">

- **Fill** is the quota left in that limit.
- **Band** across the fill marks the time left until the reset.
- **Fill below the band** means the quota is running out faster than the clock.

With two limits the ring splits into a left and a right half that fill from the bottom, like communicating vessels. With three or four, the sectors go clockwise from the top. Columns take up to five, left to right. A grey sector means that limit has no current reading. A spinner means the first reading is loading, and a **?** means no subscription could be read.

Hover over the indicator, tap it on a phone, or focus it and press **Enter** to open the card. Each subscription lists its plan and every limit: what is left, a bar with the same time band, the countdown and the reset time. A weekly limit for one model, such as Opus, is named after it, and the general weekly limit then reads **all models**. For Codex, the lightning bolt shows the available manual resets; hover over or tap it to see when they expire. **Esc** closes the card.

The card opens above the prompt or beside the sidebar, wherever you opened it. On a phone it is a sheet right above the indicator, with the buttons within reach of your thumb. The indicator stays in place, so a second tap on it closes the card. When a quota will not last until its reset, a line under the bar says when it runs out at the average pace so far. A reading older than five minutes shows its age, and **Refresh** asks for a new one.

## Choose limits, style and colours

Open the card and select **Settings** at the bottom left. **Back** takes its place, and **Save** appears at the bottom right.

1. **Pick the limits.** Tick them under **More limits**: up to four for the ring, five for columns. Without a choice the indicator shows two: the first limit of each of the first two subscriptions.
2. **Pick the style.** **Ring** or **Columns**. Each button previews your limits as they will look.
3. **Set the order.** Drag a limit by its handle, or focus the handle and press **Arrow Up** or **Arrow Down**. If you keep five and switch to the ring, it shows the first four.
4. **Pick a colour.** Next to a limit, select its colour dot and choose one of five: terracotta, blue, ochre, plum or sky.
5. **Tidy the card.** Under **More limits**, select the eye next to a limit you do not use to leave it out of the card. Limits in the indicator always show.
6. Set the refresh **Interval** and where the indicator appears: **Chat**, **Sidebar** or both.
7. Select **Save**.

<img src="docs/screenshots/customize-en.png" width="900" alt="Indicator settings with ticked limits, the ring and columns styles and the five-colour palette, next to the card in the dark theme">

The five colours were checked against light and dark backgrounds so that any two stay distinguishable. Codex starts blue and Claude starts terracotta when those are free; a newly connected subscription takes the first colour nobody in the indicator wears yet. The bars in the card wear the same colours, so the card doubles as the indicator's legend.

<details>
<summary>Settings from the CLI</summary>

```sh
bb plugin config codex-quota set language ru
bb plugin config codex-quota set refreshIntervalSeconds 300
bb plugin config codex-quota set indicator columns
```

The interval is in seconds; `0` turns off the timer. Limits, colours and hidden limits are easiest to pick in the indicator settings; they are stored in `ringWindows`, `ringColors` and `hiddenWindows` under keys of the form `<subscription id>/<limit id>`. Set `refreshOnHover` or `refreshOnPress` to `false` to turn off that refresh trigger. By default, readings refresh every two minutes while the page is visible, and hovering over or pressing the indicator refreshes them at once.

</details>

## Add a subscription

Any plugin can show its subscription in the indicator. It publishes two RPC methods of BB's usage contract, and Codex Quota discovers them on the next refresh:

- `provider-usage.v1.listResources` lists the account, its `providerId`, a stable `accountKey` and its scope: one machine (`host`) or all of them (`shared`).
- `provider-usage.v1.getResource` returns the limits: `kind` (`five-hour`, `daily`, `weekly` or `custom`), `usedPercent`, `resetsAt` and an optional `model`.

<img src="docs/screenshots/extend-en.png" width="900" alt="Example provider-usage.v1 listResources and getResource replies for a shared Claude Team account">

Coding agents can follow [docs/PROVIDERS.md](docs/PROVIDERS.md): it has a complete example and the three rules that decide whether a subscription shows up. Check the result with `bb plugin rpc list --method provider-usage.v1.listResources`.

## Privacy

Quota readings come from the BB plugins that publish them. For Codex manual resets, the plugin makes a read-only `account/rateLimits/read` request to Codex CLI on the chat's machine. Account identifiers stay on the BB server: the browser receives only an opaque key, plan names, percentages and reset times. The plugin reads no credentials and sends no telemetry.

<details>
<summary>Install from a local checkout and run the checks</summary>

Run in the repository root with Node.js 22.13+ (22.x) or 24+, npm and the BB CLI.

```sh
npm ci --ignore-scripts
npm run check
bb plugin install .
```

</details>

[Add a subscription](docs/PROVIDERS.md) · [Quality checks](docs/QUALITY.md) · [Project map](INDEX.md) · [MIT license](LICENSE)
