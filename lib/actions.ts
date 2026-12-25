'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { parseCapture } from '@/lib/parse-capture';
import { BULK_LIMIT, planBulk, type BulkItem } from '@/lib/bulk';
import { toImportItem, type ImportItem } from '@/lib/import';
import {
  isEffort,
  isItemType,
  isPriority,
  isStatus,
  TYPE_LABEL,
  type CaptureResult,
} from '@/lib/types';

function text(value: FormDataEntryValue | null): string {
  return typeof value === 'string' ? value.trim() : '';
}

function optional(value: FormDataEntryValue | null): string | null {
  const s = text(value);
  return s === '' ? null : s;
}

function fail(message: string): never {
  throw new Error(message);
}

/** The page a form was submitted from. Only same-site paths are accepted. */
function returnPath(formData: FormData): string {
  const to = text(formData.get('return_to'));
  return to.startsWith('/') && !to.startsWith('//') ? to : '/';
}

/**
 * Sends the person back to the form with a message. Used for problems they can fix (a taken key,
 * a missing title), because errors thrown inside a server action are hidden in production builds.
 */
function back(formData: FormData, message: string): never {
  const path = returnPath(formData);
  redirect(`${path}${path.includes('?') ? '&' : '?'}error=${encodeURIComponent(message)}`);
}

function refresh(): void {
  revalidatePath('/', 'layout');
}

// ---------------------------------------------------------------------------
// Quick capture
// ---------------------------------------------------------------------------

export async function captureItem(
  raw: string,
  spaceSlug: string,
  contextProductKey: string | null,
): Promise<CaptureResult> {
  const supabase = await createClient();

  const { data: space } = await supabase.from('spaces').select('id').eq('slug', spaceSlug).maybeSingle();
  if (!space) return { ok: false, error: 'Space not found' };

  const { data: productData } = await supabase
    .from('products')
    .select('id, key')
    .eq('space_id', space.id)
    .eq('archived', false);
  const products = (Array.isArray(productData) ? productData : []) as { id: string; key: string }[];

  const parsed = parseCapture(raw, products.map((p) => p.key));
  if (!parsed.title) return { ok: false, error: 'Add a title first' };

  const wantedKey = (parsed.productKey ?? contextProductKey ?? '').toUpperCase();
  const product = wantedKey ? products.find((p) => p.key === wantedKey) ?? null : null;

  const { data, error } = await supabase
    .from('items')
    .insert({
      space_id: space.id,
      product_id: product ? product.id : null,
      type: parsed.type,
      title: parsed.title,
      description: parsed.description,
      priority: parsed.priority,
      effort: parsed.effort,
    })
    .select('id, number')
    .single();

  if (error || !data) return { ok: false, error: error?.message ?? 'Could not save that' };

  refresh();
  const label = product && data.number ? `${product.key}-${data.number}` : TYPE_LABEL[parsed.type];
  return { ok: true, id: data.id as string, label };
}

/**
 * Takes back a capture that was just saved. An item that has been changed since is left alone,
 * so this can never throw away later work.
 */
