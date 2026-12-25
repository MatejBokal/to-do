'use client';

import { useEffect, useRef } from 'react';

const rowLinks = () => Array.from(document.querySelectorAll<HTMLAnchorElement>('.list .row__title'));

/** A place where letters are being typed or chosen. A ticked box is not one. */
function takesLetters(el: Element): boolean {
  if (el instanceof HTMLInputElement) return el.type !== 'checkbox';
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable;
}

/**
 * Keyboard control for the item lists: j and k move, Enter opens (the focused link does that itself),
 * x ticks the row where the list has checkboxes, and e goes to its status. Escape returns from the status.
 */
export default function ListKeys({ selectable }: { selectable: boolean }) {
  /** The last row used, so that moving carries on from there after a dialog closes or a row leaves the list. */
  const last = useRef<{ link: HTMLAnchorElement; index: number } | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      const el = document.activeElement ?? document.body;
      if (el.closest('dialog')) return;

      const links = rowLinks();
      const row = el.closest('.list .row');
      const here = links.findIndex((link) => link.closest('.row') === row);

      if (event.key === 'Escape' && here !== -1 && el.tagName === 'SELECT') {
        links[here].focus();
        return;
      }
      if (takesLetters(el) || links.length === 0) return;

      if (event.key === 'j' || event.key === 'k') {
        const step = event.key === 'j' ? 1 : -1;
        let from = 0;
        const remembered = last.current;
        if (here !== -1) {
          from = here + step;
        } else if (remembered) {
          const at = links.indexOf(remembered.link);
          // If that row has left the list, the one below it has moved up into its place.
          from = at !== -1 ? at + step : remembered.index + (step === 1 ? 0 : -1);
        }
        const to = Math.max(0, Math.min(links.length - 1, from));
        event.preventDefault();
        last.current = { link: links[to], index: to };
        links[to].focus();
        links[to].scrollIntoView({ block: 'nearest' });
        return;
      }

      if (here === -1) return;
      last.current = { link: links[here], index: here };
      if (event.key === 'x') {
        event.preventDefault();
        row?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
      } else if (event.key === 'e') {
        event.preventDefault();
        const select = row?.querySelector<HTMLSelectElement>('select');
        select?.focus();
        // Open the menu: on Windows, arrow keys on a closed one would save every status they pass.
        try {
          select?.showPicker();
        } catch {
          // Older browsers keep the plain focus.
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <p className="keys-hint muted small">
      <kbd>j</kbd> <kbd>k</kbd> move · <kbd>Enter</kbd> open
      {selectable ? (
        <>
          {' '}
          · <kbd>x</kbd> select
        </>
      ) : null}{' '}
      · <kbd>e</kbd> status
    </p>
  );
}
