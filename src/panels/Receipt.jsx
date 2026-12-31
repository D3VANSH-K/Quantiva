import { fullDay } from '../lib/dates';
import { count, customerName } from '../lib/format';

export default function Receipt({ sale, shop, money }) {
  return (
    <div className="receipt">
      <h1>{shop.name}</h1>
      <p>
        Invoice {sale.number}, {fullDay(sale.date)}
      </p>
      <div className="fact">
        <span>Sold to</span>
        <span>{customerName(sale.customer)}</span>
      </div>
      {sale.lines.map((line, i) => (
        <div className="fact" key={i}>
          <span>
            {line.product}, {count(line.quantity)} × {money.exact(line.price)}
          </span>
          <span>{money.exact(line.amount)}</span>
        </div>
      ))}
      <div className="fact">
        <b>Total</b>
        <b>{money.exact(sale.total)}</b>
      </div>
      <p>Thank you.</p>
    </div>
  );
}
