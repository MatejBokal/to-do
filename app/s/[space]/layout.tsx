import CaptureBar from '@/components/CaptureBar';
import Sidebar from '@/components/Sidebar';
import { getContext } from '@/lib/data';

export default async function SpaceLayout({
  children,
  modal,
  params,
}: {
  children: React.ReactNode;
  modal: React.ReactNode;
  params: Promise<{ space: string }>;
}) {
  const { space: slug } = await params;
  const ctx = await getContext(slug);

  const { count } = await ctx.supabase
    .from('items')
    .select('id', { count: 'exact', head: true })
    .eq('space_id', ctx.space.id)
    .eq('status', 'inbox');

  return (
    <div className="shell">
      <Sidebar
        spaces={ctx.spaces}
        space={ctx.space}
        products={ctx.products}
        inboxCount={count ?? 0}
        email={ctx.user.email ?? ''}
      />
      <div className="main">
        <CaptureBar
          spaceSlug={ctx.space.slug}
          products={ctx.products.filter((p) => !p.archived).map((p) => ({ key: p.key, name: p.name }))}
        />
        <div className="content">{children}</div>
        {modal}
      </div>
    </div>
  );
}
