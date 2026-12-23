import { describe, expect, it } from 'vitest';
import { applySuggestion, suggest } from '../lib/suggest';

const products = [
  { key: 'ACME', name: 'Acme app' },
  { key: 'WEB', name: 'Website' },
];
const at = (value: string) => suggest(value, value.length, products);
const inserts = (value: string) => at(value)?.options.map((o) => o.insert) ?? null;

describe('suggest', () => {
  it('offers products by key or name', () => {
    expect(inserts('fix #')).toEqual(['#ACME', '#WEB']);
    expect(inserts('fix #we')).toEqual(['#WEB']);
    expect(inserts('fix #websi')).toEqual(['#WEB']);
  });

  it('offers priorities and efforts', () => {
    expect(inserts('fix !')).toEqual(['!urgent', '!high', '!med', '!low']);
    expect(inserts('fix !hi')).toEqual(['!high']);
    expect(inserts('fix ~x')).toEqual(['~xs', '~xl']);
  });

  it('stays quiet once the word is complete, unknown, or in the notes', () => {
    for (const value of ['fix #acme', 'fix !h', 'fix !medium', 'fix ~m', 'fix #nope', 'plain words', 'a // see #', 'a ']) {
      expect(at(value), value).toBeNull();
    }
  });

  it('replaces the word under the cursor and moves past it', () => {
    const value = 'fix #ac login';
    const found = suggest(value, 7, products)!;
    expect(applySuggestion(value, found, '#ACME')).toEqual({ value: 'fix #ACME login', cursor: 10 });
  });
});
