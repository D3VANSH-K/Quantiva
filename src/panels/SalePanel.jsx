import Confirm from '../components/Confirm';
import { Drawer } from '../components/Drawer';
import Icon from '../components/Icon';
import { LoadFailed } from '../components/Page';
import { useApp, useData } from '../context/data';
import { useUi } from '../context/ui';
import { api } from '../lib/api';
import { longDay } from '../lib/dates';
import { count, customerName, plural } from '../lib/format';
import Receipt from './Receipt';
import { usePanels } from './usePanels';

export default function SalePanel({ id }) {
  const { data: sale, error } = useData(`/sales/${id}`);
  const { money, shop, refresh } = useApp();
  const { openPanel, closeAll, print, say } = useUi();
  const panels = usePanels();

  if (!sale) return <Drawer title="Sale">{error && <LoadFailed error={error} />}</Drawer>;

  const undoSale = () =>
    openPanel({
      kind: 'confirm',
      label: 'Delete this sale?',
      content: (
        <Confirm
          title="Delete this mistaken sale?"
          text={`This removes invoice ${sale.number} and adds the sold items back to stock. Only you can delete it, within 15 minutes of recording.`}
          yes="Delete sale"
          no="Keep it"
          onYes={async () => {
            try {
              await api.delete(`/sales/${sale.id}`);
              closeAll();
              refresh();
              say(`Invoice ${sale.number} deleted and stock restored.`);
            } catch (err) {
              say(err.message);
            }
          }}
        />
      ),
    });

  const single = sale.lines.length === 1;
  return (
    <Drawer
      title={single ? sale.product : plural(sale.lines.length, 'product')}
      foot={
        <div style={{ display: 'grid', gap: 10 }}>
          <button
            className="btn-main btn-big"
            onClick={() => print(<Receipt sale={sale} shop={shop} money={money} />)}
          >
            Print receipt
          </button>
          {sale.can_delete && (
            <button className="btn-line btn-line-danger btn-big" onClick={undoSale}>
              Delete sale ({sale.delete_minutes_left} min left)
            </button>
          )}
        </div>
      }
    >
      <p className="sale-intro quiet">
        Sold to {customerName(sale.customer)} on {longDay(sale.date)}. Invoice {sale.number}
        {sale.recorded_by && `, recorded by ${sale.recorded_by}`}.
      </p>
      {sale.lines.map((line, i) => (
        <button
          key={i}
          className="fact fact-link"
          disabled={!line.product_id}
          onClick={() => panels.product(line.product_id)}
        >
          <span>
            {line.product}
            <small className={line.unusual ? 'alert' : ''}>
              {line.unusual ?? `${count(line.quantity)} at ${money.exact(line.price)}`}
              {line.unusual && ` This was ${count(line.quantity)}, at ${money.exact(line.price)}.`}
            </small>
          </span>
          <span className="fact-value">{money.exact(line.amount)}</span>
        </button>
      ))}
      <div className="total-line">
        <span className="bold">Total</span>
        <b>{money.exact(sale.total)}</b>
      </div>
      {sale.profit !== null && (
        <p className="quiet right">
          {sale.profit >= 0
            ? `${shop.is_sample ? 'about ' : ''}${money.exact(sale.profit)} of it is profit`
            : `sold for ${money.exact(-sale.profit)} less than it cost`}
        </p>
      )}
      {!sale.unusual && (
        <p className="sale-check">
          <Icon name="tick" />
          Nothing unusual about this one.
        </p>
      )}
    </Drawer>
  );
}
