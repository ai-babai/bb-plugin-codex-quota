import { useCallback, useEffect, useMemo, useState } from "react";
import { experimental_Icon as Icon, useSettings } from "@get-bb/plugin-sdk/app";
import type { Quota, QuotaLocation, QuotaProvider, QuotaWindow } from "../server";
import { actionClass, CardActions, CardBody } from "./card-layout";
import { getQuotaFormat, isFresh } from "./format";
import { QuotaPopover } from "./quota-popover";
import { QuotaSettingsCard } from "./quota-settings";
import { QuotaWindowList } from "./quota-windows";
import { ResetCount, useAvailableResetCount } from "./reset-count";
import { timeLeftPercent, windowLabel } from "./quota-time";
import { chosenKeys, indicatorLimit, indicatorStyle, indicatorTones, keyProvider, parseKeys, parseRingChoice, type RingOption } from "./ring-choice";
import { QuotaIndicator, type RingSector } from "./sector-ring";
import { parseColors, type BrandTone } from "./subscription-style";
import { useQuota, useQuotaProviders } from "./use-quota";

/** Where the ring stands. Every subscription is read for this chat's or machine's host. */
export type QuotaScope = { threadId: string } | { environmentId: string } | { hostId: string };
type QuotaSurface = "chat" | "sidebar";

type Feed = {
  provider: QuotaProvider; location: QuotaLocation; data: Quota | null; sourceKey: string | null;
  now: number; loading: boolean; fresh: boolean; resets: number | null | undefined; load: (refresh?: boolean) => Promise<void>;
};

function scopeKey(scope: QuotaScope) {
  return JSON.stringify(scope);
}

/** Reads one subscription through the shared quota store and reports it to the ring. */
function SubscriptionFeed({ provider, scope, interval, onFeed }: {
  provider: QuotaProvider; scope: QuotaScope; interval: number | undefined; onFeed: (id: string, feed: Feed | null) => void;
}) {
  const key = scopeKey(scope);
  const location = useMemo<QuotaLocation>(() => ({ ...JSON.parse(key) as QuotaScope, providerId: provider.id }), [key, provider.id]);
  const { data, now, load, loading, sourceKey } = useQuota(location, interval);
  const fresh = isFresh(data?.account?.observedAt ?? null, now);
  const resets = useAvailableResetCount({ location, sourceKey, quota: data }, fresh, provider.capabilities.resets);
  useEffect(() => {
    onFeed(provider.id, { provider, location, data, sourceKey, now, loading, fresh, resets, load });
  }, [onFeed, provider, location, data, sourceKey, now, loading, fresh, resets, load]);
  useEffect(() => () => onFeed(provider.id, null), [onFeed, provider.id]);
  return null;
}

function currentRemaining(window: QuotaWindow, fresh: boolean, now: number) {
  if (!fresh) return null;
  if (window.resetsAt && Date.parse(window.resetsAt) <= now) return null;
  return window.remaining;
}

function ringOptions(feeds: readonly Feed[], format: ReturnType<typeof getQuotaFormat>): RingOption[] {
  return feeds.flatMap(({ provider, data, fresh, now }) => {
    const windows = data?.account?.windows ?? [];
    return windows.map(window => ({
      key: `${provider.id}/${window.id}`, provider, window,
      label: windowLabel(window, windows, format.text), remaining: currentRemaining(window, fresh, now),
    }));
  });
}


function useFeeds() {
  const [feedMap, setFeedMap] = useState<Record<string, Feed>>({});
  const onFeed = useCallback((id: string, feed: Feed | null) => setFeedMap(current => {
    if (feed) return { ...current, [id]: feed };
    const { [id]: _removed, ...rest } = current;
    return rest;
  }), []);
  return { feedMap, onFeed };
}

