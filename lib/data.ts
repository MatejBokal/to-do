import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Member, Product, Space } from '@/lib/types';

/** Supabase returns loosely typed rows here, so every query result goes through this to get a real type. */
export function rows<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

export const PAGE_SIZE = 1000; // Supabase returns at most 1000 rows per request by default
export const FETCH_CAP = 5000;

/**
 * Reads every row a query matches, one page at a time, up to `cap`. `page(from, to)` must run the same
 * query, in a stable order, for that inclusive row range. `truncated` is true when more rows exist than were read.
 */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error?: { message: string } | null }>,
  cap: number = FETCH_CAP,
  pageSize: number = PAGE_SIZE,
): Promise<{ rows: T[]; truncated: boolean }> {
  const all: T[] = [];
  while (all.length < cap) {
    const size = Math.min(pageSize, cap - all.length);
    const { data, error } = await page(all.length, all.length + size - 1);
    if (error) throw new Error(error.message);
    const batch = rows<T>(data);
    all.push(...batch);
    if (batch.length < size) return { rows: all, truncated: false };
  }
  // The cap was reached exactly; one more row tells us whether anything was left out.
  const { data } = await page(all.length, all.length);
  return { rows: all, truncated: rows<T>(data).length > 0 };
}

/**
 * Everything a page inside a space needs: who is signed in, which spaces they have,
 * the current space, its products and its members. Cached per request, so the layout
 * and the page share one set of queries.
 */
export const getContext = cache(async (slug: string) => {
  const supabase = await createClient();
  const spacesQuery = () => supabase.from('spaces').select('id, name, slug, kind').order('created_at');

  // Who is signed in and which spaces they can see do not depend on each other.
  const [{ data: auth }, spacesResult] = await Promise.all([supabase.auth.getUser(), spacesQuery()]);
  const user = auth.user;
  if (!user) redirect('/login');

  let spaces = rows<Space>(spacesResult.data);
  if (spaces.length === 0) {
    // First sign-in: create the Work and Personal spaces.
    await supabase.rpc('ensure_default_spaces');
    // The abort signal stops Next from answering this GET with the identical, empty one made a moment ago.
    spaces = rows<Space>((await spacesQuery().abortSignal(new AbortController().signal)).data);
  }

  const space = spaces.find((s) => s.slug === slug);
  if (!space) notFound();

  // Products and members both need only the space. Each member comes with their profile in the same request.
  const [productsResult, membersResult] = await Promise.all([
    supabase.from('products').select('*').eq('space_id', space.id).order('name'),
    supabase.from('space_members').select('user_id, role, profiles(email, display_name)').eq('space_id', space.id),
  ]);
  const products = rows<Product>(productsResult.data);

  type Profile = { email: string | null; display_name: string | null };
  const members: Member[] = rows<{ user_id: string; role: string; profiles: Profile | Profile[] | null }>(membersResult.data).map(
    (m) => {
      const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
      return { user_id: m.user_id, role: m.role, name: profile?.display_name || profile?.email || 'Unknown' };
    },
  );

  return { supabase, user, spaces, space, products, members };
});
