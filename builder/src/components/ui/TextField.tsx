import {
  Input,
  Label,
  Text,
  TextArea,
  TextField as AriaTextField,
  TextFieldProps as AriaTextFieldProps,
} from 'react-aria-components';

interface TextFieldProps
  extends Omit<AriaTextFieldProps, 'children' | 'className'> {
  label?: string;
  description?: string;
  errorMessage?: string;
  placeholder?: string;
  type?: string;
  multiline?: boolean;
  className?: string;
}

export default function TextField({
  label,
  description,
  errorMessage,
  placeholder,
  type = 'text',
  multiline = false,
  className = '',
  ...props
}: TextFieldProps) {
  return (
    <AriaTextField {...props} className={`ui-field ${className}`.trim()}>
      {label && <Label className="ui-field-label">{label}</Label>}
      {multiline ? (
        <TextArea data-slot="textarea" className="ui-field-textarea" placeholder={placeholder} />
      ) : (
        <Input
          data-slot="input" className="ui-field-input"
          placeholder={placeholder}
          type={type}
        />
      )}
      {description && (
        <Text slot="description" className="ui-field-description">
          {description}
        </Text>
      )}
      {errorMessage && (
        <Text slot="errorMessage" className="ui-field-error">
          {errorMessage}
        </Text>
      )}
    </AriaTextField>
  );
}
