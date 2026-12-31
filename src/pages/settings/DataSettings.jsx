import { useRef, useState } from 'react';

import Confirm from '../../components/Confirm';
import { Field } from '../../components/Drawer';
import Icon from '../../components/Icon';
import { MiniGround } from '../../components/Layer';
import { MenuAction, Picker } from '../../components/Menu';
import { useApp, useData } from '../../context/data';
import { useUi } from '../../context/ui';
import { api } from '../../lib/api';
import { fullDay, monthAndYear } from '../../lib/dates';
import { saveFile, toCsv } from '../../lib/files';
import { count, plural } from '../../lib/format';
import ImportPanel from '../../panels/ImportPanel';
import JoinShopDrawer from '../../panels/JoinShopDrawer';
import ShopForm from '../../panels/ShopForm';
import { Setting, SettingsPage } from './SettingsPage';

const EXAMPLES = {
  products: [
    ['name', 'category', 'price', 'cost', 'stock', 'minimum', 'supplier'],
    ['Desk lamp', 'Lights', 1499, 900, 24, 6, 'Bright House'],
    ['Notebook, A5', 'Paper', 120, 60, 200, 50, ''],
  ],
  sales: [
    ['date', 'invoice', 'product', 'quantity', 'price', 'customer'],
    ['2026-12-01', '1001', 'Desk lamp', 1, 1499, 'Asha'],
    ['2026-12-01', '1001', 'Notebook, A5', 3, 120, 'Asha'],
    ['2026-12-02', '1002', 'Notebook, A5', 1, 120, ''],
  ],
};

export default function DataSettings() {
  return (
    <SettingsPage title="Data">
      <Setting title="In use now" note="Everything you see in Quantiva comes from here.">
        <CurrentShop />
      </Setting>
      <Setting title="Save points" note="Lock in a snapshot of your shop and restore it anytime.">
        <SavePoints />
      </Setting>
      <Setting title="Bring in a file" note="CSV file with your products or past sales.">
        <DropZone />
      </Setting>
      <Setting
        title="Sample & cleanup"
        note="Remove the demo shop, bring it back, or delete this shop."
      >
        <StartOver />
      </Setting>
    </SettingsPage>
  );
}

function CurrentShop() {
  const { shop, shops, chooseShop, syncNow, syncing } = useApp();
  const { data } = useData('/overview');
  const { openPanel, say } = useUi();
  const newShop = () => openPanel({ kind: 'drawer', label: 'New shop', content: <ShopForm /> });
  const joinShop = () =>
    openPanel({ kind: 'drawer', label: 'Join a shop', content: <JoinShopDrawer /> });
  const choose = (id) => {
    if (id === shop.id) return;
    chooseShop(id);
    say(
      <>
        Now showing <b>{shops.find((s) => s.id === id).name}</b>.
      </>,
    );
  };

  return (
    <div className="card">
      <div className="shop-card">
        <div className="line-up wraps">
          <span className="grow shop-name">{shop.name}</span>
          {shop.drive_connected && (
            <button
              className="btn-line"
              disabled={syncing}
              onClick={async () => {
                try {
                  const res = await syncNow();
                  say(res?.added ? `Synced ${res.added} new update(s).` : 'Up to date with Drive.');
                } catch (e) {
                  say(e.message);
                }
              }}
            >
              {syncing ? 'Syncing…' : 'Sync Drive'}
            </button>
          )}
          <button
            className="pill"
            aria-haspopup="menu"
            onClick={(event) =>
              openPanel({
                kind: 'menu',
                label: 'Which shop',
                anchor: event.currentTarget,
                content: (
                  <Picker
                    value={shop.id}
                    onPick={choose}
                    options={shops.map((s) => ({
                      value: s.id,
                      text: s.name,
                      note: `${plural(s.products, 'product')}, ${plural(s.sales, 'sale')}`,
                    }))}
                  >
                    <hr />
                    <MenuAction icon="plus" onClick={newShop}>
                      Start a new shop
                    </MenuAction>
                    <MenuAction icon="team" onClick={joinShop}>
                      Join another owner&rsquo;s shop
                    </MenuAction>
                  </Picker>
                ),
              })
            }
          >
            Change
            <Icon name="down" />
          </button>
        </div>
        <div className="shop-numbers">
          <span>
            <b>{count(shop.products)}</b> products
          </span>
          <span>
            <b>{count(shop.sales)}</b> sales
          </span>
          {shop.first_sale && (
            <span>
              <b>{monthAndYear(shop.first_sale)}</b> to {monthAndYear(shop.last_sale)}
            </span>
          )}
          {shop.conflicts > 0 && (
            <span className="alert">{plural(shop.conflicts, 'sync conflict')}</span>
          )}
        </div>
        {shop.is_sample && (
          <p className="quiet shop-source">
            Real retail sales history up to {fullDay(shop.today)}. Stock counts and buying costs are
            estimated so profit and low-stock views work out of the box.
          </p>
        )}
      </div>
      <MiniGround data={data} width={760} height={70} fill={0.62} />
    </div>
  );
}

