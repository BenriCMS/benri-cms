import { useState, useEffect } from 'react';
import SliderControl from './SliderControl';

interface SpacingControlProps {
  value: string | number;
  onChange: (spacing: string) => void;
  label?: string;
  placeholder?: string;
}

const TOKEN_PIXELS: Record<string, number> = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  '2xl': 48,
  '3xl': 64,
};

// Map value to pixel approximation for slider
export const valueToPixels = (value: string | number): number => {
  if (value === '') return 32; // default 2rem
  if (typeof value === 'number') return value;
  if (value in TOKEN_PIXELS) return TOKEN_PIXELS[value];
  const num = parseFloat(value);
  if (value.endsWith('rem')) return num * 16;
  if (value.endsWith('em')) return num * 16;
  if (value.endsWith('px')) return num;
  if (value.endsWith('%')) return num;
  return Number.isNaN(num) ? 32 : num;
};

export const pixelsToSpacing = (pixels: number): string => `${pixels}px`;

export default function SpacingControl({
  value,
  onChange,
  label,
  placeholder: _placeholder,
}: SpacingControlProps) {
  const [sliderValue, setSliderValue] = useState(valueToPixels(value));

  useEffect(() => {
    setSliderValue(valueToPixels(value));
  }, [value]);

  const handleSliderChange = (pixels: number) => {
    setSliderValue(pixels);
    onChange(pixelsToSpacing(pixels));
  };

  return (
    <SliderControl
      label={label}
      value={sliderValue}
      min={0}
      max={128}
      step={1}
      displayValue={pixelsToSpacing(sliderValue)}
      onChange={handleSliderChange}
    />
  );
}
