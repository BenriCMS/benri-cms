import { useI18n, type TranslationParams } from '../../i18n';
import { createElement, useEffect, useRef, useCallback, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createPortal } from 'react-dom';
import ColorPicker from '../ui/ColorPicker';
import Quill from 'quill';
import type { IconType } from 'react-icons';
import {
  PiCodeBlockBold,
  PiDropBold,
  PiEraserBold,
  PiHighlighterBold,
  PiLinkBold,
  PiListBold,
  PiListBulletsBold,
  PiListChecksBold,
  PiListNumbersBold,
  PiQuotesBold,
  PiTextAlignCenterBold,
  PiTextAlignJustifyBold,
  PiTextAlignLeftBold,
  PiTextAlignRightBold,
  PiTextBBold,
  PiTextIndentBold,
  PiTextItalicBold,
  PiTextOutdentBold,
  PiTextStrikethroughBold,
  PiTextUnderlineBold,
} from 'react-icons/pi';
import 'quill/dist/quill.snow.css';
import {
  installFontCatalogLink,
  RICH_TEXT_FONT_CHOICES,
} from '../../utils/fontCatalog';
import './RichTextEditor.css';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

// All available font sizes
const FONT_SIZES = [
  '8px',
  '9px',
  '10px',
  '11px',
  '12px',
  '14px',
  '16px',
  '18px',
  '20px',
  '22px',
  '24px',
  '26px',
  '28px',
  '32px',
  '36px',
  '42px',
  '48px',
  '56px',
  '64px',
  '72px',
  '96px',
];

const COLOR_OPTIONS = [
  false,
  '#000000',
  '#444444',
  '#666666',
  '#999999',
  '#cccccc',
  '#ffffff',
  '#e11d48',
  '#f97316',
  '#facc15',
  '#22c55e',
  '#14b8a6',
  '#0ea5e9',
  '#2563eb',
  '#7c3aed',
  '#db2777',
];

// Register fonts and sizes BEFORE any Quill instance is created
const FontClass = Quill.import('attributors/class/font') as any;
FontClass.whitelist = RICH_TEXT_FONT_CHOICES.map((f) => f.value);
Quill.register(FontClass, true);

const SizeStyle = Quill.import('attributors/style/size') as any;
SizeStyle.whitelist = FONT_SIZES;
Quill.register(SizeStyle, true);

const phosphorIcon = (Icon: IconType) =>
  renderToStaticMarkup(
    createElement(Icon as any, {
      className: 'rich-text-editor-phosphor-icon',
      size: 18,
      color: 'currentColor',
      'aria-hidden': true,
      focusable: false,
    })
  );

const phosphorToolbarIcons = Quill.import('ui/icons') as any;
const LIST_PICKER_ICONS: Record<string, string> = {
  '': phosphorIcon(PiListBold),
  ordered: phosphorIcon(PiListNumbersBold),
  bullet: phosphorIcon(PiListBulletsBold),
  check: phosphorIcon(PiListChecksBold),
};

phosphorToolbarIcons.bold = phosphorIcon(PiTextBBold);
phosphorToolbarIcons.italic = phosphorIcon(PiTextItalicBold);
phosphorToolbarIcons.underline = phosphorIcon(PiTextUnderlineBold);
phosphorToolbarIcons.strike = phosphorIcon(PiTextStrikethroughBold);
phosphorToolbarIcons.color = phosphorIcon(PiDropBold);
phosphorToolbarIcons.background = phosphorIcon(PiHighlighterBold);
phosphorToolbarIcons.blockquote = phosphorIcon(PiQuotesBold);
phosphorToolbarIcons['code-block'] = phosphorIcon(PiCodeBlockBold);
phosphorToolbarIcons.code = phosphorToolbarIcons['code-block'];
phosphorToolbarIcons.list = {
  ordered: LIST_PICKER_ICONS.ordered,
  bullet: LIST_PICKER_ICONS.bullet,
  check: LIST_PICKER_ICONS.check,
};
phosphorToolbarIcons.indent = {
  '+1': phosphorIcon(PiTextIndentBold),
  '-1': phosphorIcon(PiTextOutdentBold),
};
phosphorToolbarIcons.align = {
  '': phosphorIcon(PiTextAlignLeftBold),
  center: phosphorIcon(PiTextAlignCenterBold),
  right: phosphorIcon(PiTextAlignRightBold),
  justify: phosphorIcon(PiTextAlignJustifyBold),
};
phosphorToolbarIcons.list[false as any] = LIST_PICKER_ICONS[''];
phosphorToolbarIcons.link = phosphorIcon(PiLinkBold);
phosphorToolbarIcons.clean = phosphorIcon(PiEraserBold);

