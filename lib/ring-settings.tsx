import { useState } from "react";
import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app";
import { timeLeftPercent } from "./quota-time";
import { maxRingWindows, type IndicatorStyle, type RingOption } from "./ring-choice";
import { QuotaIndicator } from "./sector-ring";
import { colorIds, tone, type BrandTone, type ColorId } from "./subscription-style";

/** Limits the indicator can show, the current choice and the colours picked per limit. */
export type RingSettings = { options: readonly RingOption[]; chosen: readonly string[]; colors: Record<string, ColorId> };

const copy = {
  en: {
    ring: "Indicator", style: "Indicator style", ringStyle: "Ring", columnsStyle: "Columns", color: "Colour",
    colors: { terracotta: "Terracotta", blue: "Blue", gold: "Ochre", plum: "Plum", sky: "Sky" },
    of: "of", limitReached: `Up to ${maxRingWindows} limits`, noLimits: "No limits to show yet",
  },
  ru: {
    ring: "Индикатор", style: "Вид индикатора", ringStyle: "Кольцо", columnsStyle: "Столбики", color: "Цвет",
    colors: { terracotta: "Терракота", blue: "Синий", gold: "Охра", plum: "Слива", sky: "Небо" },
    of: "из", limitReached: `Не больше ${maxRingWindows} лимитов`, noLimits: "Пока нет лимитов для показа",
  },
};
type RingText = typeof copy.en;

/** Checkboxes per limit, grouped by subscription, with the indicator style and each limit's colour. */
export function RingChoices({ ring, chosen, colors, style, language, onChange, onColors, onStyle }: {
  ring: RingSettings; chosen: readonly string[]; colors: Record<string, ColorId>; style: IndicatorStyle; language: "en" | "ru";
  onChange: (keys: string[]) => void; onColors: (colors: Record<string, ColorId>) => void; onStyle: (style: IndicatorStyle) => void;
}) {
  const [picking, setPicking] = useState<string | null>(null);
  const text = copy[language];
  const order = new Map(ring.options.map((option, index) => [option.key, index]));
  const full = chosen.length >= maxRingWindows;
  const groups: RingOption[][] = [];
  for (const option of ring.options) {
    const group = groups.find(items => items[0].provider.id === option.provider.id);
    if (group) group.push(option); else groups.push([option]);
  }
  const toneOf = (option: RingOption) => colors[option.key] ? tone(colors[option.key]) : option.brandTone;
  const now = Date.now();
  const preview = chosen.flatMap(key => {
    const option = ring.options.find(item => item.key === key);
    return option ? [{ key, tone: toneOf(option).text, remaining: option.remaining, timeLeft: timeLeftPercent(option.window, now) }] : [];
  });

  function toggle(key: string, checked: boolean) {
    const next = checked ? [...chosen, key] : chosen.filter(item => item !== key);
    if (!checked && picking === key) setPicking(null);
    // The indicator follows the list. Choices for offline subscriptions keep their place at the end.
    onChange(next.sort((a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity)));
  }

  function paint(option: RingOption, id: ColorId) {
    const { [option.key]: _old, ...rest } = colors;
    // The subscription's own colour is the default, so choosing it clears the override.
    onColors(id === option.brandTone.id ? rest : { ...rest, [option.key]: id });
    setPicking(null);
  }

  return <section className="grid gap-1.5" aria-label={text.ring}>
    <div className="flex min-h-6 items-center gap-1.5">
      <h4 className="mr-auto text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{text.ring}</h4>
      <span className="tabular-nums text-muted-foreground" title={full ? text.limitReached : undefined}>
        {chosen.length} {text.of} {maxRingWindows}
      </span>
    </div>
    <div role="radiogroup" aria-label={text.style} className="flex gap-1">
      {(["ring", "columns"] as const).map(option => <StyleChoice key={option} option={option} checked={style === option}
        label={option === "ring" ? text.ringStyle : text.columnsStyle} preview={preview} onChoose={() => onStyle(option)} />)}
    </div>
    {groups.length === 0 && <p className="text-muted-foreground">{text.noLimits}</p>}
    {groups.map(options => <div key={options[0].provider.id} role="group" aria-label={options[0].provider.label} className="grid">
      <div className="flex min-h-5 items-center font-medium">{options[0].provider.label}</div>
      {options.map(option => <LimitRow key={option.key} option={option} tone={toneOf(option)} text={text}
        checked={chosen.includes(option.key)} disabled={!chosen.includes(option.key) && full}
        picking={picking === option.key} onToggle={checked => toggle(option.key, checked)}
        onPick={() => setPicking(current => current === option.key ? null : option.key)} onPaint={id => paint(option, id)} />)}
    </div>)}
  </section>;
}

