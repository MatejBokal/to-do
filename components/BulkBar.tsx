'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { bulkUpdateInbox } from '@/lib/actions';
import { STATUSES, STATUS_LABEL } from '@/lib/types';

/** The id that ties the row checkboxes, which are rendered in the list, to this form. */
const FORM_ID = 'bulk';

const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${FORM_ID}"]`));

/** Changes the status, product or release of every ticked Inbox item. */
export default function BulkBar({
  ids,
  products,
  releases,
}: {
  /** The items on screen, so the count follows the list when it changes. */
  ids: string[];
  products: { id: string; label: string }[];
  releases: { id: string; label: string }[];
}) {
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const count = useCallback(() => setSelected(boxes().filter((b) => b.checked).length), []);
  const list = ids.join();

  useEffect(count, [count, list]);
  useEffect(() => {
    document.addEventListener('change', count);
    return () => document.removeEventListener('change', count);
  }, [count]);

  return (
    <>
      <form
        id={FORM_ID}
        className="bulk"
        aria-label="Change selected items"
        onSubmit={(event) => {
          // Submitted by hand so that a refused change keeps the selection and the choices.
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          startTransition(async () => {
            const result = await bulkUpdateInbox(data);
            if (!result.ok) {
              setError(result.error);
              return;
            }
            setError(null);
            for (const box of boxes()) box.checked = false;
            form.reset();
            count();
          });
        }}
      >
        <label className="bulk__all">
          <input
            type="checkbox"
            checked={selected > 0 && selected === ids.length}
            onChange={(event) => {
              for (const box of boxes()) box.checked = event.target.checked;
              count();
            }}
          />
          {selected > 0 ? `${selected} selected` : 'Select all'}
        </label>
        {selected > 0 ? (
          <>
            <select className="input" name="status" aria-label="Set status" defaultValue="">
              <option value="">Status…</option>
              {STATUSES.filter((s) => s !== 'inbox').map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            <select className="input" name="product_id" aria-label="Set product" defaultValue="">
              <option value="">Product…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <select className="input" name="release_id" aria-label="Add to release" defaultValue="">
              <option value="">Release…</option>
              {releases.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            <button className="btn" type="submit" disabled={pending}>
              {pending ? 'Applying…' : 'Apply'}
            </button>
          </>
        ) : null}
      </form>
      {error && selected > 0 ? (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
