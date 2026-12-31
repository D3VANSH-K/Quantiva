import { useState } from 'react';

import { Drawer, Field, SelectField } from '../components/Drawer';
import { Picker } from '../components/Menu';
import { useApp } from '../context/data';
import { useUi } from '../context/ui';
import { api } from '../lib/api';
import { CURRENCIES } from '../lib/format';

export function CurrencyField({ value, onChange }) {
  const { openPanel } = useUi();
  const text = (code) => `${CURRENCIES[code].name}, ${CURRENCIES[code].sign}`;
  return (
    <SelectField
      label="Currency"
      value={text(value)}
      onOpen={(anchor) =>
        openPanel({
          kind: 'menu',
          label: 'Currency',
          anchor,
          content: (
            <Picker
              value={value}
              onPick={onChange}
              options={Object.keys(CURRENCIES).map((code) => ({ value: code, text: text(code) }))}
            />
          ),
        })
      }
    />
  );
}

export default function ShopForm() {
  const { chooseShop } = useApp();
  const { closeAll, say } = useUi();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [wrong, setWrong] = useState('');

  const save = async (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setWrong('It needs a name.');
      return;
    }
    try {
      const shop = await api.post('/shops', { name, currency });
      closeAll();
      chooseShop(shop.id);
      say(
        <>
          <b>{shop.name}</b> is ready. Add products or import a file.
        </>,
      );
    } catch (error) {
      setWrong(error.message);
    }
  };

  return (
    <Drawer
      title="New shop"
      onSubmit={save}
      foot={<button className="btn-main btn-big">Start the shop</button>}
    >
      <Field
        label="Name"
        data-autofocus
        maxLength={80}
        value={name}
        error={wrong}
        onChange={(event) => {
          setName(event.target.value);
          setWrong('');
        }}
      />
      <CurrencyField value={currency} onChange={setCurrency} />
    </Drawer>
  );
}
