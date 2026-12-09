import { useI18n } from "../../i18n";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import * as PiIcons from 'react-icons/pi';
import type { IconType } from 'react-icons';
import './IconPicker.css';

type IconPickerMode = 'name' | 'rich';
type IconPickerTab = 'emoji' | 'icons' | 'upload';

type IconOption = {
  value: string;
  label: string;
  component?: IconType;
};

type EmojiOption = {
  value: string;
  label: string;
  keywords: string;
};

type EmojiCodepointRange = readonly [number, number];

export const PHOSPHOR_ICON_OPTIONS: IconOption[] = [
  { value: '', label: 'No icon' },
  ...Object.entries(PiIcons)
    .filter(([name, icon]) => {
      if (!name.startsWith('Pi') || typeof icon !== 'function') return false;
      return !/(Thin|Light|Regular|Bold|Fill|Duotone)$/.test(name);
    })
    .map(([name, component]) => {
      const bareName = name.replace(/^Pi/, '');
      return {
        value: pascalToKebab(bareName),
        label: pascalToLabel(bareName),
        component: component as IconType,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label)),
];

const LEGACY_ICON_SVG: Record<string, string> = {
  'arrow-right': '<path d="M40 128h176M144 56l72 72-72 72" />',
  'arrow-left': '<path d="M216 128H40M112 56l-72 72 72 72" />',
  'caret-right': '<path d="m96 48 80 80-80 80" />',
  house:
    '<path d="M40 116 128 40l88 76v92a8 8 0 0 1-8 8h-56v-64h-48v64H48a8 8 0 0 1-8-8Z" />',
  'magnifying-glass':
    '<circle cx="112" cy="112" r="72" /><path d="m163 163 53 53" />',
  user: '<circle cx="128" cy="88" r="48" /><path d="M40 216c14-43 49-72 88-72s74 29 88 72" />',
  'gear-six':
    '<circle cx="128" cy="128" r="32" /><path d="M128 24v32M128 200v32M38 76l28 16M190 164l28 16M38 180l28-16M190 92l28-16M72 40l16 28M168 188l16 28M184 40l-16 28M88 188l-16 28" />',
  envelope:
    '<rect x="32" y="56" width="192" height="144" rx="16" /><path d="m48 72 80 64 80-64" />',
  phone:
    '<path d="M88 48 56 64c-24 12 4 80 48 124s112 72 124 48l16-32-56-32-24 24c-32-12-60-40-72-72l24-24Z" />',
  info: '<circle cx="128" cy="128" r="96" /><path d="M128 120v56M128 80h.01" />',
  star: '<path d="m128 24 31 64 70 10-51 50 12 70-62-33-62 33 12-70-51-50 70-10Z" />',
  heart:
    '<path d="M128 216S32 160 32 92a52 52 0 0 1 96-28 52 52 0 0 1 96 28c0 68-96 124-96 124Z" />',
  'shopping-cart':
    '<circle cx="92" cy="220" r="12" /><circle cx="188" cy="220" r="12" /><path d="M32 40h28l28 132h104l24-88H72" />',
  'calendar-dots':
    '<rect x="32" y="48" width="192" height="168" rx="16" /><path d="M80 24v48M176 24v48M32 96h192" /><circle cx="92" cy="148" r="10" /><circle cx="128" cy="148" r="10" /><circle cx="164" cy="148" r="10" />',
  'download-simple': '<path d="M128 32v120M80 104l48 48 48-48M48 200h160" />',
  'play-circle':
    '<circle cx="128" cy="128" r="96" /><path d="m112 88 64 40-64 40Z" />',
  'check-circle':
    '<circle cx="128" cy="128" r="96" /><path d="m88 132 28 28 56-64" />',
  'plus-circle':
    '<circle cx="128" cy="128" r="96" /><path d="M128 80v96M80 128h96" />',
  lightning: '<path d="m144 16-96 128h72l-8 96 96-128h-72Z" />',
  globe:
    '<circle cx="128" cy="128" r="96" /><path d="M32 128h192M128 32c32 32 48 64 48 96s-16 64-48 96c-32-32-48-64-48-96s16-64 48-96Z" />',
  'book-open':
    '<path d="M128 72c-24-24-56-32-88-24v144c32-8 64 0 88 24 24-24 56-32 88-24V48c-32-8-64 0-88 24ZM128 72v144" />',
  'chat-circle':
    '<path d="M128 32a88 88 0 0 0-76 132l-12 52 52-12a88 88 0 1 0 36-172Z" />',
  'rocket-launch':
    '<path d="M56 160 24 232l72-32M96 160l-40 40M96 160 64 128c20-52 68-88 144-96-8 76-44 124-96 144ZM152 72a24 24 0 1 0 32 32" />',
};

const FEATURED_EMOJI_OPTIONS: EmojiOption[] = [
  ['⭐', 'Star', 'favorite rating featured'],
  ['✨', 'Sparkles', 'magic shine'],
  ['🚀', 'Rocket', 'launch startup fast'],
  ['⚡', 'Lightning', 'energy fast power'],
  ['🔥', 'Fire', 'hot trending'],
  ['💎', 'Diamond', 'premium jewel'],
  ['🎯', 'Target', 'goal focus'],
  ['🏆', 'Trophy', 'award winner'],
  ['✅', 'Check', 'success done'],
  ['👍', 'Thumbs up', 'like approve'],
  ['❤️', 'Heart', 'love favorite'],
  ['💡', 'Light bulb', 'idea insight'],
  ['🔒', 'Lock', 'secure private'],
  ['🔑', 'Key', 'access password'],
  ['🛡️', 'Shield', 'security protect'],
  ['📈', 'Chart up', 'growth analytics'],
  ['📊', 'Bar chart', 'data report'],
  ['💬', 'Chat', 'message support'],
  ['📞', 'Phone', 'call contact'],
  ['✉️', 'Envelope', 'email mail'],
  ['📍', 'Pin', 'location map'],
  ['🛒', 'Cart', 'shopping ecommerce'],
  ['🎁', 'Gift', 'present bonus'],
  ['🧩', 'Puzzle', 'integration pieces'],
  ['🛠️', 'Tools', 'settings build'],
  ['⚙️', 'Gear', 'settings config'],
  ['🧠', 'Brain', 'smart ai'],
  ['🌍', 'Globe', 'world international'],
  ['☁️', 'Cloud', 'hosting storage'],
  ['📦', 'Package', 'box product'],
  ['📝', 'Memo', 'note edit'],
  ['📚', 'Books', 'docs learn'],
  ['🎨', 'Palette', 'design color'],
  ['🖼️', 'Image', 'picture media'],
  ['▶️', 'Play', 'video start'],
  ['⏱️', 'Timer', 'speed time'],
  ['🔔', 'Bell', 'alert notification'],
  ['👤', 'User', 'person account'],
  ['👥', 'Users', 'team people'],
  ['🏠', 'House', 'home'],
  ['🔎', 'Search', 'find'],
  ['➕', 'Plus', 'add'],
  ['➡️', 'Arrow right', 'next forward'],
  ['⬅️', 'Arrow left', 'previous back'],
  ['⬆️', 'Arrow up', 'upload increase'],
  ['⬇️', 'Arrow down', 'download decrease'],
].map(([value, label, keywords]) => ({ value, label, keywords }));

const EMOJI_CODEPOINT_RANGES: EmojiCodepointRange[] = [
  [0x00a9, 0x00ae],
  [0x203c, 0x3299],
  [0x1f000, 0x1f02f],
  [0x1f0a0, 0x1f0ff],
  [0x1f100, 0x1f1ff],
  [0x1f200, 0x1f2ff],
  [0x1f300, 0x1f5ff],
  [0x1f600, 0x1f64f],
  [0x1f680, 0x1f6ff],
  [0x1f700, 0x1f77f],
  [0x1f780, 0x1f7ff],
  [0x1f800, 0x1f8ff],
  [0x1f900, 0x1f9ff],
  [0x1fa70, 0x1faff],
];

const EMOJI_KEYCAP_OPTIONS = [
  '#',
  '*',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
].map((value) => `${value}\uFE0F\u20E3`);

const EMOJI_OPTIONS: EmojiOption[] = createEmojiOptions();

export function IconPreview({ name }: { name: string }) {
  if (!name) return <span className="icon-picker-empty">-</span>;
  if (isSvgValue(name)) {
    return (
      <span
        className="icon-picker-inline-svg"
        dangerouslySetInnerHTML={{ __html: name }}
      />
    );
  }
  if (isEmojiValue(name)) {
    return <span className="icon-picker-emoji-preview">{name}</span>;
  }

  const option = PHOSPHOR_ICON_OPTIONS.find((item) => item.value === name);
  if (option?.component) {
    const Icon = option.component;
    return <Icon aria-hidden="true" />;
  }

  const path = LEGACY_ICON_SVG[name];
  if (!path) return <span className="icon-picker-empty">-</span>;

  return (
    <svg viewBox="0 0 256 256" aria-hidden="true">
      <g
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="18"
        dangerouslySetInnerHTML={{ __html: path }}
      />
    </svg>
  );
}

interface IconPickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  description?: string;
  mode?: IconPickerMode;
  onChangeType?: (type: 'emoji' | 'svg' | 'image' | 'class') => void;
  onChangeWithType?: (
    value: string,
    type: 'emoji' | 'svg' | 'image' | 'class'
  ) => void;
  allowUpload?: boolean;
}

