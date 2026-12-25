import { describe, expect, it } from 'vitest';
import { batches, guessColumns, parseCsv, parseDate, planImport, toImportItem, type ImportItem } from '../lib/import';

const CSV = [
  'Task ID,Task Name,Task Content,Status,Priority,Tags,List Name,Parent ID,Date Created',
  'b2,"Login, broken","Line one\nsays ""no""",in progress,1,"[bug, ui]",Web,null,1767225600000',
  'a1,Older idea,,to do,null,[],Web,,1700000000000',
  'c3,Child,,Closed,Low,[],Admin,b2,',
  'c3,Child again,,Closed,Low,[],Admin,b2,',
  'd4,,,open,,,Web,,',
].join('\r\n');

const [header, ...data] = parseCsv(CSV);
const options = { columns: guessColumns(header), statuses: {}, defaultType: 'task' as const, skipLists: [] };

describe('parseCsv', () => {
  it('keeps delimiters, quotes and line breaks inside quoted cells', () => {
    expect(data[0][1]).toBe('Login, broken');
    expect(data[0][2]).toBe('Line one\nsays "no"');
    expect(data).toHaveLength(5);
  });

  it('reads semicolons, a byte order mark and a last line without a newline', () => {
    expect(parseCsv('\uFEFFName;Status\nA, b;done')).toEqual([
      ['Name', 'Status'],
      ['A, b', 'done'],
    ]);
  });
});

describe('planImport', () => {
  const plan = planImport(data, options);

  it('maps a ClickUp row and orders the oldest first', () => {
    expect(plan.items.map((i) => i.title)).toEqual(['Older idea', 'Login, broken', 'Child']);
    expect(plan.items[1]).toEqual({
      title: 'Login, broken',
      description: 'Line one\nsays "no"\n\nTags: bug, ui',
      type: 'bug',
      status: 'in_progress',
      priority: 'urgent',
      source: 'ClickUp b2',
      created_at: '2026-01-01T00:00:00.000Z',
    });
  });

  it('names the parent of a subtask and counts what it leaves out', () => {
    expect(plan.items[2]).toMatchObject({ description: 'Subtask of: Login, broken', status: 'done', priority: 'low' });
    expect(plan).toMatchObject({ untitled: 1, repeated: 1 });
  });

  it('follows the chosen statuses and lists', () => {
    const chosen = planImport(data, { ...options, statuses: { 'to do': 'parked' }, skipLists: ['Admin'] });
    expect(chosen.items.map((i) => i.status)).toEqual(['parked', 'in_progress']);
  });
});

describe('parseDate', () => {
  it('leaves out dates that could be read two ways', () => {
    expect(parseDate('3/4/2026')).toBeNull();
    expect(parseDate('2026-03-04')).toBe('2026-03-04T00:00:00.000Z');
    expect(parseDate('2026-99-99')).toBeNull();
  });
});

describe('sending to the server', () => {
  const item = planImport(data, options).items[0];

  it('accepts a planned item and refuses a made-up status', () => {
    expect(toImportItem(item)).toEqual(item);
    expect(toImportItem({ ...item, status: 'nope' })).toBeNull();
    expect(toImportItem({ ...item, title: '  ' })).toBeNull();
  });

  it('splits by count and by size', () => {
    const items: ImportItem[] = Array.from({ length: 5 }, () => item);
    expect(batches(items, 2).map((b) => b.length)).toEqual([2, 2, 1]);
    expect(batches(items, 100, 1)).toHaveLength(5);
  });
});
