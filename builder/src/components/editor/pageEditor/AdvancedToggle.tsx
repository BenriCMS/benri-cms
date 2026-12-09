import { useI18n } from '../../../i18n';
import { SwitchButton, SwitchField } from 'react-aria-components';

interface AdvancedToggleProps {
  isSelected: boolean;
  onChange: (isSelected: boolean) => void;
  controls: string;
}

export default function AdvancedToggle({
  isSelected,
  onChange,
  controls,
}: AdvancedToggleProps) {
  const { text } = useI18n();
  return (
    <div className="editor-advanced-toggle-row">
      <SwitchField
        isSelected={isSelected}
        onChange={onChange}
        aria-controls={controls}
      >
        <SwitchButton className="editor-advanced-toggle">
          <span className="editor-advanced-toggle-label">
             {text("Advanced controls")} </span>
          <span className="editor-advanced-switch" aria-hidden="true">
            <span className="editor-advanced-switch-thumb" />
          </span>
        </SwitchButton>
      </SwitchField>
    </div>
  );
}