function sectorFor(key: string, options: readonly RingOption[], providers: readonly QuotaProvider[], tones: Tones, now: number): RingSector {
  const option = options.find(item => item.key === key);
  const tone = tones.limit(key, keyProvider(key, providers)!.id).text;
  // A chosen limit whose subscription is still loading or failed keeps its place, unknown.
  return option ? { key, tone, remaining: option.remaining, timeLeft: timeLeftPercent(option.window, now) }
    : { key, tone, remaining: null, timeLeft: null };
}

type Tones = ReturnType<typeof indicatorTones>;

function ringLabel(keys: readonly string[], options: readonly RingOption[], format: ReturnType<typeof getQuotaFormat>, loading: boolean) {
  const parts = keys.flatMap(key => options.filter(option => option.key === key)).map(option =>
    `${option.provider.label}, ${option.label} ${option.remaining === null ? "—" : `${format.percent.format(option.remaining)}%`}`);
  if (parts.length) return `${format.text.limits}: ${parts.join("; ")}`;
  return `${format.text.limits}: ${loading ? format.text.loading : format.text.unavailable}`;
}

/** Reads every subscription for the scope and derives the ring, the card and the settings choices. */
function useSubscriptionRing(scope: QuotaScope, feedMap: Record<string, Feed>) {
  const { values } = useSettings();
  const providers = useQuotaProviders(scopeKey(scope));
  const format = getQuotaFormat(values?.language);
  const feeds = providers.map(provider => feedMap[provider.id]).filter((feed): feed is Feed => feed !== undefined);
  const withData = feeds.filter(feed => feed.data?.account?.windows.length);
  const colors = parseColors(values?.ringColors);
  const options = ringOptions(withData, format);
  // A chosen limit stays while it is offered or its subscription has no reading yet. A limit its
  // subscription no longer reports, or a subscription that is gone, drops out instead of lingering.
  const waiting = (key: string) => {
    const provider = keyProvider(key, providers);
    return provider !== undefined && !withData.some(feed => feed.provider.id === provider.id);
  };
  const keys = chosenKeys(parseRingChoice(values?.ringWindows), options)
    .filter(key => options.some(option => option.key === key) || waiting(key));
  const style = indicatorStyle(values?.indicator);
  const shown = keys.slice(0, indicatorLimit(style));
  // Subscriptions with readings come first, so one that is not connected never takes a free colour.
  const tones = indicatorTones(shown, [...withData.map(feed => feed.provider), ...providers], colors);
  const now = Date.now();
  const sectors = shown.map(key => sectorFor(key, options, providers, tones, now));
  const loading = withData.length === 0 && (providers.length === 0 || feeds.length < providers.length || feeds.some(feed => feed.loading));
  // A failed read is worth a question mark; a subscription that simply is not connected is not.
  const failed = feeds.some(feed => feed.data?.error === "refresh_failed");
  // The card leaves out limits hidden in the settings, but never one the indicator shows.
  const hidden = parseKeys(values?.hiddenWindows) ?? [];
  const inCard = (key: string) => keys.includes(key) || !hidden.includes(key);
  return { values, providers, format, tones, colors, inCard, feeds, withData, options, keys, style, sectors, loading, failed,
    label: ringLabel(shown, options, format, loading) };
}

