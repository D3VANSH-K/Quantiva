import { useMemo } from 'react';

import { useUi } from '../context/ui';
import NewSale from './NewSale';
import ProductForm from './ProductForm';
import ProductPanel from './ProductPanel';
import SalePanel from './SalePanel';
import SearchPanel from './SearchPanel';

/** The panels that open from more than one place. */
export function usePanels() {
  const { openPanel } = useUi();
  return useMemo(
    () => ({
      search: () => openPanel({ kind: 'search', label: 'Search', content: <SearchPanel /> }),
      product: (id) =>
        openPanel({ kind: 'drawer', label: 'Product', content: <ProductPanel id={id} /> }),
      sale: (id) => openPanel({ kind: 'drawer', label: 'Sale', content: <SalePanel id={id} /> }),
      productForm: (product, name) =>
        openPanel({
          kind: 'drawer',
          label: product ? 'Edit product' : 'Add product',
          content: <ProductForm product={product} startName={name} />,
        }),
      newSale: (productId) =>
        openPanel({
          kind: 'drawer',
          className: 'sale-drawer',
          label: 'New sale',
          content: <NewSale startId={productId} />,
        }),
    }),
    [openPanel],
  );
}