export default function IconPicker({
  label,
  value,
  onChange,
  description,
  mode = 'name',
  onChangeType,
  onChangeWithType,
  allowUpload = true,
}: IconPickerProps) {
  const { text } = useI18n();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [activeTab, setActiveTab] = useState<IconPickerTab>(
    isEmojiValue(value) ? 'emoji' : 'icons'
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [popoverPosition, setPopoverPosition] = useState({
    top: 0,
    left: 0,
    width: 0,
    maxHeight: 0,
  });

  const selectedLabel = useMemo(() => getSelectedLabel(value), [value]);
  const normalizedFilter = filter.trim().toLowerCase();
  const filteredIcons = PHOSPHOR_ICON_OPTIONS.filter(
    (option) =>
      option.value !== '' &&
      (!normalizedFilter ||
        option.label.toLowerCase().includes(normalizedFilter) ||
        text(option.label).toLocaleLowerCase().includes(normalizedFilter) ||
        option.value.includes(normalizedFilter))
  );
  const filteredEmojis = EMOJI_OPTIONS.filter(
    (option) =>
      !normalizedFilter ||
      option.label.toLowerCase().includes(normalizedFilter) ||
        text(option.label).toLocaleLowerCase().includes(normalizedFilter) ||
      option.keywords.includes(normalizedFilter) ||
      option.value.includes(normalizedFilter)
  );

  const updatePopoverPosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportPadding = 12;
    const preferredWidth = Math.max(300, Math.min(460, rect.width));
    const measuredHeight = popoverRef.current?.scrollHeight || 380;
    const preferredHeight = Math.min(
      measuredHeight,
      460,
      window.innerHeight - viewportPadding * 2
    );
    const spaceBelow = window.innerHeight - rect.bottom - viewportPadding;
    const spaceAbove = rect.top - viewportPadding;
    const openAbove =
      spaceBelow < Math.min(260, preferredHeight) && spaceAbove > spaceBelow;
    const availableHeight = Math.max(
      180,
      openAbove ? spaceAbove - 8 : spaceBelow - 8
    );
    const renderedHeight = Math.min(preferredHeight, availableHeight);

    setPopoverPosition({
      top: openAbove
        ? Math.max(viewportPadding, rect.top - renderedHeight - 8)
        : rect.bottom + 8,
      left: Math.max(
        viewportPadding,
        Math.min(
          rect.left,
          window.innerWidth - preferredWidth - viewportPadding
        )
      ),
      width: preferredWidth,
      maxHeight: renderedHeight,
    });
  };

  useLayoutEffect(() => {
    if (open) updatePopoverPosition();
  }, [open, filter, activeTab]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
    };
  }, [open]);

  const selectIcon = (option: IconOption) => {
    if (mode === 'rich' && option.component) {
      const svg = iconComponentToSvg(option);
      if (onChangeWithType) {
        onChangeWithType(svg, 'svg');
      } else {
        onChange(svg);
        onChangeType?.('svg');
      }
    } else {
      onChange(option.value);
    }
    setOpen(false);
  };

  const selectEmoji = (option: EmojiOption) => {
    if (onChangeWithType) {
      onChangeWithType(option.value, 'emoji');
    } else {
      onChange(option.value);
      onChangeType?.('emoji');
    }
    setOpen(false);
  };

  const popover = open ? (
    <div
      ref={popoverRef}
      className="icon-picker-popover"
      style={{
        position: 'fixed',
        top: `${popoverPosition.top}px`,
        left: `${popoverPosition.left}px`,
        width: `${popoverPosition.width}px`,
      }}
    >
      <div className="icon-picker-tabs" role="tablist" aria-label={text("Icon type")}>
        <button
          type="button"
          className={activeTab === 'emoji' ? 'icon-picker-tab--active' : ''}
          onClick={() => setActiveTab('emoji')}
        >
          {text("Emoji")}</button>
        <button
          type="button"
          className={activeTab === 'icons' ? 'icon-picker-tab--active' : ''}
          onClick={() => setActiveTab('icons')}
        >
          {text("Icons")}</button>
        {allowUpload && (
          <button
            type="button"
            className={activeTab === 'upload' ? 'icon-picker-tab--active' : ''}
            onClick={() => setActiveTab('upload')}
          >
            {text("Upload")}</button>
        )}
        <button
          type="button"
          className="icon-picker-remove"
          onClick={() => {
            onChange('');
            setOpen(false);
          }}
        >
          {text("Remove")}</button>
      </div>
      <input
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        className="icon-picker-search"
        placeholder={text("Filter...")}
        autoFocus
      />
      {activeTab === 'icons' && (
        <>
          <div className="icon-picker-group-label">{text("Icons")}</div>
          <div className="icon-picker-grid">
            {filteredIcons.map((option) => (
              <button
                key={option.value}
                type="button"
                className={
                  isSelectedIcon(value, option)
                    ? 'icon-picker-option icon-picker-option--selected'
                    : 'icon-picker-option'
                }
                onClick={() => selectIcon(option)}
                title={text(option.label)}
                aria-label={text(option.label)}
              >
                <IconPreview name={option.value} />
              </button>
            ))}
          </div>
        </>
      )}
      {activeTab === 'emoji' && (
        <>
          <div className="icon-picker-group-label">{text("Emoji")}</div>
          <div className="icon-picker-grid icon-picker-grid--emoji">
            {filteredEmojis.map((option) => (
              <button
                key={option.value}
                type="button"
                className={
                  value === option.value
                    ? 'icon-picker-option icon-picker-option--selected'
                    : 'icon-picker-option'
                }
                onClick={() => selectEmoji(option)}
                title={text(option.label)}
                aria-label={text(option.label)}
              >
                <span className="icon-picker-emoji-option">{option.value}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {allowUpload && activeTab === 'upload' && (
        <div className="icon-picker-upload-note">
          {text("Paste an image URL into the Icon field and choose Image as the icon type.")}</div>
      )}
    </div>
  ) : null;

  return (
    <div className="icon-picker">
      <label>{label}</label>
      <button
        ref={triggerRef}
        type="button"
        className="icon-picker-trigger"
        onClick={() => setOpen((visible) => !visible)}
        aria-expanded={open}
        aria-label={
          selectedLabel ? text("Selected icon: {name}", { name: text(selectedLabel) }) : text("Choose icon")
        }
      >
        <span className="icon-picker-trigger-preview">
          <IconPreview name={value} />
        </span>
        {!value && <span>{text("Choose icon")}</span>}
      </button>
      {popover ? createPortal(popover, document.body) : null}
      {description && <p className="form-field-description">{description}</p>}
    </div>
  );
}

function pascalToKebab(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

function createEmojiOptions(): EmojiOption[] {
  const options: EmojiOption[] = [...FEATURED_EMOJI_OPTIONS];
  const seen = new Set(options.map((option) => option.value));

  const addEmoji = (value: string, keywords = 'emoji symbol') => {
    if (seen.has(value) || !isEmojiValue(value)) return;
    seen.add(value);
    options.push({
      value,
      label: getEmojiLabel(value),
      keywords,
    });
  };

  EMOJI_KEYCAP_OPTIONS.forEach((emoji) =>
    addEmoji(emoji, 'emoji keycap number')
  );

  for (const [start, end] of EMOJI_CODEPOINT_RANGES) {
    for (let codepoint = start; codepoint <= end; codepoint += 1) {
      const emoji = String.fromCodePoint(codepoint);
      addEmoji(emoji);
    }
  }

  for (let first = 0x1f1e6; first <= 0x1f1ff; first += 1) {
    for (let second = 0x1f1e6; second <= 0x1f1ff; second += 1) {
      addEmoji(
        `${String.fromCodePoint(first)}${String.fromCodePoint(second)}`,
        'emoji flag country region'
      );
    }
  }

  return options;
}

function getEmojiLabel(value: string): string {
  const codepoints = Array.from(value)
    .map((char) => `U+${char.codePointAt(0)?.toString(16).toUpperCase()}`)
    .join(' ');
  return `Emoji ${codepoints}`;
}

function pascalToLabel(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
}

function isSvgValue(value: string): boolean {
  return value.trim().startsWith('<svg');
}

function isEmojiValue(value: string): boolean {
  return /\p{Extended_Pictographic}|\uFE0F/u.test(value);
}

function iconComponentToSvg(option: IconOption): string {
  if (!option.component) return option.value;
  const Icon = option.component;
  const svg = renderToStaticMarkup(<Icon aria-hidden="true" />);
  return svg.replace('<svg ', `<svg data-phosphor-icon="${option.value}" `);
}

function getSelectedLabel(value: string): string {
  if (!value) return '';
  const phosphorName = value.match(/data-phosphor-icon="([^"]+)"/)?.[1];
  const option = PHOSPHOR_ICON_OPTIONS.find(
    (item) => item.value === (phosphorName || value)
  );
  if (option) return option.label;
  const emoji = EMOJI_OPTIONS.find((item) => item.value === value);
  if (emoji) return emoji.label;
  if (isSvgValue(value)) return 'Custom SVG';
  return value;
}

function isSelectedIcon(value: string, option: IconOption): boolean {
  return (
    value === option.value ||
    value.includes(`data-phosphor-icon="${option.value}"`)
  );
}
