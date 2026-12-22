import { describe, expect, it } from 'vitest';
import { nextSort, parseSort, sortItems, type SortableItem } from '@/lib/list-filters';
import type { Product } from '@/lib/types';

const products: Product[] = [{ id: 'p1', space_id: 's', key: 'ACME', name: 'Acme', description: null, archived: false }];
const lookup = { products, releases: [{ id: 'r1', version: '1.0.0' }], members: [] };

function item(n: number, over: Partial<SortableItem> = {}): SortableItem & { n: number } {
  return {
    n,
    product_id: 'p1',
    number: n,
    created_at: `2026-01-${String(n).padStart(2, '0')}T00:00:00Z`,
    updated_at: `2026-01-${String(n).padStart(2, '0')}T00:00:00Z`,
    title: `Item ${n}`,
    type: 'bug',
    status: 'triaged',
    priority: 'none',
    effort: null,
    release_id: null,
    assignee_id: null,
    source: null,
    ...over,
  };
}

const order = (items: { n: number }[]) => items.map((i) => i.n);

describe('sortItems', () => {
  it('sorts priority by rank, not alphabetically, and puts "none" last either way', () => {
    const items = [item(1, { priority: 'low' }), item(2, { priority: 'urgent' }), item(3), item(4, { priority: 'medium' }), item(5, { priority: 'high' })];
    expect(order(sortItems(items, { field: 'priority', dir: 'desc' }, lookup))).toEqual([2, 5, 4, 1, 3]);
    expect(order(sortItems(items, { field: 'priority', dir: 'asc' }, lookup))).toEqual([1, 4, 5, 2, 3]);
  });

  it('sorts effort by size and puts unestimated items last', () => {
    const items = [item(1, { effort: 'xl' }), item(2), item(3, { effort: 'xs' }), item(4, { effort: 'm' })];
    expect(order(sortItems(items, { field: 'effort', dir: 'asc' }, lookup))).toEqual([3, 4, 1, 2]);
  });

  it('sorts keys by number, so ACME-2 comes before ACME-10', () => {
    const items = [item(10), item(2), item(1)];
    expect(order(sortItems(items, { field: 'key', dir: 'asc' }, lookup))).toEqual([1, 2, 10]);
  });

  it('breaks ties with the newest first', () => {
    const items = [item(1), item(3), item(2)];
    expect(order(sortItems(items, { field: 'status', dir: 'asc' }, lookup))).toEqual([3, 2, 1]);
  });

  it('puts items without a release last, and sorts by version', () => {
    const items = [item(1), item(2, { release_id: 'r1' })];
    expect(order(sortItems(items, { field: 'release', dir: 'desc' }, lookup))).toEqual([2, 1]);
  });

  it('does not change the list it was given', () => {
    const items = [item(2), item(1)];
    sortItems(items, { field: 'key', dir: 'asc' }, lookup);
    expect(order(items)).toEqual([2, 1]);
  });
});

describe('sort parameters', () => {
  it('falls back to newest first for an unknown field', () => {
    expect(parseSort('nope', undefined)).toEqual({ field: 'created', dir: 'desc' });
  });

  it('flips the direction on the same column and starts at the default on a new one', () => {
    expect(nextSort({ field: 'priority', dir: 'desc' }, 'priority')).toEqual({ field: 'priority', dir: 'asc' });
    expect(nextSort({ field: 'priority', dir: 'desc' }, 'title')).toEqual({ field: 'title', dir: 'asc' });
  });
});
