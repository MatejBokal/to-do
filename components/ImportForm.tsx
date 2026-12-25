'use client';

import Link from 'next/link';
import { useState } from 'react';
import { importItems } from '@/lib/actions';
import {
  batches,
  cellText,
  FIELD_LABEL,
  FIELDS,
  guessColumns,
  guessStatus,
  parseCsv,
  planImport,
  type Columns,
} from '@/lib/import';
import { ITEM_TYPES, STATUS_LABEL, STATUSES, TYPE_LABEL, type ItemType, type Status } from '@/lib/types';

const PREVIEW = 10;

interface Loaded {
  header: string[];
  data: string[][];
}

export default function ImportForm({
  spaceSlug,
  products,
}: {
  spaceSlug: string;
  products: { id: string; key: string; name: string }[];
}) {
  const [file, setFile] = useState<Loaded | null>(null);
  const [columns, setColumns] = useState<Columns | null>(null);
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const [skipLists, setSkipLists] = useState<string[]>([]);
  const [defaultType, setDefaultType] = useState<ItemType>('task');
  const [productId, setProductId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  async function choose(chosen: File | undefined) {
    setMessage(null);
    setFile(null);
    if (!chosen) return;
    const [header, ...data] = parseCsv(await chosen.text());
    if (!header || data.length === 0) {
      setMessage({ error: true, text: 'That file has no rows under its header line.' });
      return;
    }
    setFile({ header, data });
    setColumns(guessColumns(header));
    setStatuses({});
    setSkipLists([]);
  }

  const distinct = (column: number) => Array.from(new Set(file?.data.map((row) => cellText(row, column)))).sort();
  const statusTexts = file && columns && columns.status >= 0 ? distinct(columns.status) : [];
  const listNames = file && columns && columns.list >= 0 ? distinct(columns.list) : [];
  const plan = file && columns ? planImport(file.data, { columns, statuses, defaultType, skipLists }) : null;

  async function run() {
    if (!plan) return;
    setBusy(true);
    let added = 0;
    let skipped = 0;
    try {
      for (const batch of batches(plan.items)) {
        const result = await importItems(spaceSlug, productId || null, batch);
        if (!result.ok) throw new Error(result.error);
        added += result.added;
        skipped += result.skipped;
        setMessage({ error: false, text: `Imported ${added} of ${plan.items.length}…` });
      }
      const already = skipped > 0 ? ` ${skipped} were already here and were skipped.` : '';
      setMessage({ error: false, text: `Imported ${added} ${added === 1 ? 'item' : 'items'}.${already}` });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'The import failed';
      setMessage({
        error: true,
        text: `Stopped after ${added} items: ${reason}. Tasks with an ID are skipped if you run it again.`,
      });
    }
    setBusy(false);
  }

  const destination = products.find((p) => p.id === productId);

  return (
    <div className="stack import">
      <div className="card stack">
        <label className="field">
          <span className="field__label">CSV file</span>
          <input className="input" type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => choose(e.target.files?.[0])} />
        </label>
        <div className="import__grid">
          <label className="field">
            <span className="field__label">Put into</span>
            <select className="input" value={productId} disabled={busy} onChange={(e) => setProductId(e.target.value)}>
              <option value="">No product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.key} – {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">Type, when the file does not say</span>
            <select className="input" value={defaultType} disabled={busy} onChange={(e) => setDefaultType(e.target.value as ItemType)}>
              {ITEM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {file && columns ? (
        <>
          <fieldset className="card stack" disabled={busy}>
            <legend className="field__label">Columns</legend>
            <div className="import__grid">
              {FIELDS.map((field) => (
                <label key={field} className="field">
                  <span className="field__label">{FIELD_LABEL[field]}</span>
                  <select
                    className="input"
                    value={columns[field]}
                    onChange={(e) => {
                      setColumns({ ...columns, [field]: Number(e.target.value) });
                      if (field === 'status') setStatuses({});
                      if (field === 'list') setSkipLists([]);
                    }}
                  >
                    <option value={-1}>Not in the file</option>
                    {file.header.map((name, index) => (
                      <option key={index} value={index}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </fieldset>

          {statusTexts.length > 0 ? (
            <fieldset className="card stack" disabled={busy}>
              <legend className="field__label">Statuses</legend>
              <div className="import__grid">
                {statusTexts.map((text) => (
                  <label key={text} className="field">
                    <span className="field__label">{text || 'Empty'}</span>
                    <select
                      className="input"
                      value={statuses[text] ?? guessStatus(text)}
                      onChange={(e) => setStatuses({ ...statuses, [text]: e.target.value as Status })}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          {listNames.length > 1 ? (
            <fieldset className="card stack" disabled={busy}>
              <legend className="field__label">Lists to import</legend>
              <p className="muted small">To give each list its own product, import them one at a time.</p>
              {listNames.map((name) => (
                <label key={name}>
                  <input
                    type="checkbox"
                    checked={!skipLists.includes(name)}
                    onChange={(e) =>
                      setSkipLists(e.target.checked ? skipLists.filter((n) => n !== name) : [...skipLists, name])
                    }
                  />{' '}
                  {name || 'No list'}
                </label>
              ))}
            </fieldset>
          ) : null}
        </>
      ) : null}

      {plan ? (
        <div className="card stack">
          <p>
            {plan.items.length} {plan.items.length === 1 ? 'item' : 'items'} ready
            {destination ? ` for ${destination.key}` : ', with no product'}.
            {plan.untitled > 0 ? ` ${plan.untitled} without a title will be left out.` : ''}
            {plan.repeated > 0 ? ` ${plan.repeated} repeated will be left out.` : ''}
          </p>
          {plan.items.length > 0 ? (
            <table className="import__table small">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Type</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {plan.items.slice(0, PREVIEW).map((item, index) => (
                  <tr key={index}>
                    <td>{item.title}</td>
                    <td>{TYPE_LABEL[item.type]}</td>
                    <td>{STATUS_LABEL[item.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {plan.items.length > PREVIEW ? <p className="muted small">And {plan.items.length - PREVIEW} more.</p> : null}
          <div>
            <button className="btn btn--primary" type="button" disabled={busy || plan.items.length === 0} onClick={run}>
              {busy ? 'Importing…' : 'Import'}
            </button>
          </div>
        </div>
      ) : null}

      {message ? (
        <p className={message.error ? 'notice notice--error' : 'notice'} role={message.error ? 'alert' : 'status'}>
          {message.text}{' '}
          {!busy && !message.error ? (
            <Link href={destination ? `/s/${spaceSlug}/p/${destination.key}` : `/s/${spaceSlug}/all`}>See them</Link>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
