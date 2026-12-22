/** Rules for changing several Inbox items at once. Pure, so they can be tested without a database. */

import type { ItemType, Status } from '@/lib/types';

/** More than this would make the request address too long for one all-or-nothing update. */
export const BULK_LIMIT = 200;

export interface BulkItem {
  id: string;
  type: ItemType;
  product_id: string | null;
}

/** What was chosen in the bar. Null means "leave as it is". */
export interface BulkChoice {
  status: Status | null;
  productId: string | null;
  release: { id: string; product_id: string } | null;
}

export interface BulkChanges {
  status?: Status;
  product_id?: string;
  release_id?: string;
}

export type BulkPlan = { ok: true; changes: BulkChanges } | { ok: false; error: string };

export function planBulk(items: BulkItem[], choice: BulkChoice): BulkPlan {
  const { status, productId, release } = choice;
  if (items.length === 0) return { ok: false, error: 'Select at least one item' };
  if (!status && !productId && !release) return { ok: false, error: 'Choose a status, product or release' };

  const changes: BulkChanges = {};
  if (status) changes.status = status;
  if (productId) changes.product_id = productId;

  if (release) {
    if (productId && productId !== release.product_id) {
      return { ok: false, error: 'That release belongs to a different product' };
    }
    if (items.some((i) => i.type === 'idea')) {
      return { ok: false, error: 'Ideas cannot be added to a release. Unselect them or promote them first.' };
    }
    if (items.some((i) => i.product_id !== null && i.product_id !== release.product_id)) {
      return { ok: false, error: 'Some selected items belong to another product than that release' };
    }
    changes.release_id = release.id;
    changes.product_id = release.product_id;
    // The same as adding one item on the releases page: work planned into a release is no longer waiting.
    changes.status = status ?? 'planned';
  }

  return { ok: true, changes };
}