/**
 * A limit: its checkbox wears the colour it has in the indicator. Once checked, the swatch beside the
 * percentage opens the five colours right under the row, so the effect shows in the previews above.
 */
function LimitRow({ option, tone: current, text, checked, disabled, picking, onToggle, onPick, onPaint }: {
  option: RingOption; tone: BrandTone; text: RingText; checked: boolean; disabled: boolean; picking: boolean;
  onToggle: (checked: boolean) => void; onPick: () => void; onPaint: (id: ColorId) => void;
}) {
  return <div className="grid">
    <div className="-mx-1 flex min-h-7 items-center gap-1 rounded pr-1 [@media(any-pointer:coarse)]:min-h-9">
      <label title={disabled ? text.limitReached : undefined}
        className={`flex min-h-7 min-w-0 flex-1 items-center gap-2 rounded px-1 has-focus-visible:ring-2 has-focus-visible:ring-ring [@media(any-pointer:coarse)]:min-h-9 ${disabled
          ? "cursor-default text-muted-foreground" : "cursor-pointer hover:bg-state-hover active:bg-muted"}`}>
        <input type="checkbox" className="sr-only" aria-label={option.label} checked={checked} disabled={disabled}
          onChange={event => onToggle(event.target.checked)} />
        <span aria-hidden="true" className={`inline-flex size-3.5 shrink-0 items-center justify-center rounded-[4px] ${checked
          ? `${current.bg} text-popover` : `border ${disabled ? "border-muted-foreground/30" : "border-muted-foreground/60"}`}`}>
          {checked && <Icon name="Check" className="size-2.5" />}
        </span>
        <span className="min-w-0 flex-1 wrap-anywhere">{option.label}</span>
        {option.remaining !== null && <span className="tabular-nums text-muted-foreground">{Math.round(option.remaining)}%</span>}
      </label>
      {checked && <button type="button" aria-expanded={picking} aria-label={`${text.color}: ${option.label}`} title={text.color} onClick={onPick}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full hover:bg-state-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span aria-hidden="true" className={`size-3 rounded-full ring-1 ring-popover-foreground/25 ring-offset-1 ring-offset-popover ${current.bg}`} />
      </button>}
    </div>
    {checked && picking && <div role="radiogroup" aria-label={`${text.color}: ${option.label}`}
      className="mb-1 ml-5 flex items-center gap-1" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onPick(); } }}>
      {colorIds.map(id => <label key={id} title={text.colors[id]}
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full hover:bg-state-hover has-focus-visible:ring-2 has-focus-visible:ring-ring">
        <input type="radio" className="sr-only" name={`codex-quota-color-${option.key}`} checked={current.id === id}
          aria-label={text.colors[id]} onChange={() => onPaint(id)} />
        <span aria-hidden="true" className={`inline-flex size-4 items-center justify-center rounded-full text-popover ${tone(id).bg} ${current.id === id
          ? "ring-2 ring-popover-foreground/70 ring-offset-2 ring-offset-popover" : ""}`} />
      </label>)}
    </div>}
  </div>;
}

/** A style chip shows the chosen limits as they will look, so the choice needs no explanation. */
function StyleChoice({ option, checked, label, preview, onChoose }: {
  option: IndicatorStyle; checked: boolean; label: string; preview: Parameters<typeof QuotaIndicator>[0]["sectors"]; onChoose: () => void;
}) {
  return <label className={`flex min-h-9 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded border px-1.5 hover:bg-state-hover active:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring ${checked
    ? "border-popover-foreground/60 text-popover-foreground" : "border-border text-muted-foreground"}`}>
    <input type="radio" name="codex-quota-indicator" className="sr-only" checked={checked} onChange={onChoose} />
    <QuotaIndicator style={option} sectors={preview} size={20} />
    {label}
  </label>;
}
