import { useRef, useState } from "react";
import type { RampStop } from "@/lib/matgen";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function fmt(v: number, step: number, int: boolean) {
  if (int) return String(Math.round(v));
  const d = step < 0.001 ? 4 : step < 0.01 ? 3 : 2;
  return v.toFixed(d).replace(/\.?0+$/, "") || "0";
}

interface NumProps {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  int?: boolean;
  /** показывать заливку по диапазону */
  bar?: boolean;
  className?: string;
  label?: string;
}

/** Числовое поле: перетаскивание = изменение, клик = ввод. Shift — точнее. */
export function NumberField({ value, onChange, min, max, step = 0.01, int = false, bar = true, className = "", label }: NumProps) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState("");
  const drag = useRef<{ x: number; v: number; moved: boolean } | null>(null);
  const finite = min !== undefined && max !== undefined;
  const range = finite ? max! - min! : 10;

  const apply = (v: number) => {
    let n = int ? Math.round(v) : Math.round(v / (step / 10)) * (step / 10);
    if (min !== undefined) n = Math.max(min, n);
    if (max !== undefined) n = Math.min(max, n);
    onChange(n);
  };

  if (edit) {
    return (
      <input
        autoFocus
        aria-label={label}
        className={`h-[18px] w-full bg-[#0c0c0d] border border-[#55555c] rounded-[2px] px-1 text-center outline-none ${className}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const n = parseFloat(text.replace(",", "."));
          if (!isNaN(n)) apply(n);
          setEdit(false);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setEdit(false);
        }}
        onPointerDown={(e) => e.stopPropagation()}
      />
    );
  }
  const frac = finite && bar ? clamp((value - min!) / (range || 1), 0, 1) : 0;
  return (
    <div
      role={label ? "spinbutton" : undefined}
      aria-label={label}
      aria-valuenow={label ? value : undefined}
      aria-valuemin={label ? min : undefined}
      aria-valuemax={label ? max : undefined}
      tabIndex={label ? 0 : undefined}
      onKeyDown={(e) => {
        if (!label) return;
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          apply(value + (e.key === "ArrowUp" ? step : -step));
        } else if (e.key === "Enter") {
          e.preventDefault();
          setText(fmt(value, step, int));
          setEdit(true);
        }
      }}
      className={`relative h-[18px] w-full overflow-hidden rounded-[2px] border border-[#2a2a2e] bg-[#0f0f11] text-center leading-[16px] cursor-ew-resize select-none hover:border-[#55555c] ${className}`}
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, v: value, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        if (Math.abs(dx) > 2) d.moved = true;
        if (!d.moved) return;
        const per = (finite && range <= 40 ? range / 240 : int ? 0.25 : Math.max(step, Math.abs(d.v) / 300 + 0.002)) * (e.shiftKey ? 0.1 : 1);
        apply(d.v + dx * per);
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        if (d && !d.moved) {
          setText(fmt(value, step, int));
          setEdit(true);
        }
      }}
    >
      {finite && bar && <div className="absolute inset-y-0 left-0 bg-[#ffffff14]" style={{ width: `${frac * 100}%` }} />}
      <span className="relative tabular-nums text-[11px]">{fmt(value, step, int)}</span>
    </div>
  );
}

export function ColorField({ value, onChange, showHex = true }: { value: string; onChange: (v: string) => void; showHex?: boolean }) {
  return (
    <div className="flex items-center gap-1 w-full" onPointerDown={(e) => e.stopPropagation()}>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      {showHex && <span className="text-[10px] text-[#8a8a92] tabular-nums uppercase">{value}</span>}
    </div>
  );
}

export function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      className={`h-[16px] w-[28px] rounded-[2px] border ${value ? "bg-[#f2f2f3] border-[#f2f2f3]" : "bg-transparent border-[#3a3a40]"} relative`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => onChange(!value)}
    >
      <span className={`absolute top-[2px] h-[10px] w-[10px] ${value ? "right-[2px] bg-[#0c0c0d]" : "left-[2px] bg-[#666]"}`} />
    </button>
  );
}

