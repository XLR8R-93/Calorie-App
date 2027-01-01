import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { dayOf, type Day } from '../core/dates';
import { toUnit, type EnergyUnit } from '../core/energy';

const PATHS = {
  today: 'M12 3a9 9 0 1 0 9 9M12 7v5l3 2',
  progress: 'M4 19V5M4 19h16M7 15l4-5 3 3 5-7',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20c1-4 4-5.5 7.5-5.5s6.500 1.500 7.500 5.500',
  scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 8v8M11 8v8M13.500 8v8M16 8v8',
  plus: 'M12 5v14M5 12h14',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  drop: 'M12 3.500c3.500 4.200 5.500 7 5.500 10a5.500 5.500 0 0 1-11 0c0-3 2-5.800 5.500-10Z',
  repeat: 'M5 11a6 6 0 0 1 6-6h7M15 2l3 3-3 3M19 13a6 6 0 0 1-6 6H6M9 22l-3-3 3-3',
  trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13M10 11v5M14 11v5',
  share: 'M12 15V4M8 7l4-4 4 4M6 11H5v9h14v-9h-1',
  torch: 'M8 3h8v4l-2 3v11h-4V10L8 7ZM12 13v2',
  run: 'M14 5.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3ZM7 10l4-2.500 3 2.500 3 1M11 7.500 10 14l4 3v5M10 14l-2 4H4',
  week: 'M5 20v-6M10 20V9M15 20v-8M20 20V4',
  saved: 'M7 4h10a1 1 0 0 1 1 1v15l-6-4.500L6 20V5a1 1 0 0 1 1-1Z',
  edit: 'M5 19l1-4L16 5l3 3L9 18l-4 1Z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l4 4',
} as const;

