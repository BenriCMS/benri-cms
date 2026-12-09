import type { AdminLanguage } from '../../../contexts/AdminPreferencesContext';
import { localizeSampleSchema } from '../../../utils/sampleContent';

export function pickSchemaFields(schema: any, fieldNames: string[]) {
  const properties = schema?.properties || {};
  const pickedProperties = fieldNames.reduce<Record<string, any>>(
    (acc, fieldName) => {
      if (properties[fieldName]) {
        acc[fieldName] = properties[fieldName];
      }
      return acc;
    },
    {}
  );

  return {
    ...schema,
    properties: pickedProperties,
    required: (schema?.required || []).filter((fieldName: string) =>
      fieldNames.includes(fieldName)
    ),
  };
}

export function pickUiFields(uiConfig: any, fieldNames: string[]) {
  const fields = fieldNames.reduce<Record<string, any>>((acc, fieldName) => {
    if (uiConfig?.fields?.[fieldName]) {
      acc[fieldName] = uiConfig.fields[fieldName];
    }
    return acc;
  }, {});

  return {
    ...(uiConfig || {}),
    order: fieldNames,
    groups: {},
    fields,
  };
}

export function limitArrayItemFields(
  schema: any,
  uiConfig: any,
  limits: Record<string, string[]>
) {
  const nextSchema = JSON.parse(JSON.stringify(schema));
  const nextUiConfig = JSON.parse(JSON.stringify(uiConfig));
  for (const [fieldName, itemFields] of Object.entries(limits)) {
    const itemProperties =
      nextSchema?.properties?.[fieldName]?.items?.properties;
    if (itemProperties) {
      nextSchema.properties[fieldName].items.properties = Object.fromEntries(
        Object.entries(itemProperties).filter(([name]) =>
          itemFields.includes(name)
        )
      );
    }
    const uiFields = nextUiConfig?.fields?.[fieldName]?.fields;
    if (uiFields) {
      nextUiConfig.fields[fieldName].fields = Object.fromEntries(
        Object.entries(uiFields).filter(([name]) => itemFields.includes(name))
      );
    }
  }
  return { schema: nextSchema, uiConfig: nextUiConfig };
}

export function getDefaultsFromSchema(schema: any, language: AdminLanguage = 'en'): Record<string, any> {
  schema = localizeSampleSchema(schema, language);
  const defaults: Record<string, any> = {};

  if (!schema || !schema.properties) {
    return defaults;
  }

  for (const [key, propSchema] of Object.entries(schema.properties) as [
    string,
    any,
  ][]) {
    if (propSchema.default !== undefined) {
      defaults[key] = JSON.parse(JSON.stringify(propSchema.default));
    } else if (propSchema.type === 'boolean') {
      defaults[key] = false;
    } else if (propSchema.type === 'array') {
      defaults[key] = [];
    }
  }

  return defaults;
}
