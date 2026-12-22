import { useState, type KeyboardEvent } from "react";
import { experimental_Icon as Icon } from "@get-bb/plugin-sdk/app";
import type { QuotaProvider } from "../server";
import { timeLeftPercent } from "./quota-time";
import { indicatorLimit, indicatorTones, keyProvider, type IndicatorStyle, type RingOption } from "./ring-choice";
import { useSmoothReorder } from "./reorder";
import { QuotaIndicator } from "./sector-ring";
import { colorIds, tone, type BrandTone, type ColorId } from "./subscription-style";

/** Limits on offer, the saved choice, the colours picked per limit and every subscription. */
export type RingSettings = {
  options: readonly RingOption[]; chosen: readonly string[]; colors: Record<string, ColorId>; providers: readonly QuotaProvider[];
};

const copy = {
  en: {
    ring: "Indicator", style: "Indicator style", ringStyle: "Ring", columnsStyle: "Columns", color: "Colour",
    colors: { terracotta: "Terracotta", blue: "Blue", gold: "Ochre", plum: "Plum", sky: "Sky" },
    of: "of", limitReached: (max: number) => `Up to ${max} limits`, noLimits: "No limits to show yet",
    dragHint: "Drag to reorder", more: "More limits", move: "Move", ringFirst: "The ring shows the first four.",
    waiting: "no reading yet", inCard: "In card", hide: "Hide from the card", show: "Show in the card",
  },
  ru: {
    ring: "Индикатор", style: "Вид индикатора", ringStyle: "Кольцо", columnsStyle: "Столбики", color: "Цвет",
    colors: { terracotta: "Терракота", blue: "Синий", gold: "Охра", plum: "Слива", sky: "Небо" },
    of: "из", limitReached: (max: number) => `Не больше ${max} лимитов`, noLimits: "Пока нет лимитов для показа",
    dragHint: "Перетащите, чтобы изменить порядок", more: "Ещё лимиты", move: "Переместить", ringFirst: "Кольцо покажет первые четыре.",
    waiting: "нет замера", inCard: "В карточке", hide: "Скрыть из карточки", show: "Показывать в карточке",
  },
};
type RingText = typeof copy.en;

/**
 * The limits in the indicator, in order, then the rest grouped by subscription. Ticking a limit adds it
 * at the end; its handle drags it (or Arrow Up/Down moves it); its dot opens the five colours. Every
 * other limit has an eye that keeps it in the card or leaves it out; the indicator's limits always show.
 */
