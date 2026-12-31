import { useState } from 'react';

import { Drawer, Field } from '../components/Drawer';
import Icon from '../components/Icon';
import { Finder } from '../components/Menu';
import { useApp, useData } from '../context/data';
import { useUi } from '../context/ui';
import { api } from '../lib/api';
import { count, plural, typedNumber } from '../lib/format';
import { usePanels } from './usePanels';

const isCount = (n) => Number.isInteger(n) && n >= 0;

function mistakes(form, numbers, isNew) {
  const wrong = {};
  if (!form.name.trim()) wrong.name = 'It needs a name.';
  if (!form.category) wrong.category = 'Which category is it in?';
  if (!(numbers.price > 0)) wrong.price = 'What do you sell it for?';
  if (form.cost.trim() && !(numbers.cost >= 0)) wrong.cost = 'That is not a price.';
  if (isNew && !isCount(numbers.stock)) wrong.stock = 'How many do you have?';
  if (!isCount(numbers.minimum)) wrong.minimum = 'When should we warn you?';
  return wrong;
}

/** Add a product, or edit one. */
export default function ProductForm({ product, startName = '' }) {
  const { money, refresh } = useApp();
  const { closeAll, say, openPanel } = useUi();
  const panels = usePanels();
  const { data } = useData('/products');
  const [wrong, setWrong] = useState({});
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: product?.name ?? startName,
    category: product?.category ?? '',
    price: String(product?.price ?? ''),
    cost: String(product?.cost ?? ''),
    stock: '',
    minimum: String(product?.minimum ?? 5),
    supplier: product?.supplier ?? '',
  });

  const numbers = {
    price: typedNumber(form.price),
    cost: typedNumber(form.cost),
    stock: typedNumber(form.stock),
    minimum: typedNumber(form.minimum),
  };
  const set = (name, value) => {
    setForm((old) => ({ ...old, [name]: value }));
    setWrong((old) => ({ ...old, [name]: '' }));
  };
  const field = (name, label, extra) => (
    <Field
      name={name}
      label={label}
      value={form[name]}
      error={wrong[name]}
      onChange={(event) => set(name, event.target.value)}
      {...extra}
    />
  );
  const number = { inputMode: 'decimal' };

  const save = async (event) => {
    event.preventDefault();
    const found = mistakes(form, numbers, !product);
    setWrong(found);
    if (Object.keys(found).length) {
      event.currentTarget.elements[Object.keys(found)[0]]?.focus();
      return;
    }
    const body = {
      name: form.name.trim(),
      category: form.category,
      price: numbers.price,
      cost: form.cost.trim() ? numbers.cost : null,
      minimum: numbers.minimum,
      supplier: form.supplier.trim(),
    };
    setSaving(true);
    try {
      const saved = product
        ? await api.put(`/products/${product.id}`, body)
        : await api.post('/products', { ...body, stock: numbers.stock });
      closeAll();
      refresh();
      say(
        <>
          <b>{saved.name}</b> {product ? 'saved.' : 'added.'}
        </>,
        product ? undefined : { label: 'See it', run: () => panels.product(saved.id) },
      );
    } catch (error) {
      setSaving(false);
      if (error.status === 409) setWrong({ name: error.message });
      else say(error.message);
    }
  };

  const chooseCategory = (event) =>
    openPanel({
      kind: 'menu',
      label: 'Category',
      anchor: event.currentTarget,
      content: (
        <Finder
          placeholder="Find or type a category"
          options={(data?.categories ?? []).map((c) => ({
            text: c.name,
            hint: plural(c.products, 'product'),
          }))}
          onPick={(option) => set('category', option.text)}
          onCreate={(name) => set('category', name.slice(0, 60))}
        />
      ),
    });

  return (
    <Drawer
      title={product ? 'Edit product' : 'Add product'}
      onSubmit={save}
      foot={
        <button className="btn-main btn-big" disabled={saving}>
          {product ? 'Save' : 'Add product'}
        </button>
      }
    >
      <div className="form-grid">
        {field('name', 'Name', {
          className: 'whole-row',
          maxLength: 160,
          'data-autofocus': product ? undefined : true,
        })}
        <div className={`field whole-row ${wrong.category ? 'invalid' : ''}`}>
          <span>Category</span>
          <button
            type="button"
            name="category"
            className="select select-plain"
            aria-haspopup="menu"
            onClick={chooseCategory}
          >
            <span className={form.category ? '' : 'select-empty'}>
              {form.category || 'Pick one'}
            </span>
            <Icon name="down" />
          </button>
          {wrong.category && <em>{wrong.category}</em>}
        </div>
        {field('price', `You sell it for, ${money.sign}`, number)}
        {field('cost', `It costs you, ${money.sign}`, number)}
        <Earning price={numbers.price} cost={numbers.cost} money={money} />
        {!product && field('stock', 'In stock now', number)}
        {field('minimum', 'Minimum', { ...number, className: product ? 'whole-row' : '' })}
        <p className="form-note quiet">
          {numbers.minimum > 0
            ? `It counts as running low when it drops to ${count(numbers.minimum)}.`
            : 'Without a minimum you never get a warning.'}
        </p>
        {field('supplier', 'Supplier', { className: 'whole-row', maxLength: 120 })}
      </div>
    </Drawer>
  );
}

function Earning({ price, cost, money }) {
  let text = null;
  if (price > 0 && cost >= 0) {
    if (price > cost) {
      text = (
        <>
          You make <b>{money.exact(price - cost)}</b> on each one.
        </>
      );
    } else if (price === cost) text = 'You make nothing on these.';
    else text = <span className="alert">You lose {money.exact(cost - price)} on each one.</span>;
  }
  return <p className="earning">{text}</p>;
}
