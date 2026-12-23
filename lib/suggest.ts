/** What the capture bar offers while a `#product`, `!priority` or `~effort` is being typed. */

import { EFFORTS } from '@/lib/types';

export interface SuggestProduct {
  key: string;
  name: string;
}

export interface Suggestion {
  /** The text that replaces the word being typed. */
  insert: string;
  label: string;
}

export interface Suggestions {
  start: number;
  end: number;
  options: Suggestion[];
}

const PRIORITY_WORDS = [
  { word: 'urgent', label: 'Urgent', short: 'u' },
  { word: 'high', label: 'High', short: 'h' },
  { word: 'med', label: 'Medium', short: 'm', long: 'medium' },
  { word: 'low', label: 'Low', short: 'l' },
];

/**
 * Suggestions for the word at the cursor, or null. Nothing is offered once the word is already complete,
 * so that Enter saves the capture, and nothing after ` // `, where flags are not read.
 */
export function suggest(value: string, cursor: number, products: SuggestProduct[]): Suggestions | null {
  const notes = value.indexOf(' // ');
  if (notes !== -1 && cursor > notes) return null;

  const start = value.slice(0, cursor).search(/\S*$/);
  const end = cursor + value.slice(cursor).match(/^\S*/)![0].length;
  const word = value.slice(start, end);
  const typed = word.slice(1).toLowerCase();

  let options: Suggestion[];
  if (word.startsWith('#')) {
    if (products.some((p) => p.key.toLowerCase() === typed)) return null;
    options = products
      .filter((p) => p.key.toLowerCase().startsWith(typed) || p.name.toLowerCase().startsWith(typed))
      .map((p) => ({ insert: `#${p.key}`, label: p.name }));
  } else if (word.startsWith('!')) {
    if (PRIORITY_WORDS.some((p) => [p.word, p.short, p.long].includes(typed))) return null;
    options = PRIORITY_WORDS.filter((p) => p.word.startsWith(typed)).map((p) => ({ insert: `!${p.word}`, label: p.label }));
  } else if (word.startsWith('~')) {
    if ((EFFORTS as readonly string[]).includes(typed)) return null;
    options = EFFORTS.filter((e) => e.startsWith(typed)).map((e) => ({ insert: `~${e}`, label: `Effort ${e.toUpperCase()}` }));
  } else {
    return null;
  }

  return options.length > 0 ? { start, end, options } : null;
}

/** The text with the word replaced, and where the cursor belongs afterwards (past one space). */
export function applySuggestion(value: string, at: Suggestions, insert: string): { value: string; cursor: number } {
  const rest = value.slice(at.end).replace(/^\s/, '');
  return { value: `${value.slice(0, at.start)}${insert} ${rest}`, cursor: at.start + insert.length + 1 };
}
