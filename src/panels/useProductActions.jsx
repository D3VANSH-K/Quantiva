import { useMemo } from 'react';

import Confirm from '../components/Confirm';
import { useApp } from '../context/data';
import { useUi } from '../context/ui';
import { api } from '../lib/api';
import { count } from '../lib/format';

/** Changing a product, always with a way back. */
export function useProductActions() {
  const { refresh } = useApp();
  const { openPanel, closeAll, say } = useUi();

  return useMemo(() => {
    const attempt = async (work) => {
      try {
        return await work();
      } catch (error) {
        say(error.message);
        return null;
      }
    };

    /** `body` is { change } or { count }. */
    const changeStock = (product, body, { quiet = false } = {}) =>
      attempt(async () => {
        const updated = await api.post(`/products/${product.id}/stock`, body);
        refresh();
        const back = product.stock - updated.stock;
        if (!quiet && back) {
          const undo = () => changeStock(updated, { change: back }, { quiet: true });
          say(
            <>
              <b>
                {count(updated.stock)} {product.name}
              </b>{' '}
              in stock.
            </>,
            { label: 'Undo', run: undo },
          );
        }
        return updated;
      });

    const restore = (product) =>
      attempt(async () => {
        await api.post(`/products/${product.id}/restore`);
        refresh();
      });

    const remove = (product) =>
      openPanel({
        kind: 'confirm',
        label: `Delete ${product.name}?`,
        content: (
          <Confirm
            title={`Delete ${product.name}?`}
            text="Its past sales stay in your records."
            yes="Delete"
            onYes={() =>
              attempt(async () => {
                await api.delete(`/products/${product.id}`);
                closeAll();
                refresh();
                say(
                  <>
                    <b>{product.name}</b> deleted.
                  </>,
                  { label: 'Undo', run: () => restore(product) },
                );
              })
            }
          />
        ),
      });

    return { changeStock, remove };
  }, [refresh, openPanel, closeAll, say]);
}
