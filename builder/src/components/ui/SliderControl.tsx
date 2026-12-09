import { useI18n } from '../../i18n';
import type { ReactNode } from 'react';
import { Label, Slider, SliderOutput, SliderThumb, SliderTrack } from 'react-aria-components';
import './SpacingControl.css';

interface SliderControlProps {
  label?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: ReactNode;
  onChange: (value: number) => void;
}

// Use the Content Grid spacing presentation for every plugin slider.
export default function SliderControl({
  label, value, min, max, step, displayValue, onChange,
}: SliderControlProps) {
  const { text } = useI18n();
  return (
    <Slider
      className="spacing-control"
      minValue={min}
      maxValue={max}
      step={step}
      value={value}
      aria-label={text(label || 'Value')}
      onChange={onChange}
    >
      <div className="spacing-control-header">
        {label && <Label className="spacing-control-label">{text(label)}</Label>}
        <SliderOutput className="spacing-control-output">
          {typeof displayValue === 'string' ? text(displayValue) : displayValue}
        </SliderOutput>
      </div>
      <SliderTrack className="spacing-control-slider">
        {({ state }) => (
          <>
            <div
              className="spacing-control-slider-fill"
              style={{ width: `${state.getThumbPercent(0) * 100}%` }}
            />
            <SliderThumb className="spacing-control-slider-thumb" />
          </>
        )}
      </SliderTrack>
    </Slider>
  );
}
