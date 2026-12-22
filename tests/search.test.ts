import { describe, expect, it } from 'vitest';
import { orPattern } from '@/lib/search';

describe('orPattern', () => {
  it('wraps plain text in wildcards and quotes', () => {
    expect(orPattern('login')).toBe('"%login%"');
  });

  it('keeps commas and parentheses inside the quotes', () => {
    expect(orPattern('a, (b)')).toBe('"%a, (b)%"');
  });

  it('matches % and _ literally (a backslash for LIKE, doubled for the quoting)', () => {
    expect(orPattern('50%_off')).toBe('"%50\\\\%\\\\_off%"');
  });

  it('escapes a backslash for LIKE and again for the quoting', () => {
    expect(orPattern('a\\b')).toBe('"%a\\\\\\\\b%"');
  });

  it('escapes a double quote for the quoting only', () => {
    expect(orPattern('say "hi"')).toBe('"%say \\"hi\\"%"');
  });
});
