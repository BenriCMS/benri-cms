import type { AdminLanguage } from '../contexts/AdminPreferencesContext';
import builtinSamples from '../locales/pl-samples';
import editorSamples from '../locales/pl-samples-editors';
import blogSamples from '../locales/pl-samples-blog';

const polishSamples = { ...editorSamples, ...blogSamples, ...builtinSamples };
const textFields = new Set([
  'title',
  'subtitle',
  'eyebrow',
  'description',
  'content',
  'html',
  'text',
  'label',
  'alt',
  'caption',
  'question',
  'answer',
  'name',
  'bio',
  'heading',
  'paragraphs',
  'texts',
  'items',
  'excerpt',
  'tagline',
  'placeholder',
  'citation',
  'author',
  'tags',
  'buttonText',
  'htmlContent',
  'primary_value',
  'primary_value_label',
  'primary_value_note',
  'highlight_label',
  'cta_label',
]);
const technicalFields = new Set([
  'id',
  'type',
  'plugin',
  'slug',
  'path',
  'style',
  'styles',
  'css',
  'code',
  'flex',
  'url',
  'href',
  'src',
  'format',
  'element_order',
  'card_element_order',
]);

export function translateSampleText(
  value: string,
  language: AdminLanguage
): string {
  return language === 'pl' &&
    Object.prototype.hasOwnProperty.call(polishSamples, value)
    ? polishSamples[value]
    : value;
}

function isTextField(key: string): boolean {
  return (
    textFields.has(key) ||
    /_(title|description|text|label|placeholder|alt|caption|message)$/.test(key)
  );
}

/** Only call on newly created built-in samples, never loaded or authored data. */
export function localizeSampleData<T>(data: T, language: AdminLanguage): T {
  const clone = (
    value: any,
    translate = false,
    protectedField = false
  ): any => {
    if (typeof value === 'string') {
      return translate && !protectedField
        ? translateSampleText(value, language)
        : value;
    }
    if (Array.isArray(value))
      return value.map((item) => clone(item, translate, protectedField));
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
          key,
          clone(
            item,
            isTextField(key),
            protectedField || technicalFields.has(key)
          ),
        ])
      );
    }
    return value;
  };
  return clone(data);
}

/** Translate only schema defaults; constraints, enum values and metadata stay intact. */
export function localizeSampleSchema<T>(schema: T, language: AdminLanguage): T {
  const localizeDefault = (
    value: any,
    definition: any,
    fieldName: string,
    protectedField = false
  ): any => {
    const protect =
      protectedField ||
      technicalFields.has(fieldName) ||
      Boolean(definition?.enum);
    if (typeof value === 'string') {
      return !protect && isTextField(fieldName)
        ? translateSampleText(value, language)
        : value;
    }
    if (Array.isArray(value)) {
      return value.map((item) =>
        localizeDefault(item, definition?.items, fieldName, protect)
      );
    }
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
          key,
          localizeDefault(item, definition?.properties?.[key], key, protect),
        ])
      );
    }
    return value;
  };
  const visit = (value: any, fieldName = ''): any => {
    if (Array.isArray(value))
      return value.map((item) => visit(item, fieldName));
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        if (key === 'properties' && item && typeof item === 'object') {
          return [
            key,
            Object.fromEntries(
              Object.entries(item).map(([name, property]) => [
                name,
                visit(property, name),
              ])
            ),
          ];
        }
        if (key === 'default')
          return [key, localizeDefault(item, value, fieldName)];
        return [key, visit(item, fieldName)];
      })
    );
  };
  return visit(schema);
}
