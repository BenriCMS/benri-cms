import { useI18n } from '../../../i18n';
import { SwitchButton, SwitchField } from 'react-aria-components';

export default function PageVisibilityToggle({
  element,
  hidden,
  onChange,
}: {
  element: 'navigation' | 'footer';
  hidden: boolean;
  onChange: (hidden: boolean) => void;
}) {
  const { text } = useI18n();
  return (
    <div className="dynamic-form">
      <div className="form-field">
        <SwitchField isSelected={hidden} onChange={onChange}>
          <SwitchButton className="form-switch">
            <span className="form-switch-track" aria-hidden="true">
              <span className="form-switch-thumb" />
            </span>
            <span className="form-switch-label">
               {text("Hide {element} on this page", { element: text(element) })}
            </span>
          </SwitchButton>
        </SwitchField>
        <p className="form-field-description">
           {text("Other pages keep their own visibility settings. Save the page to apply.")} </p>
      </div>
    </div>
  );
}
