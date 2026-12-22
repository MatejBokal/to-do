import { describe, expect, it } from 'vitest';
import { parseCapture } from '@/lib/parse-capture';

const keys = ['ACME', 'HOME'];

describe('parseCapture', () => {
  it('reads every part of a full line', () => {
    expect(parseCapture('bug: login fails #acme !high ~m // notes', keys)).toEqual({
      type: 'bug',
      productKey: 'ACME',
      priority: 'high',
      effort: 'm',
      title: 'login fails',
      description: 'notes',
    });
  });

  it('makes a line without a prefix an idea', () => {
    const parsed = parseCapture('remember the milk', keys);
    expect(parsed.type).toBe('idea');
    expect(parsed.title).toBe('remember the milk');
  });

  it('keeps an unknown prefix in the title', () => {
    const parsed = parseCapture('Note: remember x', keys);
    expect(parsed.type).toBe('idea');
    expect(parsed.title).toBe('Note: remember x');
  });

  it.each([
    ['fix', 'bug'],
    ['feat', 'feature'],
    ['change', 'modification'],
    ['mod', 'modification'],
    ['todo', 'task'],
    ['chore', 'task'],
  ])('accepts the alias %s for %s', (alias, type) => {
    expect(parseCapture(`${alias}: thing`, keys).type).toBe(type);
  });

  it('leaves a #KEY that is not a product in the title', () => {
    const parsed = parseCapture('look at #nope', keys);
    expect(parsed.productKey).toBeNull();
    expect(parsed.title).toBe('look at #nope');
  });

  it('does not split a URL', () => {
    expect(parseCapture('https://x.com/a', keys).title).toBe('https://x.com/a');
  });

  it('ignores flags after the // separator', () => {
    const parsed = parseCapture('task: write docs // see #ACME !urgent ~xl', keys);
    expect(parsed.productKey).toBeNull();
    expect(parsed.priority).toBe('none');
    expect(parsed.effort).toBeNull();
    expect(parsed.description).toBe('see #ACME !urgent ~xl');
  });

  it.each([
    ['!u', 'urgent'],
    ['!h', 'high'],
    ['!med', 'medium'],
    ['!l', 'low'],
  ])('accepts the priority %s', (flag, priority) => {
    expect(parseCapture(`thing ${flag}`, keys).priority).toBe(priority);
  });

  it('returns an empty title for flags only', () => {
    expect(parseCapture('!high ~s', keys).title).toBe('');
  });
});