// Full toolbar configuration with all available options
const TOOLBAR_OPTIONS = [
  // Headings - all 6 levels + normal
  [{ header: [1, 2, 3, 4, 5, 6, false] }],

  // Font family and size
  [{ font: RICH_TEXT_FONT_CHOICES.map((f) => f.value) }],
  [{ size: FONT_SIZES }],

  // Text formatting
  ['bold', 'italic', 'underline', 'strike'],

  // Colors
  [{ color: COLOR_OPTIONS }, { background: COLOR_OPTIONS }],

  // Block formatting
  ['blockquote', 'code-block'],

  // Lists
  [{ list: [false, 'ordered', 'bullet', 'check'] }],

  // Indentation
  [{ indent: '+1' }, { indent: '-1' }],

  // Text alignment
  [{ align: ['', 'center', 'right', 'justify'] }],

  // Link
  ['link'],

  // Clear formatting
  ['clean'],
];

// Quill modules configuration
const MODULES = {
  toolbar: {
    container: TOOLBAR_OPTIONS,
  },
  history: {
    delay: 1000,
    maxStack: 100,
    userOnly: true,
  },
  clipboard: {
    matchVisual: false,
  },
};

// All formats that Quill should recognize
const FORMATS = [
  // Inline
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'link',
  // Block
  'header',
  'blockquote',
  'code-block',
  'list',
  'indent',
  'align',
  // Styles
  'font',
  'size',
  'color',
  'background',
];

const TOOLBAR_TOOLTIPS: Record<string, string> = {
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strike: 'Strikethrough',
  blockquote: 'Quote',
  'code-block': 'Code block',
  link: 'Add link',
  clean: 'Clear formatting',
};

function getToolbarControlLabel(format: string, value: string | null): string {
  if (format === 'header') {
    return value ? `Heading ${value}` : 'Normal text';
  }
  if (format === 'font') {
    return 'Font family';
  }
  if (format === 'size') {
    return 'Text size';
  }
  if (format === 'color') {
    return 'Text color';
  }
  if (format === 'background') {
    return 'Highlight color';
  }
  if (format === 'list') {
    if (!value) return 'List style';
    if (value === 'ordered') return 'Numbered list';
    if (value === 'bullet') return 'Bullet list';
    if (value === 'check') return 'Checklist';
    return 'List';
  }
  if (format === 'indent') {
    return value === '-1' ? 'Decrease indent' : 'Increase indent';
  }
  if (format === 'align') {
    if (!value) return 'Align left';
    return `Align ${value}`;
  }
  return TOOLBAR_TOOLTIPS[format] || format;
}

function applyToolbarTooltips(quill: any, text: (english: string, params?: TranslationParams) => string) {
  const toolbar = quill.getModule('toolbar')?.container as
    | HTMLElement
    | undefined;
  if (!toolbar) return;

  toolbar
    .querySelectorAll<HTMLElement>('button[class*="ql-"]')
    .forEach((button) => {
      const formatClass = Array.from(button.classList).find((className) =>
        className.startsWith('ql-')
      );
      if (!formatClass) return;

      const format = formatClass.replace('ql-', '');
      const value = button.getAttribute('value');
      const label = format === 'header' && value ? text('Heading {number}', { number: value }) : text(getToolbarControlLabel(format, value));
      button.setAttribute('title', label);
      button.setAttribute('aria-label', label);
    });

  toolbar.querySelectorAll<HTMLElement>('.ql-picker').forEach((picker) => {
    const pickerClass = Array.from(picker.classList).find(
      (className) => className.startsWith('ql-') && className !== 'ql-picker'
    );
    if (!pickerClass) return;

    const format = pickerClass.replace('ql-', '');
    const pickerLabel = picker.querySelector<HTMLElement>('.ql-picker-label');
    const selectedValue = pickerLabel?.getAttribute('data-value');
    const label = format === 'header' && selectedValue
      ? text('Heading {number}', { number: selectedValue })
      : text(getToolbarControlLabel(format, selectedValue || null));
    if (format === 'header') pickerLabel?.setAttribute('data-localized-label', label);
    pickerLabel?.setAttribute('title', label);
    pickerLabel?.setAttribute('aria-label', label);

    picker.querySelectorAll<HTMLElement>('.ql-picker-item').forEach((item) => {
      const value = item.getAttribute('data-value');
      const itemLabel = format === 'header' && value ? text('Heading {number}', { number: value }) : text(getToolbarControlLabel(format, value));
      item.setAttribute('title', itemLabel);
      item.setAttribute('aria-label', itemLabel);
      if (format === 'header') item.setAttribute('data-localized-label', itemLabel);
    });
  });
}