export function RingChoices({ ring, chosen, colors, hidden, style, language, onChange, onColors, onHidden, onStyle }: {
  ring: RingSettings; chosen: readonly string[]; colors: Record<string, ColorId>; hidden: readonly string[]; style: IndicatorStyle;
  language: "en" | "ru"; onChange: (keys: string[]) => void; onColors: (colors: Record<string, ColorId>) => void;
  onHidden: (keys: string[]) => void; onStyle: (style: IndicatorStyle) => void;
}) {
  const [picking, setPicking] = useState<string | null>(null);
  const text = copy[language];
  const max = indicatorLimit(style);
  const shown = chosen.slice(0, max);
  const tones = indicatorTones(shown, ring.providers, colors);
  const limitTone = (key: string) => tones.limit(key, keyProvider(key, ring.providers)?.id ?? "");
  const now = Date.now();
  const preview = (count: number) => chosen.slice(0, count).flatMap(key => {
    const option = ring.options.find(item => item.key === key);
    return option ? [{ key, tone: limitTone(key).text, remaining: option.remaining, timeLeft: timeLeftPercent(option.window, now) }] : [];
  });

  function add(key: string) {
    onChange([...chosen, key]);
    // A limit in the indicator always shows in the card, so it need not stay hidden.
    if (hidden.includes(key)) onHidden(hidden.filter(item => item !== key));
  }

  function remove(key: string) {
    if (picking === key) setPicking(null);
    onChange(chosen.filter(item => item !== key));
  }

  function paint(key: string, id: ColorId) {
    const { [key]: _old, ...others } = colors;
    // The colour the limit would get anyway needs no override.
    const automatic = indicatorTones(shown, ring.providers, others).limit(key, keyProvider(key, ring.providers)?.id ?? "");
    onColors(id === automatic.id ? others : { ...others, [key]: id });
    setPicking(null);
  }

  return <section className="grid gap-2" aria-label={text.ring}>
    <div className="flex min-h-5 items-baseline gap-1.5">
      <h4 className={`mr-auto ${caps}`}>{text.ring}</h4>
      <span className="text-[11px] tabular-nums text-muted-foreground" title={chosen.length >= max ? text.limitReached(max) : undefined}>
        {Math.min(chosen.length, max)} {text.of} {max}
      </span>
    </div>
    <div role="radiogroup" aria-label={text.style} className="flex gap-1">
      {(["ring", "columns"] as const).map(option => <StyleChoice key={option} option={option} checked={style === option}
        label={option === "ring" ? text.ringStyle : text.columnsStyle} preview={preview(indicatorLimit(option))} onChoose={() => onStyle(option)} />)}
    </div>
    {ring.options.length === 0 && chosen.length === 0 && <p className="text-muted-foreground">{text.noLimits}</p>}
    {chosen.length > 0 && <ChosenList keys={chosen} max={max} ring={ring} text={text} limitTone={limitTone} picking={picking}
      onMove={onChange} onRemove={remove} onPick={key => setPicking(current => current === key ? null : key)} onPaint={paint} />}
    {chosen.length > max && <p className="text-muted-foreground">{text.ringFirst}</p>}
    <MoreLimits options={ring.options.filter(option => !chosen.includes(option.key))} hidden={hidden} full={chosen.length >= max} max={max}
      text={text} dot={id => tones.subscription(id).bg} onAdd={add} onHidden={onHidden} />
  </section>;
}

/** Limits outside the indicator, by subscription. The tick adds one to the indicator; the eye shows or hides it in the card. */
function MoreLimits({ options, hidden, full, max, text, dot, onAdd, onHidden }: {
  options: readonly RingOption[]; hidden: readonly string[]; full: boolean; max: number; text: RingText;
  dot: (subscriptionId: string) => string; onAdd: (key: string) => void; onHidden: (keys: string[]) => void;
}) {
  const groups: RingOption[][] = [];
  for (const option of options) {
    const group = groups.find(items => items[0].provider.id === option.provider.id);
    if (group) group.push(option); else groups.push([option]);
  }
  if (!groups.length) return null;
  return <div className="grid gap-1.5 border-t border-border pt-2.5">
    <div className="flex min-h-5 items-baseline gap-2">
      <h5 className={`mr-auto ${caps}`}>{text.more}</h5>
      <span aria-hidden="true" className="text-[11px] text-muted-foreground">{text.inCard}</span>
    </div>
    {groups.map(group => <div key={group[0].provider.id} role="group" aria-label={group[0].provider.label} className="grid">
      {/* The subscription's dot sits in the handle column, so its name lines up with the checkboxes. */}
      <div className="flex min-h-6 items-center gap-0.5">
        <span aria-hidden="true" className={lead}><span className={`size-2 rounded-full ${dot(group[0].provider.id)}`} /></span>
        <span className="px-1 font-medium">{group[0].provider.label}</span>
      </div>
      {group.map(option => {
        const inCard = !hidden.includes(option.key);
        return <div key={option.key} className="flex items-center gap-0.5">
          <span aria-hidden="true" className={lead} />
          <LimitCheck label={option.label} remaining={option.remaining} checked={false} disabled={full} tone={null} muted={!inCard}
            title={full ? text.limitReached(max) : undefined} onToggle={() => onAdd(option.key)} />
          <CardToggle inCard={inCard} label={`${option.provider.label} · ${option.label}`} text={text}
            onToggle={() => onHidden(inCard ? [...hidden, option.key] : hidden.filter(key => key !== option.key))} />
        </div>;
      })}
    </div>)}
  </div>;
}