export function SubscriptionsQuota({ scope, surface }: { scope: QuotaScope; surface: QuotaSurface }) {
  const { feedMap, onFeed } = useFeeds();
  const ring = useSubscriptionRing(scope, feedMap);
  const { values, format } = ring;
  const interval = typeof values?.refreshIntervalSeconds === "number" ? values.refreshIntervalSeconds : undefined;

  const refreshAll = () => Promise.all(ring.feeds.map(feed => feed.load(true)));
  function refresh(input: "hover" | "press") {
    const enabled = input === "hover" ? values?.refreshOnHover : values?.refreshOnPress;
    if (enabled !== false) void refreshAll();
  }

  const visible = ring.loading || ring.failed || ring.withData.length > 0;
  const sections = ring.withData.flatMap(feed => {
    const windows = feed.data!.account!.windows.filter(window => ring.inCard(`${feed.provider.id}/${window.id}`));
    return windows.length ? [{ feed, windows }] : [];
  });
  return <>
    {ring.providers.map(provider => <SubscriptionFeed key={`${provider.id}:${scopeKey(scope)}`} provider={provider} scope={scope}
      interval={interval} onFeed={onFeed} />)}
    {visible && <QuotaPopover surface={surface} label={ring.label} title={format.text.limits} onRefresh={refresh}
      trigger={<QuotaIndicator style={ring.style} sectors={ring.sectors} loading={ring.loading && ring.sectors.length === 0} />}>
      <QuotaSettingsCard surface={surface} ring={{ options: ring.options, chosen: ring.keys, colors: ring.colors, providers: ring.providers }}>{settingsButton => <>
        <CardBody>
          <h3 className="wrap-anywhere text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{format.text.limits}</h3>
          {ring.withData.length === 0
          ? <p role="status" className="text-muted-foreground">{ring.loading ? format.text.loading : format.text.unavailable}</p>
          : sections.map(({ feed, windows }) => <SubscriptionSection key={feed.provider.id} feed={feed} windows={windows} tone={ring.tones.subscription(feed.provider.id)}
            windowTone={window => ring.tones.limit(`${feed.provider.id}/${window.id}`, feed.provider.id).bg} format={format} />)}
        </CardBody>
        <CardActions>{settingsButton}<RefreshButton label={format.text.refresh} onRefresh={refreshAll} /></CardActions>
      </>}</QuotaSettingsCard>
    </QuotaPopover>}
  </>;
}

/** Turns for at least a moment, so a press is answered even when the reading comes back at once. */
function RefreshButton({ label, onRefresh }: { label: string; onRefresh: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  async function press() {
    setBusy(true);
    await Promise.all([onRefresh(), new Promise(resolve => window.setTimeout(resolve, 600))]);
    setBusy(false);
  }
  return <button type="button" aria-busy={busy} disabled={busy} className={actionClass} onClick={() => { void press(); }}>
    {label}<Icon name="RotateCcw" aria-hidden="true" className={`size-3.5 ${busy ? "motion-safe:animate-spin [animation-direction:reverse]" : ""}`} />
  </button>;
}

/** Older than the default poll by a margin: worth saying how old, though not yet outdated. */
const agedAfterMs = 5 * 60_000;

function SubscriptionSection({ feed, windows, tone, windowTone, format }: {
  feed: Feed; windows: readonly QuotaWindow[]; tone: BrandTone; windowTone: (window: QuotaWindow) => string; format: ReturnType<typeof getQuotaFormat>;
}) {
  const { provider, data, sourceKey, location, now, fresh, resets } = feed;
  const account = data!.account!;
  const plan = account.plan && account.plan !== provider.label ? ` · ${account.plan}` : "";
  const age = account.observedAt === null ? 0 : now - account.observedAt;
  return <section aria-label={provider.label} className="grid gap-2.5 border-t border-border pt-2.5 first-of-type:border-t-0 first-of-type:pt-0.5">
    <div className="flex min-h-4 items-center gap-1.5">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${tone.bg}`} />
      <h4 className="mr-auto min-w-0 wrap-anywhere font-medium">{provider.label}{plan}</h4>
      {age >= agedAfterMs && <span className="shrink-0 text-muted-foreground tabular-nums">{format.formatCountdown(age)} {format.text.ago}</span>}
      {provider.capabilities.resets && sourceKey !== null &&
        <ResetCount key={JSON.stringify([sourceKey, account.plan])} location={location} sourceKey={sourceKey} quota={data}
          count={resets} format={format} />}
    </div>
    <QuotaWindowList windows={windows} siblings={account.windows} fresh={fresh} now={now} format={format}
      tone={windowTone} />
  </section>;
}
