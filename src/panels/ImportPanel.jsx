import { useEffect, useState } from 'react';

import { Drawer, Fact, Field, SelectField } from '../components/Drawer';
import { Picker } from '../components/Menu';
import { useApp } from '../context/data';
import { useUi } from '../context/ui';
import { api } from '../lib/api';
import { fullDay } from '../lib/dates';
import { count, moneyIn, plural } from '../lib/format';
import { CurrencyField } from './ShopForm';

/** Shows what a file would do before anything is saved. */
export default function ImportPanel({ file }) {
  const { shop, shops, chooseShop } = useApp();
  const { openPanel, closeAll, say } = useUi();
  // The sample shop stops in 2011, so people's own files start in a shop of their own.
  const [intoNew, setIntoNew] = useState(shop.is_sample);
  const [name, setName] = useState(shops.length > 1 ? '' : 'My shop');
  const [currency, setCurrency] = useState('INR');
  const [wrong, setWrong] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null); // { check } or { error }

  useEffect(() => {
    let wanted = true;
    api.upload(`/shops/import/check?new_shop=${intoNew}`, file).then(
      (check) => wanted && setResult({ check }),
      (error) => wanted && setResult({ error }),
    );
    return () => {
      wanted = false;
    };
  }, [file, intoNew]);

  const save = async () => {
    if (intoNew && !name.trim()) {
      setWrong('The new shop needs a name.');
      return;
    }
    setSaving(true);
    let created = null;
    try {
      if (intoNew) created = await api.post('/shops', { name, currency });
      const target = created?.id ?? shop.id;
      const saved = await api.upload('/shops/import', file, { shop: target });
      closeAll();
      chooseShop(target);
      say(summary(saved));
    } catch (error) {
      if (created) await api.delete(`/shops/${created.id}`).catch(() => {});
      setWrong(error.message);
      setSaving(false);
    }
  };

  const check = result?.check;
  return (
    <Drawer
      title="Import a file"
      foot={
        check?.rows > 0 && (
          <button className="btn-main btn-big" disabled={saving} onClick={save}>
            {saving ? 'Bringing it in...' : `Import ${plural(check.rows, 'row')}`}
          </button>
        )
      }
    >
      <p className="import-file">{file.name}</p>
      {!result && <p className="quiet">Reading it...</p>}
      {result?.error && <p className="alert">{result.error.message}</p>}
      {check && (
        <>
          <Preview check={check} money={moneyIn(intoNew ? currency : shop.currency)} />
          <SelectField
            label="Put it in"
            value={intoNew ? 'A new shop' : shop.name}
            onOpen={(anchor) =>
              openPanel({
                kind: 'menu',
                label: 'Put it in',
                anchor,
                content: (
                  <Picker
                    value={intoNew}
                    onPick={setIntoNew}
                    options={[
                      { value: false, text: shop.name },
                      { value: true, text: 'A new shop' },
                    ]}
                  />
                ),
              })
            }
          />
          {intoNew && (
            <>
              <Field
                label="Name of the new shop"
                maxLength={80}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setWrong('');
                }}
              />
              <CurrencyField value={currency} onChange={setCurrency} />
            </>
          )}
          {wrong && (
            <p className="alert import-error" role="alert">
              {wrong}
            </p>
          )}
        </>
      )}
    </Drawer>
  );
}

function Preview({ check, money }) {
  const products = check.kind === 'products';
  return (
    <>
      <p className="import-kind">
        {products ? 'This is a list of products.' : 'These are sales.'}
        {!products && ' Your stock stays as it is, because these were sold in the past.'}
      </p>
      <Fact name={products ? 'Products' : 'Rows'}>{count(check.rows)}</Fact>
      <Fact name="New products">{count(check.new_products)}</Fact>
      {products && <Fact name="Updated">{count(check.updated_products)}</Fact>}
      {!products && check.new_products > 0 && (
        <p className="quiet import-stock">
          New products start with no stock. Import a list of products to fill it in.
        </p>
      )}
      {check.first_day && (
        <>
          <Fact name="From">{fullDay(check.first_day)}</Fact>
          <Fact name="To">{fullDay(check.last_day)}</Fact>
          <Fact name="Total">{money.rough(check.total)}</Fact>
        </>
      )}
      {check.skipped > 0 && (
        <div className="import-problems">
          <p className="alert">{plural(check.skipped, 'row')} can&rsquo;t be used.</p>
          {check.problems.map((problem) => (
            <p className="quiet" key={problem}>
              {problem}
            </p>
          ))}
        </div>
      )}
    </>
  );
}

function summary({ kind, added, updated, already_here: here }) {
  if (kind === 'products') {
    return (
      <>
        <b>{plural(added, 'product')} added</b>, {count(updated)} updated.
      </>
    );
  }
  return (
    <>
      <b>{plural(added, 'sale')} added.</b>
      {here > 0 && ` ${count(here)} were already here.`}
    </>
  );
}
