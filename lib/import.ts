/**
 * Reading a CSV export (ClickUp's in particular) and turning its rows into items. Nothing here talks to the
 * database, so the preview in the browser and the checks on the server use the same rules.
 *
 * Column names differ between exports, so they are only guessed here; the person can change every guess.
 */
import { isItemType, isPriority, isStatus, type ItemType, type Priority, type Status } from '@/lib/types';

/** Splits CSV text into rows of cells. Handles quoted cells with delimiters, quotes and line breaks inside. */
export function parseCsv(input: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const delimiter = detectDelimiter(text);
  const table: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === '') {
      quoted = true;
    } else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      table.push(row);
      row = [];
      cell = '';
    } else {
      cell += c;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    table.push(row);
  }
  return table.filter((r) => r.some((v) => v.trim() !== ''));
}

/** Comma, semicolon (spreadsheets with a comma as decimal mark) or tab: whichever the header line uses most. */
function detectDelimiter(text: string): string {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const c of text) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === '\n' || c === '\r')) break;
    else if (!quoted && c in counts) counts[c]++;
  }
  return Object.keys(counts).reduce((best, d) => (counts[d] > counts[best] ? d : best), ',');
}

export const FIELDS = ['title', 'description', 'status', 'priority', 'type', 'tags', 'list', 'id', 'parent', 'created'] as const;
export type Field = (typeof FIELDS)[number];

export const FIELD_LABEL: Record<Field, string> = {
  title: 'Title',
  description: 'Description',
  status: 'Status',
  priority: 'Priority',
  type: 'Type',
  tags: 'Tags',
  list: 'List',
  id: 'Task ID',
  parent: 'Parent task ID',
  created: 'Created date',
};

/** Header names for each field, best first, compared without case, spaces or punctuation. */
const ALIASES: Record<Field, string[]> = {
  title: ['taskname', 'name', 'title', 'task', 'summary'],
  description: ['taskcontent', 'taskdescription', 'description', 'content', 'notes'],
  status: ['status', 'taskstatus'],
  priority: ['priority', 'taskpriority'],
  type: ['tasktype', 'itemtype', 'type'],
  tags: ['tags', 'tag', 'labels'],
  list: ['listname', 'list'],
  id: ['taskid', 'id'],
  parent: ['parentid', 'parenttaskid', 'parent'],
  created: ['datecreated', 'createdat', 'created', 'datecreatedtext'],
};

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The column index for each field, or -1. */
export type Columns = Record<Field, number>;

export function guessColumns(header: string[]): Columns {
  const names = header.map(squash);
  const columns = {} as Columns;
  for (const field of FIELDS) {
    const alias = ALIASES[field].find((a) => names.includes(a));
    columns[field] = alias ? names.indexOf(alias) : -1;
  }
  return columns;
}

/** A cell's text. Exports write an empty value in several ways. */
export function cellText(row: string[], column: number): string {
  const value = column >= 0 ? (row[column] ?? '').trim() : '';
  return /^(null|undefined|\[\])$/i.test(value) ? '' : value;
}

export function guessStatus(value: string): Status {
  const v = squash(value);
  if (['complete', 'completed', 'done', 'closed', 'shipped', 'released', 'resolved'].includes(v)) return 'done';
  if (['inprogress', 'doing', 'active', 'review', 'inreview', 'testing', 'qa'].includes(v)) return 'in_progress';
  if (['planned', 'next', 'scheduled', 'ready'].includes(v)) return 'planned';
  if (['onhold', 'parked', 'blocked', 'paused', 'someday', 'icebox'].includes(v)) return 'parked';
  if (['cancelled', 'canceled', 'rejected', 'wontdo', 'wontfix'].includes(v)) return 'rejected';
  if (['', 'inbox', 'new'].includes(v)) return 'inbox';
  return 'triaged';
}

/** ClickUp has Urgent, High, Normal and Low, and numbers them 1 to 4. */
export function parsePriority(value: string): Priority {
  const v = squash(value);
  if (v === '1' || v === 'urgent') return 'urgent';
  if (v === '2' || v === 'high') return 'high';
  if (v === '3' || v === 'normal' || v === 'medium') return 'medium';
  if (v === '4' || v === 'low') return 'low';
  return 'none';
}

