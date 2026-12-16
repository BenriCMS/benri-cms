export interface SolidColor {
  /** Opaque RGB hex, suitable for color controls and HSV conversion. */
  hex: string;
  alpha: number;
}

/** Read saved CSS colors without relying on a browser or canvas. */
export function parseSolidColor(value: string): SolidColor | null {
  const color = value.trim();
  if (/^#[\da-f]{3,4}$/i.test(color)) {
    return parseSolidColor(
      `#${color
        .slice(1)
        .split('')
        .map((part) => part + part)
        .join('')}`
    );
  }
  if (/^#[\da-f]{6}([\da-f]{2})?$/i.test(color)) {
    return {
      hex: color.slice(0, 7).toUpperCase(),
      alpha: color.length === 9 ? Number.parseInt(color.slice(7), 16) / 255 : 1,
    };
  }
  if (color.toLowerCase() === 'transparent')
    return { hex: '#000000', alpha: 0 };
  const rgb = color.match(/^rgba?\(\s*([^()]*)\s*\)$/i);
  if (!rgb) return null;
  const parts = rgb[1].trim().split(/\s*[,/]\s*|\s+/);
  if (parts.length !== 3 && parts.length !== 4) return null;
  const number = (part: string, maximum: number): number | null => {
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)%?$/.test(part)) return null;
    const value = Number.parseFloat(part);
    const limit = part.endsWith('%') ? 100 : maximum;
    return value <= limit ? value / limit : null;
  };
  const channels = parts.slice(0, 3).map((part) => number(part, 255));
  const alpha = parts.length === 4 ? number(parts[3], 1) : 1;
  if (channels.some((channel) => channel === null) || alpha === null)
    return null;
  return {
    hex: `#${channels
      .map((channel) =>
        Math.round(channel! * 255)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')}`.toUpperCase(),
    alpha,
  };
}

/** Preserve opacity when changing RGB; keep existing opaque output compatible. */
export function withColorAlpha(hex: string, alpha: number): string {
  const color = parseSolidColor(hex);
  if (!color) return hex;
  const byte = Math.round(
    Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : color.alpha)) * 255
  );
  return `${color.hex}${byte === 255 ? '' : byte.toString(16).padStart(2, '0').toUpperCase()}`;
}