function SavePoints() {
  const { refresh } = useApp();
  const { data: list = [] } = useData('/shops/savepoints');
  const { openPanel, say } = useUi();
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);

  const create = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/shops/savepoints', { label: label.trim() || 'Manual save point' });
      setLabel('');
      refresh();
      say('Save point created.');
    } catch (err) {
      say(err.message);
    }
    setSaving(false);
  };

  const restore = (cp) =>
    openPanel({
      kind: 'confirm',
      label: 'Restore save point?',
      content: (
        <Confirm
          title={`Restore "${cp.label}"?`}
          text="A safety save point of your current shop is created automatically before restoring, so you can undo this too."
          yes="Restore"
          no="Cancel"
          onYes={async () => {
            try {
              await api.post(`/shops/savepoints/${cp.id}/restore`);
              refresh();
              say(`Restored "${cp.label}".`);
            } catch (err) {
              say(err.message);
            }
          }}
        />
      ),
    });

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <form onSubmit={create} className="line-up wraps">
        <div className="grow">
          <Field
            label="Label"
            placeholder="e.g. Before monthly restock"
            maxLength={80}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>
        <button className="btn-main" disabled={saving} style={{ alignSelf: 'end' }}>
          {saving ? 'Saving…' : 'Create save point'}
        </button>
      </form>
      {list.length > 0 ? (
        <div>
          {list.map((cp) => (
            <div key={cp.id} className="fact" style={{ gap: 12 }}>
              <span style={{ minWidth: 0 }}>
                <span className="name">{cp.label}</span>
                {cp.auto && <span className="quiet"> (auto)</span>}
                <br />
                <span className="quiet" style={{ fontSize: 14 }}>
                  {cp.createdAt.slice(0, 16).replace('T', ' ')} ·{' '}
                  {plural(cp.productsCount, 'product')}, {plural(cp.salesCount, 'sale')}
                </span>
              </span>
              <span className="line-up" style={{ gap: 10 }}>
                <button
                  className="btn-line"
                  style={{ height: 36, fontSize: 14 }}
                  onClick={() => restore(cp)}
                >
                  Restore
                </button>
                <button
                  className="quiet link-btn"
                  style={{ fontSize: 14 }}
                  onClick={async () => {
                    await api.delete(`/shops/savepoints/${cp.id}`);
                    refresh();
                  }}
                >
                  Delete
                </button>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="quiet">No save points yet. Create one before big imports or stock counts.</p>
      )}
    </div>
  );
}

function DropZone() {
  const { openPanel, say } = useUi();
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const check = (file) => {
    if (!file) return;
    openPanel({ kind: 'drawer', label: 'Import a file', content: <ImportPanel file={file} /> });
  };
  const example = (kind) => {
    saveFile(`${kind}-example.csv`, toCsv(EXAMPLES[kind]));
    say(
      <>
        <b>{kind}-example.csv</b> saved.
      </>,
    );
  };

  return (
    <div
      className={`drop-zone line-up ${over ? 'over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        check(e.dataTransfer.files[0]);
      }}
    >
      <span className="grow">
        <span className="drop-title">Drop a CSV file here</span>
        <br />
        <span className="quiet">
          Need a template? Download{' '}
          <button className="underlined" onClick={() => example('products')}>
            products
          </button>{' '}
          or{' '}
          <button className="underlined" onClick={() => example('sales')}>
            sales
          </button>
          .
        </span>
      </span>
      <button className="btn-main" onClick={() => input.current.click()}>
        Choose a file
      </button>
      <input
        ref={input}
        type="file"
        accept=".csv,.txt,.tsv"
        aria-label="File to import"
        hidden
        onChange={(e) => {
          check(e.target.files[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}

function StartOver() {
  const { shop, shops, refresh, chooseShop } = useApp();
  const { openPanel, say } = useUi();
  const hasSample = shops.some((s) => s.is_sample);

  const ask = (title, text, yes, work, message) =>
    openPanel({
      kind: 'confirm',
      label: title,
      content: (
        <Confirm
          title={title}
          text={text}
          yes={yes}
          no="Keep it"
          onYes={async () => {
            try {
              await work();
              say(message);
            } catch (err) {
              say(err.message);
            }
          }}
        />
      ),
    });

  return (
    <>
      <div className="line-up wraps start-over">
        <span className="grow">
          {hasSample
            ? 'Reset the demo shop to its original data.'
            : 'Bring back the demo shop to test features safely.'}
        </span>
        <button
          className="btn-line"
          onClick={() =>
            ask(
              hasSample ? 'Reset the demo shop?' : 'Add the demo shop?',
              'Your own shops are not touched.',
              hasSample ? 'Reset it' : 'Add demo shop',
              async () => {
                const sample = await api.post('/shops/sample');
                chooseShop(sample.id);
              },
              'Demo shop ready.',
            )
          }
        >
          {hasSample ? 'Reset demo shop' : 'Restore demo shop'}
        </button>
      </div>
      {hasSample && (
        <div className="line-up wraps start-over">
          <span className="grow">Remove the demo shop from your workspace.</span>
          <button
            className="btn-line btn-line-danger"
            onClick={() =>
              ask(
                'Remove demo shop?',
                'You can always bring it back later from Settings → Data or during setup.',
                'Remove demo',
                async () => {
                  await api.delete('/shops/sample');
                  refresh();
                },
                'Demo shop removed.',
              )
            }
          >
            Remove demo shop
          </button>
        </div>
      )}
      {!shop.is_sample && shops.length > 1 && (
        <div className="line-up wraps start-over">
          <span className="grow">Deletes {shop.name} from this device.</span>
          <button
            className="btn-line btn-line-danger"
            onClick={() =>
              ask(
                `Delete ${shop.name}?`,
                `Its ${plural(shop.products, 'product')} and ${plural(shop.sales, 'sale')} will be removed from this device.`,
                'Delete it',
                async () => {
                  await api.delete(`/shops/${shop.id}`);
                  refresh();
                },
                <>
                  <b>{shop.name}</b> deleted.
                </>,
              )
            }
          >
            Delete this shop
          </button>
        </div>
      )}
    </>
  );
}
