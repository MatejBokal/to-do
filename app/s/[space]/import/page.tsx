import ImportForm from '@/components/ImportForm';
import { getContext } from '@/lib/data';

export const metadata = { title: 'Import' };

export default async function ImportPage({ params }: { params: Promise<{ space: string }> }) {
  const { space } = await params;
  const ctx = await getContext(space);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Import</h1>
          <p className="muted">
            Bring tasks into {ctx.space.name} from a ClickUp CSV export or another CSV file. Nothing is saved until you
            have seen the preview.
          </p>
        </div>
      </header>

      <ImportForm
        spaceSlug={ctx.space.slug}
        products={ctx.products.filter((p) => !p.archived).map((p) => ({ id: p.id, key: p.key, name: p.name }))}
      />
    </>
  );
}
