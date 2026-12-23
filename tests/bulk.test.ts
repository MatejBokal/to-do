import { describe, expect, it } from 'vitest';
import { planBulk, type BulkChoice, type BulkItem } from '../lib/bulk';

const item = (over: Partial<BulkItem> = {}): BulkItem => ({ id: 'i', type: 'bug', product_id: null, ...over });
const none: BulkChoice = { status: null, productId: null, release: null };
const release = { id: 'r1', product_id: 'p1' };

describe('planBulk', () => {
  it('needs a selection and a change', () => {
    expect(planBulk([], { ...none, status: 'done' }).ok).toBe(false);
    expect(planBulk([item()], none).ok).toBe(false);
  });

  it('changes only what was chosen', () => {
    expect(planBulk([item()], { ...none, status: 'triaged' })).toEqual({ ok: true, changes: { status: 'triaged' } });
    expect(planBulk([item()], { ...none, productId: 'p1' })).toEqual({ ok: true, changes: { product_id: 'p1' } });
  });

  it('files unsorted items under the release product and plans them', () => {
    expect(planBulk([item(), item({ product_id: 'p1' })], { ...none, release })).toEqual({
      ok: true,
      changes: { release_id: 'r1', product_id: 'p1', status: 'planned' },
    });
  });

  it('keeps a chosen status when adding to a release', () => {
    const plan = planBulk([item()], { ...none, release, status: 'in_progress' });
    expect(plan.ok && plan.changes.status).toBe('in_progress');
  });

  it('refuses ideas, other products and a mismatched product in a release', () => {
    expect(planBulk([item({ type: 'idea' })], { ...none, release }).ok).toBe(false);
    expect(planBulk([item({ product_id: 'p2' })], { ...none, release }).ok).toBe(false);
    expect(planBulk([item()], { ...none, release, productId: 'p2' }).ok).toBe(false);
  });
});
