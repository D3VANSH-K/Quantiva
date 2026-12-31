import { useEffect, useRef, useState } from 'react';

import Icon from '../components/Icon';
import { MenuAction, Picker, RadioOption } from '../components/Menu';
import { LoadFailed, NothingYet, Title } from '../components/Page';
import { useClose } from '../components/Panel';
import SearchField from '../components/SearchField';
import { useApp, useData } from '../context/data';
import { useUi } from '../context/ui';
import { count, plural } from '../lib/format';
import { usePhone } from '../lib/motion';
import { useFilters } from '../lib/useFilters';
import { useFlip } from '../lib/useFlip';
import { usePanels } from '../panels/usePanels';
import { useProductActions } from '../panels/useProductActions';

const fullness = (p) => p.stock / Math.max(p.minimum, 1);
const ORDERS = [
  { value: '', text: 'Best selling first', compare: (a, b) => b.sales - a.sales },
  { value: 'stock', text: 'Lowest stock first', compare: (a, b) => fullness(a) - fullness(b) },
  { value: 'name', text: 'Name, A to Z', compare: (a, b) => a.name.localeCompare(b.name) },
  { value: 'price', text: 'Highest price first', compare: (a, b) => b.price - a.price },
];

/** The filters in the address, and the products that pass them. */
function useProductFilters(items) {
  const [params, set] = useFilters();
  const filters = {
    search: params.get('search') ?? '',
    categories: (params.get('category') ?? '').split(',').filter(Boolean).map(Number),
    low: params.has('low'),
    order: ORDERS.find((o) => o.value === (params.get('order') ?? '')) ?? ORDERS[0],
  };
  const search = filters.search.trim().toLowerCase();
  const shown = items
    .filter(
      (p) =>
        (!filters.categories.length || filters.categories.includes(p.category_id)) &&
        (!filters.low || p.low) &&
        (!search || `${p.name} ${p.sku}`.toLowerCase().includes(search)),
    )
    .sort(filters.order.compare);
  const clear = () => set({ search: '', category: '', low: '' });
  return { filters, set, shown, clear, open: params.get('open') };
}

export default function Products() {
  const { data, error } = useData('/products');
  const { isManager } = useApp();
  const phone = usePhone();
  const panels = usePanels();
  const low = data?.items.filter((p) => p.low).length;

  return (
    <div className="page">
      <Title>Products</Title>
      <div className="page-head arrive">
        <div>
          <h1 tabIndex={-1}>Products</h1>
          {data && (
            <p className="subtitle">
              {plural(data.items.length, 'product')}.{' '}
              {low > 0 ? (
                <span className="alert">
                  {count(low)} {low === 1 ? 'is' : 'are'} running low.
                </span>
              ) : (
                data.items.length > 0 && 'Nothing is running low.'
              )}
            </p>
          )}
        </div>
        {isManager && (
          <button className="btn-line" onClick={() => panels.productForm()}>
            {phone ? 'Add' : 'Add product'}
          </button>
        )}
      </div>
      {!data && error && <LoadFailed error={error} />}
      {data && (data.items.length ? <List data={data} /> : <NothingYet title="No products yet" />)}
    </div>
  );
}

