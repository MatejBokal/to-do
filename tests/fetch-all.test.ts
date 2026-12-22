import { describe, expect, it } from 'vitest';
import { fetchAll } from '@/lib/data';

/** A fake table of `n` numbered rows that answers inclusive ranges, as PostgREST does. */
function table(n: number) {
  const calls: [number, number][] = [];
  const page = async (from: number, to: number) => {
    calls.push([from, to]);
    const data = Array.from({ length: Math.max(0, Math.min(to, n - 1) - from + 1) }, (_, i) => ({ n: from + i }));
    return { data };
  };
  return { page, calls };
}

describe('fetchAll', () => {
  it('reads one short page', async () => {
    const t = table(3);
    const result = await fetchAll<{ n: number }>(t.page, 100, 10);
    expect(result.rows).toHaveLength(3);
    expect(result.truncated).toBe(false);
  });

  it('keeps reading until a page comes back short', async () => {
    const t = table(25);
    const result = await fetchAll<{ n: number }>(t.page, 100, 10);
    expect(result.rows.map((r) => r.n)).toEqual(Array.from({ length: 25 }, (_, i) => i));
    expect(result.truncated).toBe(false);
  });

  it('stops at the cap and reports that rows were left out', async () => {
    const t = table(50);
    const result = await fetchAll<{ n: number }>(t.page, 20, 10);
    expect(result.rows).toHaveLength(20);
    expect(result.truncated).toBe(true);
  });

  it('is not truncated when the table is exactly the cap', async () => {
    const t = table(20);
    const result = await fetchAll<{ n: number }>(t.page, 20, 10);
    expect(result.rows).toHaveLength(20);
    expect(result.truncated).toBe(false);
  });

  it('throws the database error', async () => {
    await expect(fetchAll(async () => ({ data: null, error: { message: 'boom' } }))).rejects.toThrow('boom');
  });
});
