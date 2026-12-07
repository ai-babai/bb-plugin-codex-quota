import { useCallback, useEffect, useMemo, useState } from "react";
import { useSettings } from "@get-bb/plugin-sdk/app";
import type { Quota, QuotaLocation, QuotaProvider, QuotaWindow } from "../server";
import { getQuotaFormat, isFresh } from "./format";
import { QuotaPopover } from "./quota-popover";
import { QuotaSettingsCard } from "./quota-settings";
import { QuotaWindowList } from "./quota-windows";
import { ResetCount, useAvailableResetCount } from "./reset-count";
import { timeLeftPercent, windowLabel } from "./quota-time";
import { chosenKeys, indicatorStyle, keyProvider, parseRingChoice, type RingOption } from "./ring-choice";
import { QuotaIndicator, type RingSector } from "./sector-ring";
import { brandTones, parseColors, tone, type BrandTone, type ColorId } from "./subscription-style";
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
  const { data, now, load, loading, sourceKey } = useQuota(location, interval, true);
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

function ringOptions(feeds: readonly Feed[], tones: Map<string, BrandTone>, colors: Record<string, ColorId>, format: ReturnType<typeof getQuotaFormat>) {
  return feeds.flatMap(({ provider, data, fresh, now }) => {
    const windows = data?.account?.windows ?? [];
    return windows.map(window => {
      const key = `${provider.id}/${window.id}`;
      return {
        key, provider, window, brandTone: tones.get(provider.brand)!,
        tone: colors[key] ? tone(colors[key]) : tones.get(provider.brand)!,
        label: windowLabel(window, windows, format.text), remaining: currentRemaining(window, fresh, now),
      };
    });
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

function sectorFor(key: string, options: readonly RingOption[], providers: readonly QuotaProvider[], tones: Map<string, BrandTone>, now: number,
  colors: Record<string, ColorId>): RingSector[] {
  const option = options.find(item => item.key === key);
  if (option) return [{ key, tone: option.tone.text, remaining: option.remaining, timeLeft: timeLeftPercent(option.window, now) }];
  // A chosen limit whose subscription is still loading or failed keeps its place, unknown.
  const provider = keyProvider(key, providers)!;
  return [{ key, tone: (colors[key] ? tone(colors[key]) : tones.get(provider.brand)!).text, remaining: null, timeLeft: null }];
}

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
  const tones = brandTones(providers.map(provider => provider.brand));
  const feeds = providers.map(provider => feedMap[provider.id]).filter((feed): feed is Feed => feed !== undefined);
  const withData = feeds.filter(feed => feed.data?.account?.windows.length);
  const colors = parseColors(values?.ringColors);
  const options = ringOptions(withData, tones, colors, format);
  // A chosen limit stays while it is offered or its subscription has no reading yet. A limit its
  // subscription no longer reports, or a subscription that is gone, drops out instead of lingering.
  const waiting = (key: string) => {
    const provider = keyProvider(key, providers);
    return provider !== undefined && !withData.some(feed => feed.provider.id === provider.id);
  };
  const keys = chosenKeys(parseRingChoice(values?.ringWindows), options)
    .filter(key => options.some(option => option.key === key) || waiting(key));
  const now = Date.now();
  const sectors = keys.flatMap(key => sectorFor(key, options, providers, tones, now, colors));
  const loading = withData.length === 0 && (providers.length === 0 || feeds.length < providers.length || feeds.some(feed => feed.loading));
  // A failed read is worth a question mark; a subscription that simply is not connected is not.
  const failed = feeds.some(feed => feed.data?.error === "refresh_failed");
  return { values, providers, format, tones, colors, feeds, withData, options, keys, sectors, loading, failed,
    label: ringLabel(keys, options, format, loading) };
}

export function SubscriptionsQuota({ scope, surface }: { scope: QuotaScope; surface: QuotaSurface }) {
  const { feedMap, onFeed } = useFeeds();
  const ring = useSubscriptionRing(scope, feedMap);
  const { values, format } = ring;
  const interval = typeof values?.refreshIntervalSeconds === "number" ? values.refreshIntervalSeconds : undefined;

  function refresh(input: "hover" | "press") {
    const enabled = input === "hover" ? values?.refreshOnHover : values?.refreshOnPress;
    if (enabled !== false) for (const feed of ring.feeds) void feed.load(true);
  }

  const visible = ring.loading || ring.failed || ring.withData.length > 0;
  return <>
    {ring.providers.map(provider => <SubscriptionFeed key={`${provider.id}:${scopeKey(scope)}`} provider={provider} scope={scope}
      interval={interval} onFeed={onFeed} />)}
    {visible && <QuotaPopover surface={surface} label={ring.label} title={format.text.limits} onRefresh={refresh}
      trigger={<QuotaIndicator style={indicatorStyle(values?.indicator)} sectors={ring.sectors} loading={ring.loading && ring.sectors.length === 0} />}>
      <QuotaSettingsCard surface={surface} ring={{ options: ring.options, chosen: ring.keys, colors: ring.colors }}>{settingsButton => <>
        <div className="flex items-center gap-1">
          {settingsButton}
          <h3 className="mr-auto min-w-0 wrap-anywhere font-medium">{format.text.limits}</h3>
        </div>
        {ring.withData.length === 0
          ? <p role="status" className="text-muted-foreground">{ring.loading ? format.text.loading : format.text.unavailable}</p>
          : ring.withData.map(feed => <SubscriptionSection key={feed.provider.id} feed={feed} tone={ring.tones.get(feed.provider.brand)!}
            windowTone={window => ring.options.find(option => option.key === `${feed.provider.id}/${window.id}`)?.tone.bg} format={format} />)}
      </>}</QuotaSettingsCard>
    </QuotaPopover>}
  </>;
}

function SubscriptionSection({ feed, tone, windowTone, format }: {
  feed: Feed; tone: BrandTone; windowTone: (window: QuotaWindow) => string | undefined; format: ReturnType<typeof getQuotaFormat>;
}) {
  const { provider, data, sourceKey, location, now, fresh, resets } = feed;
  const account = data!.account!;
  const plan = account.plan && account.plan !== provider.label ? ` · ${account.plan}` : "";
  return <section aria-label={provider.label} className="grid gap-2.5 border-t border-border pt-2.5 first-of-type:border-t-0 first-of-type:pt-0.5">
    <div className="flex min-h-4 items-center gap-1.5">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${tone.bg}`} />
      <h4 className="mr-auto min-w-0 wrap-anywhere font-medium">{provider.label}{plan}</h4>
      {provider.capabilities.resets && sourceKey !== null &&
        <ResetCount key={JSON.stringify([sourceKey, account.plan])} location={location} sourceKey={sourceKey} quota={data}
          count={resets} format={format} />}
    </div>
    <QuotaWindowList windows={account.windows} fresh={fresh} now={now} format={format}
      tone={window => windowTone(window) ?? tone.bg} />
  </section>;
}