function installToolbarPickerIcons(quill: any) {
  const toolbar = quill.getModule('toolbar')?.container as
    | HTMLElement
    | undefined;
  if (!toolbar) return undefined;

  const listPicker = toolbar.querySelector<HTMLElement>('.ql-picker.ql-list');
  if (!listPicker) return undefined;
  listPicker.classList.add('ql-icon-picker');
  const pickerLabel = listPicker.querySelector<HTMLElement>(
    '.ql-picker-label'
  );

  const renderListPickerIcons = (includeItems = false) => {
    const labelValue = pickerLabel?.getAttribute('data-value') || '';
    if (pickerLabel) {
      pickerLabel.innerHTML =
        LIST_PICKER_ICONS[labelValue] || LIST_PICKER_ICONS[''];
    }

    if (!includeItems) return;

    listPicker
      .querySelectorAll<HTMLElement>('.ql-picker-item')
      .forEach((item) => {
        const value = item.getAttribute('data-value') || '';
        item.innerHTML = LIST_PICKER_ICONS[value] || LIST_PICKER_ICONS[''];
      });
  };

  renderListPickerIcons(true);

  const observer = new MutationObserver(() => renderListPickerIcons());
  if (pickerLabel) {
    observer.observe(pickerLabel, {
      attributes: true,
      attributeFilter: ['data-value'],
    });
  }

  const handleListSelection = () => {
    window.requestAnimationFrame(() => renderListPickerIcons());
  };

  listPicker.addEventListener('click', handleListSelection);

  return () => {
    observer.disconnect();
    listPicker.removeEventListener('click', handleListSelection);
  };
}

function installSingleOpenToolbarPickers(quill: any) {
  const toolbar = quill.getModule('toolbar')?.container as
    | HTMLElement
    | undefined;
  if (!toolbar) return undefined;

  const closeOtherPickers = (event: PointerEvent) => {
    const currentPicker = (event.target as HTMLElement | null)?.closest(
      '.ql-picker'
    );
    if (!currentPicker) return;

    toolbar
      .querySelectorAll<HTMLElement>('.ql-picker.ql-expanded')
      .forEach((picker) => {
        if (picker !== currentPicker) {
          picker.classList.remove('ql-expanded');
        }
      });
  };

  const closePickersOutsideToolbar = (event: PointerEvent) => {
    if (toolbar.contains(event.target as Node)) return;

    toolbar
      .querySelectorAll<HTMLElement>('.ql-picker.ql-expanded')
      .forEach((picker) => picker.classList.remove('ql-expanded'));
  };

  toolbar.addEventListener('pointerdown', closeOtherPickers, true);
  document.addEventListener('pointerdown', closePickersOutsideToolbar, true);

  return () => {
    toolbar.removeEventListener('pointerdown', closeOtherPickers, true);
    document.removeEventListener('pointerdown', closePickersOutsideToolbar, true);
  };
}

// Generate CSS for font families
const fontFamilyCSS = RICH_TEXT_FONT_CHOICES.map(
  (f) => `
.ql-font-${f.value} {
  font-family: ${f.stack};
}
.ql-snow .ql-picker.ql-font .ql-picker-label[data-value="${f.value}"]::before,
.ql-snow .ql-picker.ql-font .ql-picker-item[data-value="${f.value}"]::before {
  content: "${f.label}";
  font-family: ${f.stack};
}
`
).join('\n');

// Inject font CSS
if (typeof document !== 'undefined') {
  installFontCatalogLink();
  const styleId = 'quill-custom-fonts';
  if (!document.getElementById(styleId)) {
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = fontFamilyCSS;
    document.head.appendChild(style);
  }
}

