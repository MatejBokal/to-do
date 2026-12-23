'use client';

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { usePathname } from 'next/navigation';
import { captureItem, undoCapture } from '@/lib/actions';
import { applySuggestion, suggest, type SuggestProduct } from '@/lib/suggest';
import { parseCapture } from '@/lib/parse-capture';
import PriorityMark from '@/components/PriorityMark';
import { PRIORITY_LABEL, TYPE_LABEL } from '@/lib/types';

export default function CaptureBar({ spaceSlug, products }: { spaceSlug: string; products: SuggestProduct[] }) {
  const productKeys = products.map((p) => p.key);
  const [value, setValue] = useState('');
  /** `undo` is set right after a save: what to delete, and the line to put back. */
  const [note, setNote] = useState<{ ok: boolean; message: string; undo?: { id: string; raw: string } } | null>(null);
  const [cursor, setCursor] = useState(0);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  /** Set by the arrow keys, so that Enter after a lone "!" still saves unless a choice was made. */
  const [picked, setPicked] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const moveTo = useRef<number | null>(null);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const pathname = usePathname();

  // On a product page, new captures go to that product unless the text says otherwise.
  const fromPath = pathname.match(/\/p\/([^/]+)/)?.[1]?.toUpperCase() ?? null;
  const contextKey = fromPath && productKeys.includes(fromPath) ? fromPath : null;

  // "c" (or Ctrl/Cmd+K) focuses the bar from anywhere.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const el = event.target as HTMLElement | null;
      const typing =
        !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      const shortcut = (event.key === 'c' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) ||
        (event.key === 'k' && (event.metaKey || event.ctrlKey));
      if (shortcut) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), note.undo ? 10000 : 4000);
    return () => clearTimeout(timer);
  }, [note]);

  // Ctrl/Cmd+Z takes back the last capture while its note is showing, unless there is typing to undo instead.
  const undoable = note?.undo;
  useEffect(() => {
    if (!undoable) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'z' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      const el = event.target as HTMLElement | null;
      const emptyBar = el === inputRef.current && inputRef.current?.value === '';
      if (!emptyBar && el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)) return;
      event.preventDefault();
      undo(undoable!);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Put the cursor after an inserted suggestion once the new text is in the box.
  useLayoutEffect(() => {
    if (moveTo.current === null) return;
    inputRef.current?.setSelectionRange(moveTo.current, moveTo.current);
    setCursor(moveTo.current);
    moveTo.current = null;
  }, [value]);

  const found = focused && !dismissed ? suggest(value, cursor, products) : null;
  const index = found ? Math.min(active, found.options.length - 1) : 0;

  function accept(insert: string) {
    if (!found) return;
    const next = applySuggestion(value, found, insert);
    moveTo.current = next.cursor;
    setValue(next.value);
  }

  function undo({ id, raw }: { id: string; raw: string }) {
    if (pending) return;
    setNote(null);
    startTransition(async () => {
      const result = await undoCapture(id);
      if (result.ok) {
        // Give the line back, ready to be corrected, unless something new is already being typed.
        setValue((current) => current || raw);
        setNote({ ok: true, message: 'Removed' });
        inputRef.current?.focus();
      } else {
        setNote({ ok: false, message: result.error });
      }
    });
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (found) {
      const count = found.options.length;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setActive((index + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
        setPicked(true);
        return;
      }
      const wordLength = found.end - found.start;
      if ((event.key === 'Tab' && !event.shiftKey) || (event.key === 'Enter' && (picked || wordLength > 1))) {
        event.preventDefault();
        accept(found.options[index].insert);
        return;
      }
      if (event.key === 'Escape') {
        setDismissed(true);
        return;
      }
    }
    if (event.key === 'Escape') event.currentTarget.blur();
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = value;
    if (!raw.trim() || pending) return;
    setValue('');
    startTransition(async () => {
      const result = await captureItem(raw, spaceSlug, contextKey);
      if (result.ok) {
        setNote({ ok: true, message: `Saved ${result.label}`, undo: { id: result.id, raw } });
        // Let go of the bar, so the next "c" opens it again instead of typing a letter into it.
        inputRef.current?.blur();
      } else {
        setValue(raw);
        setNote({ ok: false, message: result.error });
      }
    });
  }

  const parsed = value.trim() ? parseCapture(value, productKeys) : null;
  const target = parsed ? (parsed.productKey ?? contextKey) : null;

  return (
    <div className="capture">
      <div className="capture__inner">
        <form className="capture__form" onSubmit={submit}>
          <span className="capture__prompt" aria-hidden="true">
            +
          </span>
          <input
            ref={inputRef}
            className="capture__input"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setCursor(e.target.selectionStart ?? e.target.value.length);
              setActive(0);
              setPicked(false);
              setDismissed(false);
              if (e.target.value) setNote(null);
            }}
            onSelect={(e) => setCursor(e.currentTarget.selectionStart ?? 0)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded={!!found}
            aria-controls="capture-suggestions"
            aria-autocomplete="list"
            aria-activedescendant={found ? `capture-option-${index}` : undefined}
            placeholder="Capture anything and press Enter"
            aria-label="Quick capture"
            autoComplete="off"
            enterKeyHint="send"
          />
          <kbd className="capture__hint" aria-hidden="true">
            c
          </kbd>
        </form>

        {found ? (
          <ul className="suggest" id="capture-suggestions" role="listbox" aria-label="Suggestions">
            {found.options.map((option, i) => (
              <li
                key={option.insert}
                id={`capture-option-${i}`}
                role="option"
                aria-selected={i === index}
                // Keep the focus in the box, so the list is still there when the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => accept(option.insert)}
              >
                <span className="key">{option.insert}</span>
                <span className="muted">{option.label}</span>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="capture__meta" aria-live="polite">
          {note ? (
            <>
              <span className={note.ok ? 'capture__note' : 'capture__note capture__note--error'}>{note.message}</span>
              {note.undo ? (
                <button type="button" className="capture__undo" onClick={() => undo(note.undo!)} disabled={pending}>
                  Undo
                </button>
              ) : null}
            </>
          ) : parsed ? (
            <>
              <span className="chip" data-type={parsed.type}>
                <span className="mark" data-type={parsed.type} aria-hidden="true" />
                {TYPE_LABEL[parsed.type]}
              </span>
              <span className="chip">{target ?? 'No product yet'}</span>
              {parsed.priority !== 'none' ? (
                <span className="chip">
                  <PriorityMark priority={parsed.priority} />
                  {PRIORITY_LABEL[parsed.priority]}
                </span>
              ) : null}
              {parsed.effort ? <span className="chip">Effort {parsed.effort.toUpperCase()}</span> : null}
              {parsed.description ? <span className="chip">With notes</span> : null}
            </>
          ) : (
            <span>
              Try <code>bug: login fails on Safari #{productKeys[0] ?? 'KEY'} !high</code>. Add notes after <code>//</code>.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
