import { ColorPicker } from './index';
import { NativeSelect } from './primitives';
import { Tabs, TabsList, TabsTrigger, TabsContent } from './tabs';
import { useColorAppearance } from '../../contexts/ColorAppearanceContext';
import { useI18n } from '../../i18n';

interface Props {
  data: Record<string, any>;
  field: string;
  onChange: (updates: Record<string, any>) => void;
  label?: string;
  defaultColor?: string;
  showAlpha?: boolean;
}

export default function AppearanceColorPicker({ data, field, onChange, label, defaultColor, showAlpha }: Props) {
  const { enabled, mode, setMode } = useColorAppearance();
  const { text } = useI18n();
  const darkColors = data._dark_colors && typeof data._dark_colors === 'object' && !Array.isArray(data._dark_colors)
    ? data._dark_colors : {};
  const darkValue = darkColors[field];
  const setDark = (value: string) => onChange({ _dark_colors: { ...darkColors, [field]: value } });
  const lightPicker = <ColorPicker label={label} value={data[field] ?? ''} defaultColor={defaultColor} showAlpha={showAlpha}
    onChange={(value) => onChange({ [field]: value, ...(enabled && darkValue === undefined
      ? { _dark_colors: { ...darkColors, [field]: 'theme' } } : {}) })} />;
  if (!enabled) return lightPicker;
  const selection = darkValue === undefined ? 'legacy' : darkValue === 'theme' ? 'theme' : darkValue === 'light' ? 'light' : 'custom';
  return <Tabs selectedKey={mode} onSelectionChange={(key) => setMode(key as 'light' | 'dark')}>
    <TabsList aria-label={`${label || text('Colors')} — ${text('Appearance')}`}>
      <TabsTrigger id="light">{text('Light')}</TabsTrigger>
      <TabsTrigger id="dark">{text('Dark')}</TabsTrigger>
    </TabsList>
    <TabsContent id="light">{lightPicker}</TabsContent>
    <TabsContent id="dark">
      <label className="ui-field-label">
        {label}
        <NativeSelect aria-label={`${label || text('Colors')} — ${text('Dark color')}`} value={selection}
          onChange={(event) => {
            if (event.target.value !== 'legacy') setDark(event.target.value === 'custom' ? '#1E293B' : event.target.value);
          }}>
          {darkValue === undefined && <option value="legacy" disabled>{text('Existing appearance behavior')}</option>}
          <option value="theme">{text('Use dark theme colors')}</option>
          <option value="custom">{text('Custom dark color')}</option>
          <option value="light">{text('Keep light color')}</option>
        </NativeSelect>
      </label>
      {selection === 'custom' && <ColorPicker label={text('Custom dark color')} showAlpha={showAlpha} value={darkValue} onChange={(value) => setDark(value || 'theme')} />}
    </TabsContent>
  </Tabs>;
}