function List({ data }) {
  const { filters, set, shown, clear, open } = useProductFilters(data.items);
  const { openPanel } = useUi();
  const { isManager } = useApp();
  const panels = usePanels();
  const rows = useFlip(shown.map((p) => p.id).join());
  const names = data.categories.filter((c) => filters.categories.includes(c.id));
  const used = names.length + (filters.low ? 1 : 0);

  useEffect(() => {
    if (!open) return;
    set({ open: '' });
    panels.product(Number(open));
  }, [open, set, panels]);

  let category = 'All categories';
  if (names.length === 1) category = names[0].name;
  if (names.length > 1) category = `${names.length} categories`;
  const menu = (label, content) => (event) =>
    openPanel({ kind: 'menu', label, anchor: event.currentTarget, content });

  return (
    <>
      <div className="filters arrive late-1">
        <SearchField
          placeholder="Name or SKU"
          value={filters.search}
          onChange={(search) => set({ search })}
        />
        <button
          className={`pill wide-only ${names.length ? 'changed' : ''}`}
          aria-haspopup="menu"
          onClick={menu(
            'Category',
            <CategoryMenu
              data={data}
              chosen={filters.categories}
              onDone={(ids) => set({ category: ids.join() })}
            />,
          )}
        >
          {category}
          <Icon name="down" />
        </button>
        <button
          className="pill wide-only"
          aria-haspopup="menu"
          onClick={menu(
            'Order',
            <Picker
              options={ORDERS}
              value={filters.order.value}
              onPick={(order) => set({ order })}
            />,
          )}
        >
          {filters.order.text}
          <Icon name="down" />
        </button>
        <button
          className={`pill phone-only ${used ? 'on' : ''}`}
          onClick={menu('Filter', <FilterSheet data={data} />)}
        >
          {used ? `Filter, ${used}` : 'Filter'}
        </button>
        <button
          className={`pill wide-only push ${filters.low ? 'on' : ''}`}
          aria-pressed={filters.low}
          onClick={() => set({ low: filters.low ? '' : '1' })}
        >
          Running low
        </button>
      </div>
      <div className="arrive late-2">
        <div className="row product-row product-row-head wide-only">
          <span>Product</span>
          <span>Category</span>
          <span className="right">Price</span>
          <span className="right">In stock</span>
        </div>
        <ul ref={rows}>
          {shown.map((product) => (
            <ProductRow key={product.id} product={product} />
          ))}
        </ul>
        {!shown.length && (
          <div className="nothing">
            <h2>{filters.search ? `Nothing called "${filters.search}"` : 'Nothing matches'}</h2>
            <p className="quiet">
              {filters.search && isManager
                ? 'Check the spelling, or add it as a new product.'
                : 'Try fewer filters.'}
            </p>
            {filters.search && isManager ? (
              <button
                className="btn-line"
                onClick={() => panels.productForm(undefined, filters.search)}
              >
                Add &ldquo;{filters.search}&rdquo;
              </button>
            ) : (
              <button className="btn-line" onClick={clear}>
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function ProductRow({ product }) {
  const { money } = useApp();
  const { openPanel } = useUi();
  const panels = usePanels();
  const openMenu = (event) => {
    event.stopPropagation();
    openPanel({
      kind: 'menu',
      label: `Options for ${product.name}`,
      anchor: event.currentTarget,
      content: <ProductMenu id={product.id} />,
    });
  };
  return (
    <li
      className="row product-row clickable"
      data-id={product.id}
      onClick={() => panels.product(product.id)}
    >
      <span>
        <button className="name">{product.name}</button>
        <small className="phone-only">{money.exact(product.price)}</small>
      </span>
      <span className="quiet wide-only">{product.category}</span>
      <span className="right wide-only">{money.exact(product.price)}</span>
      <span className="right">
        <StockNumber product={product} />
      </span>
      <button
        className="more-btn wide-only"
        aria-label={`Options for ${product.name}`}
        aria-haspopup="menu"
        onClick={openMenu}
      >
        <Icon name="more" />
      </button>
    </li>
  );
}

/** The number lights up for a moment after it changes. */
function StockNumber({ product }) {
  const first = useRef(product.stock);
  return (
    <span
      key={product.stock}
      className={`${product.low ? 'alert' : 'name'} ${product.stock === first.current ? '' : 'flash'}`}
    >
      {count(product.stock)}
      {product.low && (
        <>
          <span className="wide-only">, running low</span>
          <small className="phone-only low-note">running low</small>
        </>
      )}
    </span>
  );
}

function ProductMenu({ id }) {
  const { data } = useData('/products');
  const { data: details } = useData(`/products/${id}`);
  const { isManager } = useApp();
  const panels = usePanels();
  const { changeStock, remove } = useProductActions();
  const product = data?.items.find((p) => p.id === id);
  if (!product) return null;
  const step = (change) => changeStock(product, { change }, { quiet: true });

  return (
    <div className="product-menu">
      <div className="line-up product-menu-stock">
        <span className="quiet grow">In stock</span>
        <span className="stepper">
          <button
            className="round-btn small"
            aria-label="One less"
            disabled={!product.stock}
            onClick={() => step(-1)}
          >
            <Icon name="minus" />
          </button>
          <b aria-live="polite">{count(product.stock)}</b>
          <button className="round-btn small" aria-label="One more" onClick={() => step(1)}>
            <Icon name="plus" />
          </button>
        </span>
      </div>
      <hr />
      <MenuAction icon="sell" onClick={() => panels.newSale(id)}>
        Sell this
      </MenuAction>
      {product.low && details ? (
        <MenuAction icon="box" onClick={() => changeStock(product, { change: details.reorder })}>
          Add {count(details.reorder)} to stock
        </MenuAction>
      ) : (
        <MenuAction icon="box" onClick={() => panels.product(id)}>
          Add stock
        </MenuAction>
      )}
      {isManager && (
        <>
          <MenuAction icon="edit" onClick={() => panels.productForm(product)}>
            Edit
          </MenuAction>
          <hr />
          <div className="alert">
            <MenuAction icon="trash" onClick={() => remove(product)}>
              Delete
            </MenuAction>
          </div>
        </>
      )}
    </div>
  );
}

function CategoryMenu({ data, chosen, onDone }) {
  const close = useClose();
  const [ids, setIds] = useState(chosen);
  const showing = data.items.filter((p) => !ids.length || ids.includes(p.category_id)).length;
  return (
    <div className="category-menu">
      {data.categories.map((category) => (
        <button
          key={category.id}
          className="option"
          role="menuitemcheckbox"
          aria-checked={ids.includes(category.id)}
          onClick={() => setIds(toggled(ids, category.id))}
        >
          <span className="check">
            <Icon name="tick" />
          </span>
          <span>{category.name}</span>
          <span className="hint">{count(category.products)}</span>
        </button>
      ))}
      <hr />
      <div className="line-up menu-foot">
        <button className="quiet text-btn grow" onClick={() => setIds([])}>
          Clear
        </button>
        <button
          className="btn-main"
          onClick={() => {
            onDone(ids);
            close();
          }}
        >
          Show {plural(showing, 'product')}
        </button>
      </div>
    </div>
  );
}

const toggled = (list, item) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

/** On a phone all filters sit in one sheet, and the list behind it follows along. */
function FilterSheet({ data }) {
  const close = useClose();
  const { filters, set, shown, clear } = useProductFilters(data.items);
  return (
    <div className="filter-sheet">
      <div className="line-up">
        <h2 className="grow">Filter</h2>
        <button className="quiet link-btn" onClick={clear}>
          Clear
        </button>
      </div>
      <p className="group-title">Category</p>
      <div className="chips">
        {data.categories.map((category) => (
          <button
            key={category.id}
            className={`pill ${filters.categories.includes(category.id) ? 'on' : ''}`}
            aria-pressed={filters.categories.includes(category.id)}
            onClick={() => set({ category: toggled(filters.categories, category.id).join() })}
          >
            {category.name}
          </button>
        ))}
      </div>
      <p className="group-title">Stock</p>
      <div className="chips">
        <button
          className={`pill ${filters.low ? 'on' : ''}`}
          aria-pressed={filters.low}
          onClick={() => set({ low: filters.low ? '' : '1' })}
        >
          Running low
        </button>
      </div>
      <p className="group-title">Order</p>
      {ORDERS.map((order) => (
        <RadioOption
          key={order.value}
          option={order}
          chosen={order === filters.order}
          onClick={() => set({ order: order.value })}
        />
      ))}
      <button className="btn-main btn-big" onClick={() => close()}>
        Show {plural(shown.length, 'product')}
      </button>
    </div>
  );
}
