import { useI18n } from "../../i18n";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import './ColorPicker.css';
import { useTheme } from '../../contexts/ThemeContext';
import { ActionButton } from './primitives';

const PALETTE_LABELS: Record<string, string> = {
  primary: 'Primary', secondary: 'Secondary', accent: 'Accent',
  background: 'Page background', surface: 'Cards and panels', surface_elevated: 'Raised surfaces',
  text: 'Main text', text_muted: 'Muted text', border: 'Borders',
  error: 'Error', success: 'Success', warning: 'Warning',
};

interface ColorPickerProps {
  value: string;
  onChange: (color: string) => void;
  label?: string;
  defaultColor?: string;
  showAlpha?: boolean;
}

interface HsvColor {
  h: number;
  s: number;
  v: number;
}

const HEX_COLOR = /^#?([\da-f]{6})$/i;

export function normalizeHexInput(value: string): string | null {
  const sanitized = value.replace(/[^\da-f]/gi, '').slice(0, 6);
  return sanitized.length === 6 ? `#${sanitized.toUpperCase()}` : null;
}

export function hexToHsv(color: string): HsvColor | null {
  const match = color.match(HEX_COLOR);
  if (!match) return null;

  const value = Number.parseInt(match[1], 16);
  const red = ((value >> 16) & 255) / 255;
  const green = ((value >> 8) & 255) / 255;
  const blue = (value & 255) / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;

  if (delta) {
    if (max === red) hue = ((green - blue) / delta) % 6;
    else if (max === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;
    hue = (hue * 60 + 360) % 360;
  }

  return { h: hue, s: max ? delta / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: HsvColor): string {
  const chroma = v * s;
  const section = h / 60;
  const x = chroma * (1 - Math.abs((section % 2) - 1));
  const offset = v - chroma;
  let rgb = [0, 0, 0];

  if (section < 1) rgb = [chroma, x, 0];
  else if (section < 2) rgb = [x, chroma, 0];
  else if (section < 3) rgb = [0, chroma, x];
  else if (section < 4) rgb = [0, x, chroma];
  else if (section < 5) rgb = [x, 0, chroma];
  else rgb = [chroma, 0, x];

  return `#${rgb
    .map((channel) => Math.round((channel + offset) * 255).toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

declare global {
  interface Window {
    EyeDropper?: new () => {
      open: () => Promise<{ sRGBHex: string }>;
    };
  }
}

export default function ColorPicker({
  value,
  onChange,
  label,
  defaultColor,
  showAlpha: _showAlpha = false,
}: ColorPickerProps) {
  const { text } = useI18n();
  const { themeColors } = useTheme({ optional: true });
  const palette = Object.entries(themeColors).filter((entry): entry is [string, string] =>
    typeof entry[1] === 'string' && entry[1].trim().length > 0
  );
  const [customOpen, setCustomOpen] = useState(false);
  const currentColor = value || defaultColor || '#000000';
  const [isOpen, setIsOpen] = useState(false);
  const [hsv, setHsv] = useState<HsvColor>(() =>
    hexToHsv(currentColor) ?? { h: 0, s: 0, v: 0 }
  );
  const [hexInput, setHexInput] = useState(hexToHsv(currentColor) ? currentColor.toUpperCase() : '');
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLButtonElement>(null);
  const customTileRef = useRef<HTMLButtonElement>(null);
  const hexInputRef = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<'palette' | 'custom' | 'hex'>('palette');
  const restoreFocusOnClose = useRef(false);

  const closeAndRestoreFocus = () => {
    restoreFocusOnClose.current = true;
    setIsOpen(false);
  };

  useEffect(() => {
    const parsed = hexToHsv(currentColor);
    if (parsed) {
      setHsv((previous) => ({ ...parsed, h: parsed.s ? parsed.h : previous.h }));
    } else {
      setHsv({ h: 0, s: 0, v: 0 });
    }
    // CSS palette values need not have a hex representation. Retire the
    // previous draft so merely focusing or leaving this input cannot commit it.
    setHexInput(parsed ? currentColor.toUpperCase() : '');
  }, [currentColor]);

  const updateDropdownPosition = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const width = Math.min(360, window.innerWidth - 24);
    const height = dropdownRef.current?.offsetHeight ?? 340;
    const openAbove = window.innerHeight - rect.bottom < height + 20 && rect.top > height;
    setDropdownPosition({
      top: openAbove ? Math.max(12, rect.top - height - 8) : rect.bottom + 8,
      left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
    });
  };

  useLayoutEffect(() => {
    if (isOpen) updateDropdownPosition();
  }, [isOpen, customOpen, palette.length]);

  useLayoutEffect(() => {
    if (!isOpen) {
      if (restoreFocusOnClose.current) {
        restoreFocusOnClose.current = false;
        previewRef.current?.focus();
      }
      return;
    }
    if (pendingFocus.current === 'hex') hexInputRef.current?.focus();
    else if (pendingFocus.current === 'custom') customTileRef.current?.focus();
    else {
      const selected = dropdownRef.current?.querySelector<HTMLButtonElement>('.color-picker-palette-tile[aria-pressed="true"]');
      (selected ?? dropdownRef.current?.querySelector<HTMLButtonElement>('.color-picker-palette-tile'))?.focus();
    }
  }, [isOpen, customOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const reposition = () => updateDropdownPosition();
    const closeOnOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!containerRef.current?.contains(target) && !dropdownRef.current?.contains(target)) {
        setIsOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeAndRestoreFocus();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('mousedown', closeOnOutsideClick);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('mousedown', closeOnOutsideClick);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [isOpen]);

  const commitHsv = (next: HsvColor) => {
    const hex = hsvToHex(next);
    setHsv(next);
    setHexInput(hex);
    onChange(hex);
  };

  const updateFromPointer = (
    event: ReactPointerEvent<HTMLDivElement>,
    type: 'saturation' | 'hue'
  ) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    commitHsv(type === 'hue' ? { ...hsv, h: x * 359.999 } : { ...hsv, s: x, v: 1 - y });
  };

  const commitHexInput = () => {
    const normalized = hexInput.startsWith('#') ? hexInput : `#${hexInput}`;
    const parsed = hexToHsv(normalized);
    if (!parsed) {
      setHexInput(hexToHsv(currentColor) ? currentColor.toUpperCase() : '');
      return;
    }
    const hex = `#${normalized.replace('#', '').toUpperCase()}`;
    setHsv((previous) => ({ ...parsed, h: parsed.s ? parsed.h : previous.h }));
    setHexInput(hex);
    if (hex !== currentColor.toUpperCase()) onChange(hex);
  };

  const pickFromScreen = async () => {
    if (!window.EyeDropper) return;
    try {
      const result = await new window.EyeDropper().open();
      const parsed = hexToHsv(result.sRGBHex);
      if (parsed) commitHsv(parsed);
    } catch {
      // Closing the native eyedropper without choosing a color is expected.
    }
  };

  const hueColor = hsvToHex({ h: hsv.h, s: 1, v: 1 });

  return (
    <div className="color-picker" ref={containerRef}>
      {label && <label className="color-picker-label">{label}</label>}
      <button
        type="button"
        className="color-picker-preview"
        ref={previewRef}
        onClick={() => { pendingFocus.current = 'palette'; setCustomOpen(false); setIsOpen((open) => !open); }}
        aria-label={text("Open color picker")}
        aria-expanded={isOpen}
      >
        <span className="color-picker-preview-swatch" style={{ backgroundColor: currentColor }} />
        <span className="color-picker-value">
          {value || defaultColor || text("No color")}
        </span>
      </button>

      {isOpen && createPortal(
        <div
          ref={dropdownRef}
          className="color-picker-dropdown"
          style={{ position: 'fixed', top: dropdownPosition.top, left: dropdownPosition.left }}
          role="dialog"
          aria-label={text("Solid color picker")}
        >
          {!customOpen ? (
            <>
              <div className="color-picker-palette-title">{text("Site colors")}</div>
              <div className="color-picker-palette">
                {palette.map(([key, color]) => (
                  <button
                    key={key}
                    type="button"
                    className="color-picker-palette-tile"
                    style={{ backgroundColor: color }}
                    title={`${text(PALETTE_LABELS[key] || key)}: ${color}`}
                    aria-label={`${text(PALETTE_LABELS[key] || key)}: ${color}`}
                    aria-pressed={currentColor.toLowerCase() === color.toLowerCase()}
                    onClick={() => { onChange(color); closeAndRestoreFocus(); }}
                  />
                ))}
                <button
                  type="button"
                  className="color-picker-palette-tile color-picker-palette-custom"
                  ref={customTileRef}
                  aria-label={text("Choose a custom color")}
                  title={text("Choose a custom color")}
                  onClick={() => { pendingFocus.current = 'hex'; setCustomOpen(true); }}
                >
                  <span aria-hidden="true">+</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <ActionButton variant="ghost" size="sm" className="color-picker-back" onClick={() => { pendingFocus.current = 'custom'; setCustomOpen(false); }}>
                {text("Back to site colors")}
              </ActionButton>
              <div
                className="color-picker-saturation"
                style={{ backgroundColor: hueColor }}
                onPointerDown={(event) => updateFromPointer(event, 'saturation')}
                onPointerMove={(event) => event.buttons === 1 && updateFromPointer(event, 'saturation')}
                aria-label={text("Color saturation and brightness")}
              >
                <span
                  className="color-picker-handle"
                  style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, backgroundColor: currentColor }}
                />
              </div>

              <div
                className="color-picker-hue"
                onPointerDown={(event) => updateFromPointer(event, 'hue')}
                onPointerMove={(event) => event.buttons === 1 && updateFromPointer(event, 'hue')}
                aria-label={text("Hue")}
              >
                <span className="color-picker-hue-handle" style={{ left: `${(hsv.h / 360) * 100}%`, backgroundColor: hueColor }} />
              </div>

              <div className="color-picker-controls">
                <label className="color-picker-hex-field">
                  <span className="color-picker-current-swatch" style={{ backgroundColor: currentColor }} />
                  <span className="color-picker-hash">#</span>
                  <input
                    ref={hexInputRef}
                    value={hexInput.replace('#', '')}
                    onChange={(event) => {
                      const sanitized = event.target.value.replace(/[^\da-f]/gi, '').slice(0, 6);
                      const nextInput = `#${sanitized}`;
                      setHexInput(nextInput);
                      const normalized = normalizeHexInput(sanitized);
                      if (normalized) {
                        const parsed = hexToHsv(normalized);
                        if (parsed) {
                          setHsv((previous) => ({
                            ...parsed,
                            h: parsed.s ? parsed.h : previous.h,
                          }));
                          onChange(normalized);
                        }
                      }
                    }}
                    onBlur={commitHexInput}
                    onKeyDown={(event) => event.key === 'Enter' && commitHexInput()}
                    maxLength={7}
                    spellCheck={false}
                    aria-label={text("Hex color")}
                  />
                </label>
                {window.EyeDropper && (
                  <button type="button" className="color-picker-eyedropper" onClick={pickFromScreen} aria-label={text("Pick color from screen")}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="m19.4 3.2 1.4 1.4a2 2 0 0 1 0 2.8l-3 3 1.1 1.1-2.1 2.1-1.1-1.1-7.8 7.8-4.2.9.9-4.2 7.8-7.8-1-1 2.1-2.1 1 1 3-3a2 2 0 0 1 2.8 0ZM6.3 16.1l-.5 2.1 2.1-.5 7.4-7.4-1.6-1.6Z" />
                    </svg>
                  </button>
                )}
              </div>

            </>
          )}

          {(defaultColor || value) && (
            <div className="color-picker-actions">
              {defaultColor && value !== defaultColor && <button type="button" onClick={() => onChange(defaultColor)}>{text("Reset")}</button>}
              {value && <button type="button" onClick={() => { onChange(''); closeAndRestoreFocus(); }}>{text("Clear color")}</button>}
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}