/** The eye column: an open eye keeps the limit in the card, a crossed one leaves it out. */
function CardToggle({ inCard, label, text, onToggle }: { inCard: boolean; label: string; text: RingText; onToggle: () => void }) {
  return <button type="button" aria-pressed={inCard} aria-label={`${text.inCard}: ${label}`} title={inCard ? text.hide : text.show} onClick={onToggle}
    className={`${sideButton} ${inCard ? "text-popover-foreground/80" : "text-muted-foreground/70"} hover:text-popover-foreground`}>
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {inCard ? <>
        <path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0" />
        <circle cx="12" cy="12" r="3" />
      </> : <>
        <path d="M10.73 5.08a10.74 10.74 0 0 1 11.2 6.57 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-1.44 2.49" />
        <path d="M14.08 14.16a3 3 0 0 1-4.24-4.24" />
        <path d="M17.48 17.5a10.75 10.75 0 0 1-15.42-5.15 1 1 0 0 1 0-.7 10.75 10.75 0 0 1 4.45-5.14" />
        <path d="m2 2 20 20" />
      </>}
    </svg>
  </button>;
}

const caps = "text-[11px] font-medium uppercase tracking-wide text-muted-foreground";
/** Every row shares three columns: the handle (or a subscription's dot), the checkbox and its label, and one button. */
const lead = "inline-flex h-6 w-6 shrink-0 items-center justify-center [@media(any-pointer:coarse)]:w-8";
/** The right-hand column of a row: the colour dot for the indicator's limits, the eye for the rest. */
const sideButton = "inline-flex size-6 shrink-0 items-center justify-center rounded-full hover:bg-state-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(any-pointer:coarse)]:size-8";

function ChosenList({ keys, max, ring, text, limitTone, picking, onMove, onRemove, onPick, onPaint }: {
  keys: readonly string[]; max: number; ring: RingSettings; text: RingText; limitTone: (key: string) => BrandTone; picking: string | null;
  onMove: (keys: string[]) => void; onRemove: (key: string) => void; onPick: (key: string) => void; onPaint: (key: string, id: ColorId) => void;
}) {
  const reorder = useSmoothReorder(keys, onMove);
  return <ol ref={reorder.list} className="grid">
    {keys.map((key, index) => <ChosenRow key={key} rowKey={key} index={index} dimmed={index >= max} ring={ring} text={text}
      tone={limitTone(key)} picking={picking === key} lifted={reorder.active === key && reorder.lifted}
      rowProps={reorder.rowProps(key, index)} onStep={event => reorder.handleKeys(event, index)}
      onRemove={() => onRemove(key)} onPick={() => onPick(key)} onPaint={id => onPaint(key, id)} />)}
  </ol>;
}

function ChosenRow({ rowKey, dimmed, ring, text, tone: current, picking, lifted, rowProps, onStep, onRemove, onPick, onPaint }: {
  rowKey: string; index: number; dimmed: boolean; ring: RingSettings; text: RingText; tone: BrandTone; picking: boolean; lifted: boolean;
  rowProps: ReturnType<ReturnType<typeof useSmoothReorder>["rowProps"]>; onStep: (event: KeyboardEvent<HTMLElement>) => void;
  onRemove: () => void; onPick: () => void; onPaint: (id: ColorId) => void;
}) {
  const option = ring.options.find(item => item.key === rowKey);
  const subscription = keyProvider(rowKey, ring.providers)?.label ?? "";
  const name = option?.label ?? text.waiting;
  const label = `${subscription} · ${name}`;
  return <li {...rowProps} className={chosenRowClass(lifted, dimmed)}>
    <div className="flex min-h-7 items-center gap-0.5 [@media(any-pointer:coarse)]:min-h-9">
      <button type="button" data-reorder-handle="" aria-label={`${text.move}: ${label}`} title={text.dragHint} onKeyDown={onStep}
        className={`${lead} touch-none cursor-grab rounded text-muted-foreground hover:bg-state-hover active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(any-pointer:coarse)]:h-8`}>
        <svg aria-hidden="true" width="8" height="12" viewBox="0 0 8 12" fill="currentColor">
          {[2, 6, 10].flatMap(y => [<circle key={`a${y}`} cx="2" cy={y} r="1.1" />, <circle key={`b${y}`} cx="6" cy={y} r="1.1" />])}
        </svg>
      </button>
      <LimitCheck label={label} prefix={subscription} text={name} remaining={option?.remaining ?? null} checked
        disabled={false} tone={current} onToggle={onRemove} />
      <button type="button" aria-expanded={picking} aria-label={`${text.color}: ${label}`} title={text.color} onClick={onPick} className={sideButton}>
        <span aria-hidden="true" className={`size-3 rounded-full ring-1 ring-popover-foreground/25 ring-offset-1 ring-offset-popover ${current.bg}`} />
      </button>
    </div>
    {picking && <Palette label={`${text.color}: ${label}`} current={current.id} text={text} onPaint={onPaint} onClose={onPick} />}
  </li>;
}

