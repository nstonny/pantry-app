import { parse, TYPE, type MessageFormatElement } from '@formatjs/icu-messageformat-parser';

export type Catalogue = { [key: string]: string | Catalogue };

export interface CheckResult {
  errors: string[];
}

/** Flattens nested catalogue objects into dotted keys. */
export function flatten(catalogue: Catalogue, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(catalogue)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

/** Collects ICU argument names with their type, e.g. `count:plural`, `name:argument`. */
export function placeholders(message: string): Set<string> {
  const found = new Set<string>();
  const walk = (elements: MessageFormatElement[]) => {
    for (const el of elements) {
      switch (el.type) {
        case TYPE.argument:
          found.add(`${el.value}:argument`);
          break;
        case TYPE.number:
          found.add(`${el.value}:number`);
          break;
        case TYPE.date:
          found.add(`${el.value}:date`);
          break;
        case TYPE.time:
          found.add(`${el.value}:time`);
          break;
        case TYPE.plural:
          found.add(`${el.value}:plural`);
          for (const option of Object.values(el.options)) walk(option.value);
          break;
        case TYPE.select:
          found.add(`${el.value}:select`);
          for (const option of Object.values(el.options)) walk(option.value);
          break;
        case TYPE.tag:
          found.add(`${el.value}:tag`);
          walk(el.children);
          break;
        default:
          break;
      }
    }
  };
  walk(parse(message, { ignoreTag: false }));
  return found;
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
  return a.size === b.size && [...a].every((x) => b.has(x));
}

export function checkCatalogues(de: Catalogue, en: Catalogue, sameInBoth: string[]): CheckResult {
  const errors: string[] = [];
  const deFlat = flatten(de);
  const enFlat = flatten(en);
  const allowedSame = new Set(sameInBoth);

  for (const key of deFlat.keys()) if (!enFlat.has(key)) errors.push(`missing in en: ${key}`);
  for (const key of enFlat.keys()) if (!deFlat.has(key)) errors.push(`missing in de: ${key}`);

  for (const [key, deValue] of deFlat) {
    const enValue = enFlat.get(key);
    if (enValue === undefined) continue;
    let dePh: Set<string>;
    let enPh: Set<string>;
    try {
      dePh = placeholders(deValue);
    } catch (e) {
      errors.push(`invalid ICU in de: ${key} (${(e as Error).message})`);
      continue;
    }
    try {
      enPh = placeholders(enValue);
    } catch (e) {
      errors.push(`invalid ICU in en: ${key} (${(e as Error).message})`);
      continue;
    }
    if (!sameSet(dePh, enPh)) {
      errors.push(
        `placeholders differ: ${key} (de: ${[...dePh].sort().join(', ') || '-'}; en: ${[...enPh].sort().join(', ') || '-'})`,
      );
    }
    if (deValue === enValue && !allowedSame.has(key)) {
      errors.push(`untranslated (German equals English, not in same-in-both.json): ${key}`);
    }
  }

  for (const key of allowedSame) {
    if (!deFlat.has(key)) errors.push(`same-in-both.json lists unknown key: ${key}`);
  }

  return { errors };
}
