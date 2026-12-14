import { useRef } from 'react';

interface ColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

const inputCls =
  'px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-slate-700 text-xs font-bold tracking-wide text-slate-700 dark:text-slate-200 text-center focus:outline-none focus:ring-2 focus:ring-accent-500/30 focus:border-accent-500 transition-shadow';

export const ColorPicker = ({ value, onChange }: ColorPickerProps) => {
  const areaRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);
  const rgb = hexToRgb(value) || [16, 185, 129];
  const { h, s, v } = rgbToHsv(rgb[0], rgb[1], rgb[2]);

  const hsvFromEvent = (el: HTMLDivElement, e: React.PointerEvent) => {
    const rect = el.getBoundingClientRect();
    return {
      x: Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1),
      y: Math.min(Math.max((e.clientY - rect.top) / rect.height, 0), 1),
    };
  };

  const handleAreaPointer = (e: React.PointerEvent) => {
    const el = areaRef.current;
    if (!el) return;
    const { x, y } = hsvFromEvent(el, e);
    onChange(hsvToHex(h, x, 1 - y));
  };

  const handleHuePointer = (e: React.PointerEvent) => {
    const el = hueRef.current;
    if (!el) return;
    const { x } = hsvFromEvent(el, e);
    onChange(hsvToHex(x * 360, s, v));
  };

  const bindDrag = (handler: (e: React.PointerEvent) => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      handler(e);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (e.buttons === 1) handler(e);
    },
  });

  const handleRgb = (channel: 0 | 1 | 2) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
    const next = [...rgb] as [number, number, number];
    next[channel] = digits === '' ? 0 : Number(digits);
    onChange(rgbToHex(next[0], next[1], next[2]));
  };

  return (
    <div className="space-y-3.5 select-none">
      {/* Área saturación / brillo */}
      <div
        ref={areaRef}
        {...bindDrag(handleAreaPointer)}
        className="relative h-44 rounded-xl cursor-crosshair touch-none overflow-hidden border border-slate-200 dark:border-slate-700"
        style={{
          backgroundColor: `hsl(${h} 100% 50%)`,
          backgroundImage: 'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
        }}
      >
        <div
          className="absolute w-5 h-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-lg pointer-events-none"
          style={{
            left: `${s * 100}%`,
            top: `${(1 - v) * 100}%`,
            backgroundColor: `hsl(${h} ${s * 100}% ${v * 50}%)`,
          }}
        />
      </div>

      {/* Slider de tono */}
      <div
        ref={hueRef}
        {...bindDrag(handleHuePointer)}
        className="relative h-4 rounded-full cursor-pointer touch-none"
        style={{
          background: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)',
        }}
      >
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[20px] h-[20px] rounded-full border-2 border-white shadow-lg pointer-events-none"
          style={{ left: `${(h / 360) * 100}%`, backgroundColor: `hsl(${h} 100% 50%)` }}
        />
      </div>

      {/* HEX + preview */}
      <div className="flex items-center gap-2.5">
        <span className="w-11 h-11 rounded-xl border border-slate-300 dark:border-slate-600 shrink-0 shadow-md" style={{ backgroundColor: value }} />
        <div className="flex-1">
          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">HEX</p>
          <input
            type="text"
            value={value}
            onChange={(e) => {
              const val = e.target.value.toLowerCase();
              if (/^#[0-9a-f]{0,6}$/.test(val)) onChange(val);
            }}
            onBlur={() => { if (!hexToRgb(value)) onChange('#10b981'); }}
            maxLength={7}
            spellCheck={false}
            className={`${inputCls} w-full uppercase`}
          />
        </div>
      </div>

      {/* RGB */}
      <div>
        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">RGB</p>
        <div className="grid grid-cols-3 gap-2">
          {(['R', 'G', 'B'] as const).map((label, i) => (
            <div key={label} className="relative">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[9px] font-black text-slate-400">{label}</span>
              <input
                type="text"
                inputMode="numeric"
                value={rgb[i]}
                onChange={handleRgb(i as 0 | 1 | 2)}
                maxLength={3}
                className={`${inputCls} w-full pl-7`}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