export function Select({ value, options, onChange }: { value: number; options: string[]; onChange: (v: number) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(parseInt(e.target.value))} onPointerDown={(e) => e.stopPropagation()}>
      {options.map((o, i) => (
        <option key={i} value={i}>
          {o}
        </option>
      ))}
    </select>
  );
}

/** Редактор цветовой рампы: клик по полосе — добавить стоп, перетаскивание — сдвиг. */
export function RampEditor({ stops, onChange }: { stops: RampStop[]; onChange: (s: RampStop[]) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState(0);
  const drag = useRef<number | null>(null);
  const sorted = stops.map((s, i) => ({ ...s, i })).sort((a, b) => a.pos - b.pos);
  const css = `linear-gradient(90deg, ${sorted.map((s) => `${s.color} ${s.pos * 100}%`).join(", ")})`;
  // индекс зажимаем на уровне значения — без effect'а и каскадных рендеров
  const selIdx = Math.min(sel, stops.length - 1);
  const cur = stops[selIdx];

  const posFrom = (cx: number) => {
    const r = bar.current!.getBoundingClientRect();
    return clamp((cx - r.left) / r.width, 0, 1);
  };
  return (
    <div className="w-full" onPointerDown={(e) => e.stopPropagation()}>
      <div
        ref={bar}
        className="relative h-[16px] rounded-[2px] border border-[#34343a] cursor-copy"
        style={{ background: css }}
        onDoubleClick={(e) => {
          if (stops.length >= 8) return;
          const p = posFrom(e.clientX);
          // цвет по соседям
          const lo = [...sorted].reverse().find((s) => s.pos <= p) ?? sorted[0];
          onChange([...stops, { pos: p, color: lo.color }]);
          setSel(stops.length);
        }}
      >
        {stops.map((s, i) => (
          <div
            key={i}
            className="absolute -bottom-[5px] h-[10px] w-[8px] -ml-[4px] cursor-ew-resize"
            style={{ left: `${s.pos * 100}%`, background: s.color, border: `1.5px solid ${i === selIdx ? "#fff" : "#000"}`, borderRadius: 1, zIndex: i === selIdx ? 2 : 1 }}
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              setSel(i);
              drag.current = i;
            }}
            onPointerMove={(e) => {
              if (drag.current !== i) return;
              const p = Math.round(posFrom(e.clientX) * 1000) / 1000;
              onChange(stops.map((x, k) => (k === i ? { ...x, pos: p } : x)));
            }}
            onPointerUp={() => (drag.current = null)}
          />
        ))}
      </div>
      <div className="mt-[9px] flex items-center gap-1">
        {cur && <input type="color" value={cur.color} onChange={(e) => onChange(stops.map((x, k) => (k === selIdx ? { ...x, color: e.target.value } : x)))} />}
        {cur && (
          <div className="w-[52px]">
            <NumberField value={cur.pos} min={0} max={1} step={0.001} onChange={(v) => onChange(stops.map((x, k) => (k === selIdx ? { ...x, pos: v } : x)))} bar={false} />
          </div>
        )}
        <button
          className="h-[16px] px-1.5 text-[10px] border border-[#34343a] rounded-[2px] text-[#8a8a92] hover:text-white"
          disabled={stops.length <= 2}
          onClick={() => stops.length > 2 && onChange(stops.filter((_, k) => k !== selIdx))}
        >
          −
        </button>
        <button
          className="h-[16px] px-1.5 text-[10px] border border-[#34343a] rounded-[2px] text-[#8a8a92] hover:text-white"
          disabled={stops.length >= 8}
          onClick={() => {
            if (stops.length >= 8) return;
            onChange([...stops, { pos: 0.5, color: cur?.color ?? "#808080" }]);
            setSel(stops.length);
          }}
        >
          +
        </button>
        <span className="ml-auto text-[9px] text-[#55555c]">2× клик</span>
      </div>
    </div>
  );
}
