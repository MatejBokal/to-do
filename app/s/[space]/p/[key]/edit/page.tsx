import Link from 'next/link';
import { notFound } from 'next/navigation';
import { setProductArchived, updateProduct } from '@/lib/actions';
import { getContext } from '@/lib/data';

export const metadata = { title: 'Edit product' };

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ space: string; key: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { space: slug, key } = await params;
  const query = await searchParams;
  const error = Array.isArray(query.error) ? query.error[0] : query.error;

  const ctx = await getContext(slug);
  const base = `/s/${ctx.space.slug}`;
  const product = ctx.products.find((p) => p.key === key.toUpperCase());
  if (!product) notFound();

  const productPath = `${base}/p/${product.key}`;
  const editPath = `${productPath}/edit`;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>
            <span className="key key--lg">{product.key}</span>
            {product.name}
          </h1>
          {product.archived ? <p className="muted">This product is archived.</p> : null}
        </div>
        <nav className="tabs" aria-label="Product views">
          <Link href={productPath}>Items</Link>
          <Link href={`${productPath}/releases`}>Releases</Link>
          <Link href={editPath} aria-current="page">
            Edit
          </Link>
        </nav>
      </header>

      {error ? (
        <p className="notice notice--error" role="alert" style={{ marginBottom: 14 }}>
          {error}
        </p>
      ) : null}

      <form action={updateProduct} className="card stack" style={{ maxWidth: 520 }}>
        <input type="hidden" name="product_id" value={product.id} />
        <input type="hidden" name="return_to" value={productPath} />
        <label className="field">
          <span className="field__label">Name</span>
          <input className="input" name="name" required defaultValue={product.name} />
        </label>
        <label className="field">
          <span className="field__label">Key</span>
          <input className="input input--mono" value={product.key} disabled readOnly />
          <span className="field__hint">
            The key cannot change, because every item reference such as {product.key}-12 is built from it.
          </span>
        </label>
        <label className="field">
          <span className="field__label">Description</span>
          <textarea className="input" name="description" rows={3} defaultValue={product.description ?? ''} placeholder="Optional" />
        </label>
        <div>
          <button className="btn btn--primary" type="submit">
            Save changes
          </button>
        </div>
      </form>

      <form action={setProductArchived} className="card stack" style={{ maxWidth: 520, marginTop: 18 }}>
        <input type="hidden" name="product_id" value={product.id} />
        <input type="hidden" name="archived" value={product.archived ? 'false' : 'true'} />
        <input type="hidden" name="return_to" value={product.archived ? productPath : base} />
        <p className="muted small">
          {product.archived
            ? 'Restoring puts the product back in the sidebar, the capture bar and the item pickers.'
            : 'Archiving hides the product from the sidebar, the capture bar and the item pickers. Its items, releases and history stay, and you can restore it any time.'}
        </p>
        <div>
          <button className="btn" type="submit">
            {product.archived ? 'Restore product' : 'Archive product'}
          </button>
        </div>
      </form>
    </>
  );
}