export async function undoCapture(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: item } = await supabase.from('items').select('created_at, updated_at').eq('id', id).maybeSingle();
  if (!item) return { ok: false, error: 'That item is already gone' };
  if (item.updated_at !== item.created_at) return { ok: false, error: 'That item has changed since. Delete it from its page.' };

  const { error } = await supabase.from('items').delete().eq('id', id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

/** The "New item" form: the same fields as quick capture, chosen in the interface instead of typed. */
export async function createItem(formData: FormData): Promise<void> {
  const spaceSlug = text(formData.get('space_slug'));
  const title = text(formData.get('title'));
  const type = text(formData.get('type'));
  const priority = text(formData.get('priority')) || 'none';
  const effort = optional(formData.get('effort'));

  if (!title) back(formData, 'An item needs a title');
  if (!isItemType(type) || !isPriority(priority)) back(formData, 'Invalid type or priority');
  if (effort !== null && !isEffort(effort)) back(formData, 'Invalid effort');

  const supabase = await createClient();
  const { data: space } = await supabase.from('spaces').select('id').eq('slug', spaceSlug).maybeSingle();
  if (!space) fail('Space not found');

  const { data, error } = await supabase
    .from('items')
    .insert({
      space_id: space.id,
      product_id: optional(formData.get('product_id')),
      type,
      title,
      description: optional(formData.get('description')),
      priority,
      effort,
    })
    .select('id')
    .single();
  if (error || !data) back(formData, error?.message ?? 'Could not save that');

  refresh();
  redirect(`/s/${spaceSlug}/i/${data.id}`);
}

export async function updateItem(formData: FormData): Promise<void> {
  const id = text(formData.get('id'));
  const title = text(formData.get('title'));
  const type = text(formData.get('type'));
  const status = text(formData.get('status'));
  const priority = text(formData.get('priority'));
  const effort = optional(formData.get('effort'));

  if (!id) fail('Missing item');
  if (!title) back(formData, 'An item needs a title');
  if (!isItemType(type) || !isStatus(status) || !isPriority(priority)) back(formData, 'Invalid type, status or priority');
  if (effort !== null && !isEffort(effort)) back(formData, 'Invalid effort');

  const supabase = await createClient();
  const { data: current } = await supabase.from('items').select('product_id').eq('id', id).maybeSingle();
  if (!current) fail('Item not found');

  // A release belongs to one product, so changing the product clears the release.
  const productId = optional(formData.get('product_id'));
  const releaseId = productId === current.product_id ? optional(formData.get('release_id')) : null;
  if (releaseId && type === 'idea') back(formData, 'An idea cannot be in a release. Promote it first, or remove the release.');

  const { error } = await supabase
    .from('items')
    .update({
      title,
      description: optional(formData.get('description')),
      type,
      status,
      priority,
      effort,
      product_id: productId,
      release_id: releaseId,
      assignee_id: optional(formData.get('assignee_id')),
      source: optional(formData.get('source')),
    })
    .eq('id', id);
  if (error) back(formData, error.message);
  refresh();
  redirect(returnPath(formData)); // clears any earlier error from the address
}

export async function setStatus(id: string, status: string): Promise<void> {
  if (!isStatus(status)) fail('Invalid status');
  const supabase = await createClient();
  const { error } = await supabase.from('items').update({ status }).eq('id', id);
  if (error) fail(error.message);
  refresh();
}

/**
 * Applies one change to several Inbox items. Items that have left the Inbox in the meantime are skipped.
 * Returns the problem instead of redirecting, so the selection survives it.
 */
export async function bulkUpdateInbox(formData: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  const ids = formData.getAll('id').filter((v): v is string => typeof v === 'string');
  const status = optional(formData.get('status'));
  const releaseId = optional(formData.get('release_id'));
  if (status !== null && !isStatus(status)) return { ok: false, error: 'Invalid status' };
  if (ids.length > BULK_LIMIT) return { ok: false, error: `Select at most ${BULK_LIMIT} items at a time` };

  const supabase = await createClient();
  const { data: found, error: readError } = await supabase
    .from('items')
    .select('id, type, product_id')
    .in('id', ids)
    .eq('status', 'inbox');
  if (readError) return { ok: false, error: readError.message };
  const items = (found ?? []) as BulkItem[];

  let release: { id: string; product_id: string } | null = null;
  if (releaseId) {
    const { data } = await supabase.from('releases').select('id, product_id').eq('id', releaseId).maybeSingle();
    if (!data) return { ok: false, error: 'Release not found' };
    release = data as { id: string; product_id: string };
  }

  const plan = planBulk(items, { status, productId: optional(formData.get('product_id')), release });
  if (!plan.ok) return plan;

  const foundIds = items.map((i) => i.id);
  // A release belongs to one product, so items that change product leave theirs first.
  if (plan.changes.product_id && !plan.changes.release_id) {
    const { error } = await supabase
      .from('items')
      .update({ release_id: null })
      .in('id', foundIds)
      .neq('product_id', plan.changes.product_id);
    if (error) return { ok: false, error: error.message };
  }

  const { error } = await supabase.from('items').update(plan.changes).in('id', foundIds);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

/** Turns an idea into a feature (or another type) in place, so its history and comments stay with it. */
export async function promoteItem(formData: FormData): Promise<void> {
  const id = text(formData.get('id'));
  const to = text(formData.get('to'));
  if (!id || !['feature', 'modification', 'task'].includes(to)) fail('Invalid promotion');

  const supabase = await createClient();
  const { data: current } = await supabase.from('items').select('status').eq('id', id).maybeSingle();
  if (!current) fail('Item not found');

  const { error } = await supabase
    .from('items')
    .update({ type: to, status: current.status === 'inbox' ? 'triaged' : current.status })
    .eq('id', id);
  if (error) fail(error.message);
  refresh();
}

export async function addComment(formData: FormData): Promise<void> {
  const itemId = text(formData.get('item_id'));
  const body = text(formData.get('body'));
  if (!itemId || !body) return;

  const supabase = await createClient();
  const { data: item } = await supabase.from('items').select('space_id').eq('id', itemId).maybeSingle();
  if (!item) fail('Item not found');

  const { error } = await supabase
    .from('item_events')
    .insert({ item_id: itemId, space_id: item.space_id, kind: 'comment', body });
  if (error) fail(error.message);
  refresh();
}

export async function deleteItem(formData: FormData): Promise<void> {
  const id = text(formData.get('id'));
  const spaceSlug = text(formData.get('space_slug'));
  if (!id) fail('Missing item');

  const supabase = await createClient();
  const { error } = await supabase.from('items').delete().eq('id', id);
  if (error) fail(error.message);
  refresh();
  redirect(`/s/${spaceSlug}`);
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

/**
 * Saves one batch of imported items. A task that is already in the space (same source) is skipped,
 * so running an import again after a failure does not create copies.
 */
export async function importItems(
  spaceSlug: string,
  productId: string | null,
  batch: unknown[],
): Promise<{ ok: true; added: number; skipped: number } | { ok: false; error: string }> {
  const items = batch.map(toImportItem).filter((i): i is ImportItem => i !== null);
  if (items.length !== batch.length || items.length > 200) return { ok: false, error: 'Some rows could not be read' };

  const supabase = await createClient();
  const { data: space } = await supabase.from('spaces').select('id').eq('slug', spaceSlug).maybeSingle();
  if (!space) return { ok: false, error: 'Space not found' };
  if (productId) {
    const { data } = await supabase.from('products').select('id').eq('id', productId).eq('space_id', space.id).maybeSingle();
    if (!data) return { ok: false, error: 'Product not found' };
  }

  const sources = items.map((i) => i.source).filter((s): s is string => s !== null);
  const known = new Set<string>();
  // In pieces, because the list travels in the address of the request.
  for (let at = 0; at < sources.length; at += 50) {
    const { data, error } = await supabase
      .from('items')
      .select('source')
      .eq('space_id', space.id)
      .in('source', sources.slice(at, at + 50));
    if (error) return { ok: false, error: error.message };
    for (const row of (data ?? []) as { source: string }[]) known.add(row.source);
  }

  const fresh = items.filter((i) => !i.source || !known.has(i.source));
  if (fresh.length > 0) {
    const now = new Date().toISOString();
    const { error } = await supabase.from('items').insert(
      fresh.map((i) => ({ ...i, created_at: i.created_at ?? now, space_id: space.id, product_id: productId })),
    );
    if (error) return { ok: false, error: error.message };
    refresh();
  }
  return { ok: true, added: fresh.length, skipped: items.length - fresh.length };
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export async function createProduct(formData: FormData): Promise<void> {
  const spaceSlug = text(formData.get('space_slug'));
  const name = text(formData.get('name'));
  const key = text(formData.get('key')).toUpperCase();

  if (!name) back(formData, 'Give the product a name');
  if (!/^[A-Z][A-Z0-9]{1,7}$/.test(key)) back(formData, 'The key needs 2 to 8 letters or digits and must start with a letter');

  const supabase = await createClient();
  const { data: space } = await supabase.from('spaces').select('id').eq('slug', spaceSlug).maybeSingle();
  if (!space) fail('Space not found');

  const { error } = await supabase
    .from('products')
    .insert({ space_id: space.id, key, name, description: optional(formData.get('description')) });
  if (error) back(formData, error.code === '23505' ? `The key ${key} is already used in this space` : error.message);

  refresh();
  redirect(`/s/${spaceSlug}/p/${key}`);
}

/** Renames a product or changes its description. The key stays as it is, because every item reference uses it. */
export async function updateProduct(formData: FormData): Promise<void> {
  const id = text(formData.get('product_id'));
  const name = text(formData.get('name'));
  if (!id) fail('Missing product');
  if (!name) back(formData, 'Give the product a name');

  const supabase = await createClient();
  const { error } = await supabase
    .from('products')
    .update({ name, description: optional(formData.get('description')) })
    .eq('id', id);
  if (error) back(formData, error.message);
  refresh();
  redirect(returnPath(formData));
}

/**
 * Hides a product from the sidebar, the capture bar and the pickers, or brings it back. Nothing is deleted:
 * its items, releases and history stay, and the product page still opens from the sidebar's archive list.
 */
export async function setProductArchived(formData: FormData): Promise<void> {
  const id = text(formData.get('product_id'));
  const archived = text(formData.get('archived')) === 'true';
  if (!id) fail('Missing product');

  const supabase = await createClient();
  const { error } = await supabase.from('products').update({ archived }).eq('id', id);
  if (error) back(formData, error.message);
  refresh();
  redirect(returnPath(formData));
}

// ---------------------------------------------------------------------------
// Releases
// ---------------------------------------------------------------------------

export async function createRelease(formData: FormData): Promise<void> {
  const productId = text(formData.get('product_id'));
  const version = text(formData.get('version'));
  if (!productId) fail('Missing product');
  if (!version) back(formData, 'A release needs a version');

  const supabase = await createClient();
  const { error } = await supabase.from('releases').insert({
    product_id: productId,
    version,
    title: optional(formData.get('title')),
    planned_for: optional(formData.get('planned_for')),
  });
  if (error) back(formData, error.code === '23505' ? `Version ${version} already exists for this product` : error.message);
  refresh();
  redirect(returnPath(formData));
}

/**
 * Deletes a release. Its items stay, with no release, and keep their status. The history records
 * nothing for this, because the items did not change by choice.
 */
export async function deleteRelease(formData: FormData): Promise<void> {
  const releaseId = text(formData.get('release_id'));
  if (!releaseId) fail('Missing release');

  const supabase = await createClient();
  const { error } = await supabase.from('releases').delete().eq('id', releaseId);
  if (error) back(formData, error.message);
  refresh();
  redirect(returnPath(formData));
}

/** Puts an item into a release. Items that were still waiting for triage become "planned". */
export async function assignToRelease(formData: FormData): Promise<void> {
  const itemId = text(formData.get('item_id'));
  const releaseId = text(formData.get('release_id'));
  if (!itemId || !releaseId) return;

  const supabase = await createClient();
  const { data: current } = await supabase.from('items').select('status, type').eq('id', itemId).maybeSingle();
  if (!current) fail('Item not found');
  if (current.type === 'idea') back(formData, 'Ideas cannot be added to a release. Promote it first.');

  const status = current.status === 'inbox' || current.status === 'triaged' ? 'planned' : current.status;
  const { error } = await supabase.from('items').update({ release_id: releaseId, status }).eq('id', itemId);
  if (error) back(formData, error.message);
  refresh();
}

export async function removeFromRelease(formData: FormData): Promise<void> {
  const itemId = text(formData.get('item_id'));
  if (!itemId) return;

  const supabase = await createClient();
  const { error } = await supabase.from('items').update({ release_id: null }).eq('id', itemId);
  if (error) fail(error.message);
  refresh();
}

/**
 * Marks a release as shipped and closes every item in it that is still open. Both changes happen in one
 * database transaction (see 0002_release_rules.sql), so a failure cannot leave a shipped release with open items.
 */
export async function markReleased(formData: FormData): Promise<void> {
  const releaseId = text(formData.get('release_id'));
  if (!releaseId) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc('mark_release_shipped', { p_release_id: releaseId });
  if (error) back(formData, error.message);
  refresh();
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