export default function RichTextEditor({
  value,
  onChange,
  placeholder,
}: RichTextEditorProps) {
  const { text } = useI18n();
  const [quill, setQuill] = useState<Quill | null>(null);
  const quillRef = useRef<HTMLDivElement>(null);
  const initialPlaceholder = useRef(text(placeholder || 'Type your text here...'));
  const isInitialMount = useRef(true);
  const lastValue = useRef(value);
  const editorRef = useRef<HTMLDivElement>(null);
  const [highlightHost, setHighlightHost] = useState<HTMLElement | null>(null);
  const [highlightColor, setHighlightColor] = useState('');
  const highlightRange = useRef<{ index: number; length: number } | null>(null);

  useEffect(() => {
    const container = quillRef.current;
    if (!container) return;

    // Use the imported constructor so production builds do not depend on require.
    const instance = new Quill(container, {
      theme: 'snow',
      modules: MODULES,
      formats: FORMATS,
      placeholder: initialPlaceholder.current,
    });
    isInitialMount.current = true;
    setQuill(instance);

    return () => {
      instance.disable();
      const toolbar = instance.getModule('toolbar') as
        | { container?: HTMLElement }
        | undefined;
      toolbar?.container?.remove();
      container.replaceChildren();
      container.classList.remove('ql-container', 'ql-snow', 'ql-disabled');
    };
  }, []);

  // Use the shared alpha-capable picker for text highlights, retaining the
  // selected editor range while focus moves into the picker or its popup.
  useEffect(() => {
    if (!quill) return;
    const toolbar = (quill.getModule('toolbar') as { container?: HTMLElement })?.container;
    if (!toolbar) return;
    const host = document.createElement('span');
    host.className = 'rich-text-highlight-picker';
    const nativePickers = Array.from(toolbar.querySelectorAll<HTMLElement>('.ql-background'));
    const previous = nativePickers.map(element => [element, element.style.display, element.getAttribute('aria-hidden')] as const);
    nativePickers.forEach(element => { element.style.display = 'none'; element.setAttribute('aria-hidden', 'true'); });
    toolbar.appendChild(host);
    setHighlightHost(host);
    const rememberSelection = (range: { index: number; length: number } | null) => {
      if (!range) return;
      highlightRange.current = { index: range.index, length: range.length };
      const background = quill.getFormat(range).background;
      setHighlightColor(typeof background === 'string' ? background : '');
    };
    const handleEditorChange = (event: string, ...args: unknown[]) => {
      if (event === 'selection-change')
        rememberSelection(args[0] as { index: number; length: number } | null);
    };
    quill.on('editor-change', handleEditorChange);
    return () => {
      quill.off('editor-change', handleEditorChange);
      host.remove();
      previous.forEach(([element, display, hidden]) => {
        element.style.display = display;
        if (hidden === null) element.removeAttribute('aria-hidden');
        else element.setAttribute('aria-hidden', hidden);
      });
    };
  }, [quill]);

  const applyHighlight = (color: string) => {
    if (!quill || !highlightRange.current) return;
    const range = highlightRange.current;
    if (range.length > 0) {
      quill.formatText(range.index, range.length, 'background', color || false, 'user');
    } else {
      const focused = document.activeElement as HTMLElement | null;
      quill.setSelection(range.index, 0, 'silent');
      quill.format('background', color || false, 'user');
      focused?.focus({ preventScroll: true });
    }
    setHighlightColor(color);
  };

  // Set initial value
  useEffect(() => {
    if (quill && isInitialMount.current) {
      quill.clipboard.dangerouslyPasteHTML(value);
      isInitialMount.current = false;
      lastValue.current = value;
    }
  }, [quill, value]);

  // Update editor when value changes externally
  useEffect(() => {
    if (quill && !isInitialMount.current && value !== lastValue.current) {
      const selection = quill.getSelection();
      quill.clipboard.dangerouslyPasteHTML(value);
      if (selection) {
        quill.setSelection(selection);
      }
      lastValue.current = value;
    }
  }, [quill, value]);

  // Handle changes
  const handleChange = useCallback(() => {
    if (quill) {
      const html = quill.root.innerHTML;
      // Don't trigger onChange if content is just the empty paragraph
      const cleanHtml = html === '<p><br></p>' ? '' : html;
      if (cleanHtml !== lastValue.current) {
        lastValue.current = cleanHtml;
        onChange(cleanHtml);
      }
    }
  }, [quill, onChange]);

  useEffect(() => {
    if (!quill) {
      return undefined;
    }

    applyToolbarTooltips(quill, text);
    quill.root.dataset.placeholder = text(placeholder || 'Type your text here...');
    const toolbar = (quill.getModule('toolbar') as { container?: HTMLElement } | undefined)?.container;
    const labelObserver = new MutationObserver(() => applyToolbarTooltips(quill, text));
    if (toolbar) labelObserver.observe(toolbar, { subtree: true, attributes: true, attributeFilter: ['data-value'] });
    const cleanupToolbarPickerIcons = installToolbarPickerIcons(quill);
    const cleanupToolbarPickers = installSingleOpenToolbarPickers(quill);
    quill.on('text-change', handleChange);
    return () => {
      quill.off('text-change', handleChange);
      labelObserver.disconnect();
      cleanupToolbarPickerIcons?.();
      cleanupToolbarPickers?.();
    };
  }, [quill, handleChange, text, placeholder]);

  return (
    <div className="rich-text-editor" ref={editorRef}>
      <div ref={quillRef} />
      {highlightHost && createPortal(
        <ColorPicker label={text('Highlight color')} value={highlightColor} onChange={applyHighlight} showAlpha />,
        highlightHost,
      )}
    </div>
  );
}
