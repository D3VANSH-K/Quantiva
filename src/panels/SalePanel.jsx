import { Drawer } from '../components/Drawer';
import Icon from '../components/Icon';
import { LoadFailed } from '../components/Page';
import { useApp, useData } from '../context/data';
import { useUi } from '../context/ui';
import { longDay } from '../lib/dates';
import { count, customerName, plural } from '../lib/format';
import Receipt from './Receipt';
import { usePanels } from './usePanels';

export default function SalePanel({ id }) {
  const { data: sale, error } = useData(`/sales/${id}`);
  const { money, shop } = useApp();
  const { print } = useUi();
  const panels = usePanels();

  if (!sale) return <Drawer title="Sale">{error && <LoadFailed error={error} />}</Drawer>;

  const single = sale.lines.length === 1;
  return (
    <Drawer
      title={single ? sale.product : plural(sale.lines.length, 'product')}
      foot={
        <button
          className="btn-main btn-big"
          onClick={() => print(<Receipt sale={sale} shop={shop} money={money} />)}
        >
          Print receipt
        </button>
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
