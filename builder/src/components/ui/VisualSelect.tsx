import { useI18n } from '../../i18n';
import './VisualSelect.css';

interface VisualSelectOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
  preview?: React.ReactNode;
}

interface VisualSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: VisualSelectOption[];
  label?: string;
  columns?: number;
  visualType?: string;
}

// Preset icon components
export const AlignLeftIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
    <rect x="2" y="4" width="12" height="2" rx="1" fill="currentColor" />
    <rect x="2" y="9" width="16" height="2" rx="1" fill="currentColor" />
    <rect x="2" y="14" width="10" height="2" rx="1" fill="currentColor" />
  </svg>
);

export const AlignCenterIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
    <rect x="4" y="4" width="12" height="2" rx="1" fill="currentColor" />
    <rect x="2" y="9" width="16" height="2" rx="1" fill="currentColor" />
    <rect x="5" y="14" width="10" height="2" rx="1" fill="currentColor" />
  </svg>
);

export const AlignRightIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
    <rect x="6" y="4" width="12" height="2" rx="1" fill="currentColor" />
    <rect x="2" y="9" width="16" height="2" rx="1" fill="currentColor" />
    <rect x="8" y="14" width="10" height="2" rx="1" fill="currentColor" />
  </svg>
);

export const AlignTopIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
    <rect x="2" y="2" width="16" height="2" rx="1" fill="currentColor" />
    <rect
      x="5"
      y="6"
      width="10"
      height="6"
      rx="1"
      fill="currentColor"
      opacity="0.5"
    />
  </svg>
);

export const AlignMiddleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
    <rect
      x="5"
      y="7"
      width="10"
      height="6"
      rx="1"
      fill="currentColor"
      opacity="0.5"
    />
    <rect x="2" y="9" width="16" height="2" rx="1" fill="currentColor" />
  </svg>
);

export const AlignBottomIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
    <rect
      x="5"
      y="8"
      width="10"
      height="6"
      rx="1"
      fill="currentColor"
      opacity="0.5"
    />
    <rect x="2" y="16" width="16" height="2" rx="1" fill="currentColor" />
  </svg>
);

function ButtonPreview({ variant }: { variant: string }) {
  const { text } = useI18n();
  return <div className={`btn-preview btn-preview-${variant}`}>{text('Button')}</div>;
}

// Preset option sets
export const HORIZONTAL_ALIGN_OPTIONS: VisualSelectOption[] = [
  { value: 'left', label: 'Left', icon: <AlignLeftIcon /> },
  { value: 'center', label: 'Center', icon: <AlignCenterIcon /> },
  { value: 'right', label: 'Right', icon: <AlignRightIcon /> },
];

export const VERTICAL_ALIGN_OPTIONS: VisualSelectOption[] = [
  { value: 'top', label: 'Top', icon: <AlignTopIcon /> },
  { value: 'center', label: 'Middle', icon: <AlignMiddleIcon /> },
  { value: 'bottom', label: 'Bottom', icon: <AlignBottomIcon /> },
];

export const BUTTON_STYLE_OPTIONS: VisualSelectOption[] = [
  {
    value: 'solid',
    label: 'Filled',
    preview: <ButtonPreview variant="solid" />,
  },
  {
    value: 'outline',
    label: 'Outline',
    preview: <ButtonPreview variant="outline" />,
  },
  {
    value: 'ghost',
    label: 'Ghost',
    preview: <ButtonPreview variant="ghost" />,
  },
];

export const HEIGHT_OPTIONS: VisualSelectOption[] = [
  {
    value: 'auto',
    label: 'Auto',
    icon: <span style={{ fontSize: '0.75rem' }}>A</span>,
  },
  {
    value: 'half',
    label: 'Half Screen',
    icon: <span style={{ fontSize: '0.75rem' }}>½</span>,
  },
  {
    value: 'screen',
    label: 'Full Screen',
    icon: <span style={{ fontSize: '0.75rem' }}>1</span>,
  },
];

export const WIDTH_OPTIONS: VisualSelectOption[] = [
  { value: 'narrow', label: 'Narrow' },
  { value: 'medium', label: 'Medium' },
  { value: 'wide', label: 'Wide' },
  { value: 'full', label: 'Full' },
];

export const SIZE_OPTIONS: VisualSelectOption[] = [
  { value: 'sm', label: 'S' },
  { value: 'md', label: 'M' },
  { value: 'lg', label: 'L' },
  { value: 'xl', label: 'XL' },
  { value: '2xl', label: '2XL' },
  { value: '3xl', label: '3XL' },
  { value: '4xl', label: '4XL' },
];

export const BORDER_WIDTH_OPTIONS: VisualSelectOption[] = [
  { value: 'thin', label: 'Thin' },
  { value: 'normal', label: 'Normal' },
  { value: 'thick', label: 'Thick' },
];

export default function VisualSelect({
  value,
  onChange,
  options,
  label,
  columns = 0,
  visualType,
}: VisualSelectProps) {
  const { text } = useI18n();
  const minimumTileWidth =
    visualType === 'badge-position' ? '3.75rem' : '4.5rem';
  const preferredTileWidth = columns
    ? `calc((100% - ${(columns - 1) * 0.5}rem) / ${columns})`
    : minimumTileWidth;
  const gridColumns = `repeat(auto-fit, minmax(min(max(${minimumTileWidth}, ${preferredTileWidth}), 100%), 1fr))`;

  return (
    <div className="visual-select">
      {label && <label className="visual-select-label">{text(label)}</label>}

      <div
        className="visual-select-options"
        style={{ gridTemplateColumns: gridColumns }}
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`visual-select-option ${value === option.value ? 'visual-select-option--selected' : ''}`}
            onClick={() => onChange(option.value)}
            title={text(option.label)}
            aria-label={text(option.label)}
            aria-pressed={value === option.value}
          >
            {visualType === 'columns' ? (
              <span
                className="visual-select-columns-preview"
                aria-hidden="true"
              >
                {Array.from({
                  length: Math.max(1, Number(option.value) || 1),
                }).map((_, index) => (
                  <span
                    key={index}
                    className="visual-select-columns-preview-bar"
                  />
                ))}
              </span>
            ) : visualType === 'slider-preset' ? (
              <span
                className={`visual-select-slider-preset visual-select-slider-preset--${option.value}`}
                aria-hidden="true"
              >
                <span className="visual-select-slider-preset-track">
                  <span />
                  <span />
                  <span />
                </span>
                <span className="visual-select-slider-preset-dots" />
              </span>
            ) : visualType === 'badge-position' ? (
              <span
                className={`visual-select-badge-position visual-select-badge-position--${option.value}`}
                aria-hidden="true"
              >
                <span className="visual-select-badge-position-dot" />
              </span>
            ) : visualType === 'hover-effect' ? (
              <span
                className={`visual-select-hover-preview visual-select-hover-preview--${option.value}`}
                aria-hidden="true"
              >
                {option.value === 'none' ? (
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                    <circle
                      cx="10"
                      cy="10"
                      r="7"
                      stroke="currentColor"
                      strokeWidth="1.75"
                    />
                    <path
                      d="M5 5l10 10"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                    />
                  </svg>
                ) : (
                  text("Link")
                )}
              </span>
            ) : option.preview ? (
              option.preview
            ) : option.icon ? (
              <span className="visual-select-icon">{option.icon}</span>
            ) : (
              <span className="visual-select-text">{text(option.label)}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
