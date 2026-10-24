import type { AgreementDoc } from '../ui/AppUI';
import { OWNER } from './owner';
import { LEGAL_TEXTS } from './texts';

function fill(text: string): string {
  return text
    .replace(/\{DEV\}/g, OWNER.dev)
    .replace(/\{RIGHTS\}/g, OWNER.rights)
    .replace(/\{EMAIL\}/g, OWNER.email)
    .replace(/\{DATE\}/g, OWNER.date);
}

/** Два документа для окна принятия: краткий текст + полный по кнопке. */
export function agreementDocs(lang: 'ru' | 'en'): AgreementDoc[] {
  const set = LEGAL_TEXTS[lang];
  const make = (doc: typeof set.terms, short: string[]): AgreementDoc => ({
    title: short[0] ?? doc.title,
    short: short[1] ?? '',
    fullTitle: doc.title,
    full: doc.blocks.map(([k, t]) => [k, fill(t)] as ['h' | 'p', string]),
  });
  return [make(set.terms, set.shortTerms), make(set.privacy, set.shortPrivacy)];
}

/** Остались ли непроставленные реквизиты (для проверки перед упаковкой). */
export function ownerPlaceholdersLeft(): boolean {
  return Object.values(OWNER).some((v) => v.includes('ПОДСТАВИТЬ'));
}