export function Icon({ name, size = 24 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** What the energy unit is called on screen. Stored values stay 'kcal', the exact unit. */
export const unitName = (unit: EnergyUnit) => (unit === 'kJ' ? 'kJ' : 'cals');
export const energy = (kcal: number, unit: EnergyUnit) => Math.round(toUnit(kcal, unit)).toLocaleString('en-AU');
export const grams = (g: number) => (Math.round(g * 10) / 10).toLocaleString('en-AU');

/** Reads what people type on an iPhone number pad, comma decimals included. */
export function parseNumber(s: string): number | null {
  const t = s.trim().replace(',', '.');
  return /^\d+(\.\d*)?$|^\.\d+$/.test(t) ? Number(t) : null;
}
export const inRange = (n: number | null, min: number, max: number): n is number => n !== null && n >= min && n <= max;
export const show = (n: number | null | undefined, digits = 1) =>
  n === null || n === undefined ? '' : String(Number(n.toFixed(digits)));

/** Something read from the clock, kept right as time passes and when the app is reopened. */
function useClock<T extends string | number>(read: () => T): T {
  const [value, setValue] = useState(read);
  useEffect(() => {
    const check = () => setValue(read);
    const t = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return value;
}
export const useToday = (): Day => useClock(() => dayOf(Date.now()));
export const useHour = () => useClock(() => new Date().getHours());

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Runs from the old number to the new one in about half a second. */
export function useCountUp(target: number): number {
  const [shown, setShown] = useState(target);
  const at = useRef(target);
  useEffect(() => {
    const from = at.current;
    if (from === target) return;
    const show = (v: number) => setShown((at.current = v));
    if (calm.matches) return show(target);
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const k = Math.min(1, Math.max(0, (now - start) / 600));
      show(k === 1 ? target : from + (target - from) * (1 - (1 - k) ** 3));
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}

/** Slides the open sheet away, then runs `then`. The sheet can't be tapped on its way out. */
export function closeSheet(then: () => void) {
  const open = [...document.querySelectorAll<HTMLDialogElement>('dialog.sheet[open]')].at(-1);
  if (!open || calm.matches) return then();
  if (open.inert) return;
  open.inert = true;
  open.classList.add('closing');
  setTimeout(then, 200);
}

let setParty: (text: string) => void = () => {};
/** A short burst of confetti and a few words, for reaching a goal. */
export const celebrate = (text: string) => setParty(text);

export function Celebration() {
  const [party, set] = useState<{ text: string; id: number } | null>(null);
  const area = useRef<HTMLDivElement>(null);
  setParty = (text) => set({ text, id: Date.now() });
  useEffect(() => {
    if (!party) return;
    area.current?.hidePopover?.();
    area.current?.showPopover?.();
    const timer = setTimeout(() => set(null), 2600);
    return () => clearTimeout(timer);
  }, [party]);
  return (
    <div class="party" role="status" popover="manual" ref={area}>
      {party && (
        <div key={party.id}>
          <div aria-hidden="true">
            {Array.from({ length: 36 }, (_, i) => {
              const angle = (i / 36) * 2 * Math.PI;
              const far = 90 + ((i * 53) % 90);
              return <i key={i} style={{ '--x': `${Math.cos(angle) * far}px`, '--y': `${Math.sin(angle) * far - 60}px`, '--spin': `${(i * 97) % 720}deg`, animationDelay: `${(i % 6) * 15}ms` }} />;
            })}
          </div>
          <p>{party.text}</p>
        </div>
      )}
    </div>
  );
}

export function Sheet({ title, onClose, children, back, tall }: { title: string; onClose: () => void; children: ComponentChildren; back?: () => void; tall?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      class={tall ? 'sheet tall' : 'sheet'}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div class="sheet-body">
        <header class="sheet-head">
          {back ? (
            <button type="button" class="link" onClick={back}>Back</button>
          ) : (
            <span />
          )}
          <h2 tabIndex={-1} autofocus>{title}</h2>
          <button type="button" class="link" onClick={onClose}>Close</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const name = useRef(`seg-${Math.random().toString(36).slice(2)}`).current;
  return (
    <div class="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value} class={o.value === value ? 'on' : ''}>
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

type FieldProps = {
  type?: 'text' | 'date';
  placeholder?: string;
  inputMode?: 'decimal' | 'numeric';
  autocomplete?: 'off' | 'given-name';
  autocapitalize?: 'sentences' | 'words';
  maxLength?: number;
  min?: string;
  max?: string;
  label: string;
  value: string;
  onInput: (v: string) => void;
  suffix?: ComponentChildren;
  error?: string | null;
};
export function Field({ label, value, onInput, suffix, error, type, ...rest }: FieldProps) {
  return (
    <div class="field-wrap">
      <label class="field">
        <span>{label}</span>
        <input {...rest} type={(type ?? 'text') as 'text'} value={value} aria-invalid={error ? 'true' : undefined} onInput={(e) => onInput((e.target as HTMLInputElement).value)} />
        {suffix && <span class="suffix">{suffix}</span>}
      </label>
      {error && <p class="error" role="alert">{error}</p>}
    </div>
  );
}
export const NumberField = (p: FieldProps) => <Field inputMode="decimal" autocomplete="off" placeholder="0" {...p} />;

/** Swipe left to reveal the actions. They are real buttons, so VoiceOver finds them too. */
export function SwipeRow({ children, onTap, label, actions }: { children: ComponentChildren; onTap?: () => void; label?: string; actions: { label: string; icon: keyof typeof PATHS; danger?: boolean; run: () => void }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div class="swipe" ref={ref}>
      {onTap ? (
        <button type="button" class="row" aria-label={label} onClick={onTap}>{children}</button>
      ) : (
        <div class="row">{children}</div>
      )}
      <div class="swipe-actions">
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            class={a.danger ? 'danger' : ''}
            onClick={() => {
              ref.current?.scrollTo({ left: 0, behavior: 'smooth' });
              a.run();
            }}
          >
            <Icon name={a.icon} size={20} />
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface ToastState { text: string; undo?: () => void }
let setToast: (t: ToastState | null) => void = () => {};
export const toast = (text: string, undo?: () => void) => setToast({ text, undo });

export function Toast() {
  const [t, set] = useState<ToastState | null>(null);
  const area = useRef<HTMLDivElement>(null);
  setToast = set;
  useEffect(() => {
    if (!t) return;
    // Reopening as a popover puts it above any open sheet.
    area.current?.hidePopover?.();
    area.current?.showPopover?.();
    const timer = setTimeout(() => set(null), t.undo ? 6000 : 4000);
    return () => clearTimeout(timer);
  }, [t]);
  return (
    <div class="toast-area" role="status" popover="manual" ref={area}>
      {t && (
        <div class="toast">
          <span>{t.text}</span>
          {t.undo && (
            <button type="button" onClick={() => { t.undo!(); set(null); }}>Undo</button>
          )}
        </div>
      )}
    </div>
  );
}
