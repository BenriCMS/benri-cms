import { useI18n } from "../../i18n";
import { useState, useEffect, useMemo } from 'react';
import './GradientPicker.css';
import { ThemeColors } from '../../api/client';

interface GradientPickerProps {
  value: string;
  onChange: (gradient: string) => void;
  label?: string;
  themeColors?: Partial<ThemeColors>;
}

interface GradientStop {
  color: string;
  position: number;
}

// Generate preset gradients based on theme colors
const generatePresetGradients = (themeColors: Partial<ThemeColors>) => {
  const primary = themeColors.primary || '#2563eb';
  const secondary = themeColors.secondary || '#7c3aed';
  const accent = themeColors.accent || '#06b6d4';
  const background = themeColors.background || '#ffffff';
  const text = themeColors.text || '#0f172a';
  const surface = themeColors.surface || '#f8fafc';

  return [
    {
      name: 'Primary to Secondary',
      value: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`,
    },
    {
      name: 'Primary to Accent',
      value: `linear-gradient(135deg, ${primary} 0%, ${accent} 100%)`,
    },
    {
      name: 'Secondary to Accent',
      value: `linear-gradient(135deg, ${secondary} 0%, ${accent} 100%)`,
    },
    {
      name: 'Primary to Background',
      value: `linear-gradient(135deg, ${primary} 0%, ${background} 100%)`,
    },
    {
      name: 'Surface to Primary',
      value: `linear-gradient(135deg, ${surface} 0%, ${primary} 100%)`,
    },
    {
      name: 'Text to Primary',
      value: `linear-gradient(135deg, ${text} 0%, ${primary} 50%, ${secondary} 100%)`,
    },
    // Keep some classic presets as fallback
    {
      name: 'Sunset',
      value: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
    },
    {
      name: 'Ocean',
      value: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    },
  ];
};

const DIRECTIONS = [
  { label: '↗', value: '135deg', name: 'Diagonal' },
  { label: '→', value: '90deg', name: 'Horizontal' },
  { label: '↓', value: '180deg', name: 'Vertical' },
  { label: '↙', value: '225deg', name: 'Diagonal Down' },
  { label: '←', value: '270deg', name: 'Horizontal Left' },
  { label: '↑', value: '0deg', name: 'Vertical Up' },
];

export default function GradientPicker({
  value,
  onChange,
  label,
  themeColors,
}: GradientPickerProps) {
  const { text } = useI18n();
  const [mode, setMode] = useState<'presets' | 'custom'>('presets');
  const [direction, setDirection] = useState('135deg');
  const [stops, setStops] = useState<GradientStop[]>([
    { color: themeColors?.primary || '#667eea', position: 0 },
    { color: themeColors?.secondary || '#764ba2', position: 100 },
  ]);

  // Generate preset gradients based on theme colors
  const presetGradients = useMemo(
    () => generatePresetGradients(themeColors || {}),
    [themeColors]
  );

  // Parse existing gradient value
  useEffect(() => {
    if (value && value.includes('linear-gradient')) {
      const match = value.match(/linear-gradient\((\d+deg),\s*(.+)\)/);
      if (match) {
        setDirection(match[1]);
        // Parse color stops
        const stopsStr = match[2];
        const colorStops = stopsStr.split(/,\s*(?=#|rgb|hsl)/);
        const parsedStops = colorStops.map((stop) => {
          const parts = stop
            .trim()
            .match(/(#[a-fA-F0-9]+|rgb[^)]+\)|hsl[^)]+\))\s*(\d+)?%?/);
          if (parts) {
            return {
              color: parts[1],
              position: parts[2] ? parseInt(parts[2]) : 0,
            };
          }
          return { color: '#000000', position: 0 };
        });
        if (parsedStops.length >= 2) {
          setStops(parsedStops);
        }
      }
    }
  }, []);

  const generateGradient = (dir: string, colorStops: GradientStop[]) => {
    const stopsStr = colorStops
      .map((s) => `${s.color} ${s.position}%`)
      .join(', ');
    return `linear-gradient(${dir}, ${stopsStr})`;
  };

  const handleDirectionChange = (newDirection: string) => {
    setDirection(newDirection);
    onChange(generateGradient(newDirection, stops));
  };

  const handleStopColorChange = (index: number, color: string) => {
    const newStops = [...stops];
    newStops[index] = { ...newStops[index], color };
    setStops(newStops);
    onChange(generateGradient(direction, newStops));
  };

  const handleStopPositionChange = (index: number, position: number) => {
    const newStops = [...stops];
    newStops[index] = { ...newStops[index], position };
    setStops(newStops);
    onChange(generateGradient(direction, newStops));
  };

  const addStop = () => {
    if (stops.length < 5) {
      const newStops = [...stops, { color: '#888888', position: 50 }];
      setStops(newStops);
      onChange(generateGradient(direction, newStops));
    }
  };

  const removeStop = (index: number) => {
    if (stops.length > 2) {
      const newStops = stops.filter((_, i) => i !== index);
      setStops(newStops);
      onChange(generateGradient(direction, newStops));
    }
  };

  const currentGradient =
    mode === 'custom'
      ? generateGradient(direction, stops)
      : value || presetGradients[0].value;

  return (
    <div className="gradient-picker">
      {label && <label className="gradient-picker-label">{label}</label>}

      {/* Preview */}
      <div
        className="gradient-picker-preview"
        style={{ background: currentGradient }}
      />

      {/* Mode tabs */}
      <div className="gradient-picker-tabs">
        <button
          type="button"
          className={`gradient-picker-tab ${mode === 'presets' ? 'gradient-picker-tab--active' : ''}`}
          onClick={() => setMode('presets')}
        >
          {text("Presets")}</button>
        <button
          type="button"
          className={`gradient-picker-tab ${mode === 'custom' ? 'gradient-picker-tab--active' : ''}`}
          onClick={() => setMode('custom')}
        >
          {text("Custom")}</button>
      </div>

      {mode === 'presets' ? (
        <div className="gradient-picker-presets">
          {presetGradients.map((preset) => (
            <button
              key={preset.name}
              type="button"
              className={`gradient-preset ${value === preset.value ? 'gradient-preset--selected' : ''}`}
              style={{ background: preset.value }}
              onClick={() => onChange(preset.value)}
              title={text(preset.name)}
            />
          ))}
        </div>
      ) : (
        <div className="gradient-picker-custom">
          {/* Direction picker */}
          <div className="gradient-direction">
            <span className="gradient-direction-label">{text("Direction")}</span>
            <div className="gradient-direction-options">
              {DIRECTIONS.map((dir) => (
                <button
                  key={dir.value}
                  type="button"
                  className={`gradient-direction-btn ${direction === dir.value ? 'gradient-direction-btn--active' : ''}`}
                  onClick={() => handleDirectionChange(dir.value)}
                  title={text(dir.name)}
                >
                  {dir.label}
                </button>
              ))}
            </div>
          </div>

          {/* Color stops */}
          <div className="gradient-stops">
            <span className="gradient-stops-label">{text("Colors")}</span>
            {stops.map((stop, index) => (
              <div key={index} className="gradient-stop">
                <div className="gradient-stop-color">
                  <input
                    type="color"
                    value={stop.color}
                    onChange={(e) =>
                      handleStopColorChange(index, e.target.value)
                    }
                    className="gradient-stop-color-input"
                  />
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={stop.position}
                  onChange={(e) =>
                    handleStopPositionChange(index, parseInt(e.target.value))
                  }
                  className="gradient-stop-position"
                />
                <span className="gradient-stop-position-value">
                  {stop.position}%
                </span>
                {stops.length > 2 && (
                  <button
                    type="button"
                    className="gradient-stop-remove"
                    onClick={() => removeStop(index)}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            {stops.length < 5 && (
              <button
                type="button"
                className="gradient-add-stop"
                onClick={addStop}
              >
                {text("+ Add color")}</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