/** `[bug, ui]`, `bug,ui` and `bug; ui` all give two tags. */
export function parseTags(value: string): string[] {
  return value
    .replace(/^\[|\]$/g, '')
    .split(/[,;]/)
    .map((t) => t.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
}

const TYPE_WORDS: Record<string, ItemType> = {
  bug: 'bug',
  bugs: 'bug',
  fix: 'bug',
  feature: 'feature',
  feat: 'feature',
  featurerequest: 'feature',
  idea: 'idea',
  ideas: 'idea',
  modification: 'modification',
  change: 'modification',
  improvement: 'modification',
  enhancement: 'modification',
};

/** The type named by the type column or, failing that, by a tag. */
export function guessType(type: string, tags: string[], fallback: ItemType): ItemType {
  for (const word of [type, ...tags]) {
    const found = TYPE_WORDS[squash(word)];
    if (found) return found;
  }
  return fallback;
}

/**
 * Only unambiguous dates: ISO (2026-03-04…) or a Unix time in milliseconds. Something like 3/4/2026 could be
 * either month first or day first, so it is left out and the item takes the date of the import.
 */
export function parseDate(value: string): string | null {
  let time = NaN;
  if (/^\d{12,13}$/.test(value)) time = Number(value);
  else if (/^\d{4}-\d{2}-\d{2}([T ]|$)/.test(value)) time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export interface ImportItem {
  title: string;
  description: string | null;
  type: ItemType;
  status: Status;
  priority: Priority;
  /** Where it came from. Importing the same task again is skipped because of this. */
  source: string | null;
  created_at: string | null;
}

export interface ImportOptions {
  columns: Columns;
  /** What each status text in the file becomes. Texts not listed are guessed. */
  statuses: Record<string, Status>;
  defaultType: ItemType;
  /** List names to leave out. */
  skipLists: string[];
}

export interface ImportPlan {
  items: ImportItem[];
  untitled: number;
  repeated: number;
}

/** Turns the data rows (without the header) into items, oldest first so that item numbers follow age. */
export function planImport(data: string[][], options: ImportOptions): ImportPlan {
  const { columns, statuses, defaultType, skipLists } = options;
  const titles = new Map<string, string>();
  for (const row of data) {
    const id = cellText(row, columns.id);
    if (id) titles.set(id, cellText(row, columns.title));
  }

  const items: ImportItem[] = [];
  const seen = new Set<string>();
  let untitled = 0;
  let repeated = 0;
  for (const row of data) {
    if (skipLists.includes(cellText(row, columns.list))) continue;
    const title = cellText(row, columns.title).replace(/\s+/g, ' ');
    if (!title) {
      untitled++;
      continue;
    }
    const id = cellText(row, columns.id);
    if (id) {
      if (seen.has(id)) {
        repeated++;
        continue;
      }
      seen.add(id);
    }

    const tags = parseTags(cellText(row, columns.tags));
    const parent = cellText(row, columns.parent);
    const notes = [cellText(row, columns.description)];
    if (parent) notes.push(`Subtask of: ${titles.get(parent) || parent}`);
    if (tags.length > 0) notes.push(`Tags: ${tags.join(', ')}`);
    const statusText = cellText(row, columns.status);

    items.push({
      title,
      description: notes.filter(Boolean).join('\n\n') || null,
      type: guessType(cellText(row, columns.type), tags, defaultType),
      status: statuses[statusText] ?? guessStatus(statusText),
      priority: parsePriority(cellText(row, columns.priority)),
      source: id ? `ClickUp ${id}` : null,
      created_at: parseDate(cellText(row, columns.created)),
    });
  }

  items.sort((a, b) => (a.created_at ?? '9999').localeCompare(b.created_at ?? '9999'));
  return { items, untitled, repeated };
}

/** The server's check of one item that arrived from the browser. */
export function toImportItem(value: unknown): ImportItem | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const optional = (x: unknown) => (typeof x === 'string' && x !== '' ? x : null);
  const title = typeof v.title === 'string' ? v.title.trim() : '';
  const { type, status, priority } = v;
  if (!title || typeof type !== 'string' || typeof status !== 'string' || typeof priority !== 'string') return null;
  if (!isItemType(type) || !isStatus(status) || !isPriority(priority)) return null;
  return {
    title,
    description: optional(v.description),
    type,
    status,
    priority,
    source: optional(v.source),
    created_at: parseDate(optional(v.created_at) ?? ''),
  };
}

/** Server actions accept about 1 MB per request, so a large file is sent in pieces. */
export function batches(items: ImportItem[], maxItems = 200, maxChars = 300_000): ImportItem[][] {
  const out: ImportItem[][] = [];
  let batch: ImportItem[] = [];
  let size = 0;
  for (const item of items) {
    const length = JSON.stringify(item).length;
    if (batch.length > 0 && (batch.length >= maxItems || size + length > maxChars)) {
      out.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(item);
    size += length;
  }
  if (batch.length > 0) out.push(batch);
  return out;
}