function chosenRowClass(lifted: boolean, dimmed: boolean) {
  const base = "grid touch-pan-y select-none rounded bg-popover [-webkit-touch-callout:none]";
  return `${base} ${lifted ? "cursor-grabbing shadow-md ring-1 ring-border [&_label]:bg-transparent!" : ""} ${dimmed ? "opacity-50" : ""}`;
}

function checkBoxClass(checked: boolean, tone: BrandTone | null, disabled: boolean) {
  if (checked && tone) return `${tone.bg} text-popover`;
  return `border ${disabled ? "border-muted-foreground/30" : "border-muted-foreground/60"}`;
}

/** A checkbox that wears the limit's colour once ticked. */
function LimitCheck({ label, prefix, text = label, remaining, checked, disabled, tone: current, muted = false, title, onToggle }: {
  label: string; prefix?: string; text?: string; remaining: number | null; checked: boolean; disabled: boolean; tone: BrandTone | null;
  muted?: boolean; title?: string; onToggle: () => void;
}) {
  return <label title={title}
    className={`flex min-h-7 min-w-0 flex-1 items-center gap-2 rounded px-1 has-focus-visible:ring-2 has-focus-visible:ring-ring [@media(any-pointer:coarse)]:min-h-9 ${disabled
      ? "cursor-default text-muted-foreground" : "cursor-pointer hover:bg-state-hover active:bg-muted"}`}>
    <input type="checkbox" className="sr-only" aria-label={label} checked={checked} disabled={disabled} onChange={onToggle} />
    <span aria-hidden="true" className={`inline-flex size-3.5 shrink-0 items-center justify-center rounded-[4px] ${checkBoxClass(checked, current, disabled)}`}>
      {checked && <Icon name="Check" className="size-2.5" />}
    </span>
    {/* The subscription reads quieter than the limit, so a long pair stays one glance. */}
    <span className={`min-w-0 flex-1 wrap-anywhere ${muted ? "opacity-45" : ""}`}>
      {prefix && <span className="opacity-55">{prefix} · </span>}{text}
    </span>
    {remaining !== null && <span className={`tabular-nums text-muted-foreground ${muted ? "opacity-45" : ""}`}>{Math.round(remaining)}%</span>}
  </label>;
}

function Palette({ label, current, text, onPaint, onClose }: {
  label: string; current: ColorId; text: RingText; onPaint: (id: ColorId) => void; onClose: () => void;
}) {
  return <div role="radiogroup" aria-label={label} className="mb-1 ml-7 flex items-center gap-1"
    onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    {colorIds.map(id => <label key={id} title={text.colors[id]}
      className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full hover:bg-state-hover has-focus-visible:ring-2 has-focus-visible:ring-ring">
      <input type="radio" className="sr-only" name={`codex-quota-color-${label}`} checked={current === id}
        aria-label={text.colors[id]} onChange={() => onPaint(id)} />
      <span aria-hidden="true" className={`inline-flex size-4 rounded-full ${tone(id).bg} ${current === id
        ? "ring-2 ring-popover-foreground/70 ring-offset-2 ring-offset-popover" : ""}`} />
    </label>)}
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
