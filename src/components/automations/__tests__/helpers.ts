import { automations } from '@/lib/locales/automations';
import type { Translate } from '../schedule';

/** The page's own strings, substituted the way `useI18n().t` does. */
export function translator(lang: 'en' | 'es'): Translate {
  return (key, vars) => {
    let text = automations[lang][key] ?? key;
    for (const [name, value] of Object.entries(vars ?? {})) text = text.replace(`{${name}}`, String(value));
    return text;
  };
}
