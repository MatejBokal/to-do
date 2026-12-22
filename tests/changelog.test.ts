import { describe, expect, it } from 'vitest';
import { buildChangelog } from '@/lib/changelog';
import type { Item, ItemType, Release } from '@/lib/types';

const release: Release = {
  id: 'r1',
  space_id: 's1',
  product_id: 'p1',
  version: '1.2.0',
  title: 'Name',
  status: 'released',
  planned_for: null,
  released_at: '2026-11-01T12:00:00Z',
  notes: null,
  created_at: '2026-10-01T12:00:00Z',
};

function item(type: ItemType, title: string, number: number): Item {
  return {
    id: `i${number}`,
    space_id: 's1',
    product_id: 'p1',
    number,
    type,
    title,
    description: null,
    status: 'done',
    priority: 'none',
    effort: null,
    source: null,
    release_id: 'r1',
    assignee_id: null,
    created_by: null,
    completed_at: null,
    created_at: '2026-10-02T12:00:00Z',
    updated_at: '2026-10-02T12:00:00Z',
  };
}

const keyOf = (i: Item) => (i.number ? `ACME-${i.number}` : null);

describe('buildChangelog', () => {
  it('writes the heading and the New, Changed and Fixed sections', () => {
    const out = buildChangelog(release, [item('bug', 'Login fails', 1), item('feature', 'Dark mode', 2), item('modification', 'Wider list', 3)], keyOf);
    expect(out).toBe(
      [
        '## 1.2.0 – Name (1 Nov 2026)',
        '',
        '### New',
        '- Dark mode (ACME-2)',
        '',
        '### Changed',
        '- Wider list (ACME-3)',
        '',
        '### Fixed',
        '- Login fails (ACME-1)',
        '',
      ].join('\n'),
    );
  });

  it('omits the name and date when there are none', () => {
    const out = buildChangelog({ ...release, title: null, released_at: null }, [item('feature', 'A', 1)], keyOf);
    expect(out.startsWith('## 1.2.0\n')).toBe(true);
  });

  it('uses the planned date before release', () => {
    const out = buildChangelog({ ...release, status: 'planned', released_at: null, planned_for: '2026-12-15' }, [], keyOf);
    expect(out).toContain('(15 Dec 2026)');
  });

  it('says so when the release is empty', () => {
    expect(buildChangelog(release, [], keyOf)).toContain('_No items yet._');
  });

  it('leaves out the key when an item has none', () => {
    expect(buildChangelog(release, [item('task', 'Tidy up', 0)], keyOf)).toContain('### Other\n- Tidy up\n');
  });
});
