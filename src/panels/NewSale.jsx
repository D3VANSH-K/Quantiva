import { useState } from 'react';

import { Drawer, SelectField } from '../components/Drawer';
import Icon from '../components/Icon';
import { CustomerFinder, Finder, Picker } from '../components/Menu';
import RollingNumber from '../components/RollingNumber';
import { useApp, useData } from '../context/data';
import { useUi } from '../context/ui';
import { api } from '../lib/api';
import { fullDay } from '../lib/dates';
import { clamp, count } from '../lib/format';
import Receipt from './Receipt';
import StockColumn from './StockColumn';
import { usePanels } from './usePanels';

const DISCOUNTS = [0, 5, 10, 15, 20];

export default function NewSale({ startId }) {
  const { shop, money, refresh, isManager } = useApp();
  const { openPanel, closeAll, say, print } = useUi();
  const panels = usePanels();
  const { data } = useData('/products');
  const products = data?.items ?? [];

  const [productId, setProductId] = useState(startId);
  const [quantity, setQuantity] = useState(1);
  const [customer, setCustomer] = useState('');
  const [discount, setDiscount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [sold, setSold] = useState(null); // the product as it was when it was sold

  const product = sold ?? products.find((p) => p.id === productId);
  const none = product?.stock === 0;
  const full = product && !none ? product.price * quantity : 0;
  const total = Math.round(full * (100 - discount)) / 100;
  const change = (next) => setQuantity(clamp(next || 1, 1, product.stock));
  const menu = (label, content) => (anchor) => openPanel({ kind: 'menu', label, anchor, content });

  const record = async () => {
    setSaving(true);
    try {
      const body = { product_id: product.id, quantity, customer, discount };
      const sale = await api.post('/sales', body);
      setSold(product);
      // Let the slab lift off before the panel leaves.
      setTimeout(() => {
        closeAll();
        refresh();
        say(
          <>
            <b>Sold for {money.exact(sale.total)}.</b> {count(sale.left)} left.
          </>,
          {
            label: 'Receipt',
            run: () => print(<Receipt sale={sale} shop={shop} money={money} />),
          },
        );
      }, 340);
    } catch (error) {
      setSaving(false);
      refresh(); // someone else may have sold some in the meantime
      say(error.message);
    }
  };

  return (
    <>
      <StockColumn product={product} quantity={quantity} lifted={Boolean(sold)} />
      <Drawer
        title="New sale"
        foot={
          <>
            <p className="quiet">Total</p>
            <div className="grand-total">
              <RollingNumber value={total} format={money.exact} />
            </div>
            <button
              className="btn-main btn-big"
              disabled={!product || none || saving}
              onClick={record}
            >
              Record sale
            </button>
          </>
        }
      >
        {shop.is_sample && (
          <p className="quiet">
            The sample shop stops on {fullDay(shop.today)}, so this goes in on that day.
          </p>
        )}
        <SelectField
          label="Product"
          value={product?.name}
          hint={product && money.exact(product.price)}
          placeholder="Pick a product"
          onOpen={menu(
            'Product',
            <Finder
              placeholder="Find a product"
              options={products.map((p) => ({
                key: p.id,
                id: p.id,
                text: p.name,
                note: p.stock ? `${count(p.stock)} in stock` : 'None left',
                hint: money.exact(p.price),
              }))}
              onPick={(option) => {
                setProductId(option.id);
                setQuantity(1);
              }}
              empty={(text) => (
                <div className="finder-empty">
                  <p className="bold">{text ? `No "${text}" here yet` : 'No products yet'}</p>
                  <p className="quiet">
                    {isManager ? 'Check the spelling, or add it.' : 'Check the spelling.'}
                  </p>
                  {isManager && (
                    <button
                      className="btn-line"
                      onClick={() => panels.productForm(undefined, text)}
                    >
                      Add {text ? `"${text}"` : 'a product'}
                    </button>
                  )}
                </div>
              )}
            />,
          )}
        />
        <p className="label">How many</p>
        <div className="how-many">
          <button
            className="round-btn"
            aria-label="One less"
            disabled={!product || quantity <= 1}
            onClick={() => change(quantity - 1)}
          >
            <Icon name="minus" />
          </button>
          <input
            className="quantity"
            inputMode="numeric"
            aria-label="Quantity"
            disabled={!product || none}
            value={quantity}
            style={{ width: `${Math.max(2, String(quantity).length + 0.6) * 0.6}em` }}
            onFocus={(event) => event.target.select()}
            onChange={(event) => change(parseInt(event.target.value, 10))}
          />
          <button
            className="round-btn"
            aria-label="One more"
            disabled={!product || quantity >= product.stock}
            onClick={() => change(quantity + 1)}
          >
            <Icon name="plus" />
          </button>
          {product && (
            <span className="quiet how-many-left">
              {none
                ? 'None left to sell'
                : `${count(product.stock)} now, ${count(product.stock - quantity)} after`}
            </span>
          )}
        </div>
        <SelectField
          label="Customer"
          value={customer}
          placeholder="Walk-in"
          onOpen={menu('Customer', <CustomerFinder onPick={setCustomer} />)}
        />
        <SelectField
          label="Discount"
          value={discount ? `${discount}%` : ''}
          hint={discount && product ? `${money.exact(full - total)} off` : ''}
          placeholder="None"
          onOpen={menu(
            'Discount',
            <Picker
              value={discount}
              onPick={setDiscount}
              options={DISCOUNTS.map((value) => ({
                value,
                text: value ? `${value}%` : 'None',
                hint: value && full ? `${money.exact((full * value) / 100)} off` : '',
              }))}
            />,
          )}
        />
      </Drawer>
    </>
  );
}
