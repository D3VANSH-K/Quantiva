"""Convert Strata's real sample shop files into one compact browser-friendly JSON file."""

import gzip
import json
from pathlib import Path
import pandas as pd

SAMPLE_DIR = Path(
    r"c:\Strata\Strata AI Powered Smart Inventory and SalesForecasting System main"
    r"\Push on Github\backend\data\sample"
)
OUT = Path(r"C:\Quantiva\public\sample\sample.json")
OUT.parent.mkdir(parents=True, exist_ok=True)


def main():
    products = pd.read_csv(SAMPLE_DIR / "products.csv", dtype={"sku": str})
    lines = pd.read_csv(
        SAMPLE_DIR / "sales.csv.gz",
        dtype={"invoice": str, "sku": str, "customer": str},
        keep_default_na=False,
    )
    lines["amount"] = (lines["quantity"] * lines["price"]).round(2)

    # Order categories by total sales (biggest first -> style 0..5)
    cat_of = products.set_index("sku")["category"]
    cat_sales = lines.groupby(lines["sku"].map(cat_of))["amount"].sum().sort_values(ascending=False)
    categories = [
        {"id": i + 1, "name": name, "style": min(i, 5)}
        for i, name in enumerate(cat_sales.index.tolist())
    ]
    cat_id = {c["name"]: c["id"] for c in categories}

    # Usual median qty/price per sku for anomaly detection
    usual = lines.groupby("sku")[["quantity", "price"]].median()

    sku_to_pid = {}
    prod_list = []
    for i, row in enumerate(products.itertuples(index=False), start=1):
        sku_to_pid[row.sku] = i
        prod_list.append([
            i,
            row.sku,
            row.name,
            cat_id[row.category],
            round(float(row.price), 2),
            round(float(row.cost), 2),
            int(row.stock),
            int(row.minimum),
            round(float(usual.at[row.sku, "quantity"]), 2),
            round(float(usual.at[row.sku, "price"]), 4),
        ])

    # Compact dictionaries for dates and customers
    all_dates = sorted(lines["date"].unique().tolist())
    date_idx = {d: i for i, d in enumerate(all_dates)}
    all_customers = sorted(c for c in lines["customer"].unique().tolist() if c)
    cust_idx = {c: i + 1 for i, c in enumerate(all_customers)}  # 0 = walk-in

    # Group lines by invoice -> [number, dateIdx, custIdx, [[prodId, qty, price], ...]]
    invoices = {}
    for row in lines.itertuples(index=False):
        inv = invoices.get(row.invoice)
        if inv is None:
            inv = [row.invoice, date_idx[row.date], cust_idx.get(row.customer, 0), []]
            invoices[row.invoice] = inv
        inv[3].append([sku_to_pid[row.sku], int(row.quantity), round(float(row.price), 4)])

    sales_list = list(invoices.values())
    sales_list.sort(key=lambda s: (s[1], s[0]))

    payload = {
        "name": "Demo shop",
        "currency": "GBP",
        "clock": max(all_dates),
        "categories": categories,
        "dates": all_dates,
        "customers": all_customers,
        "products": prod_list,
        "sales": sales_list,
    }
    text = json.dumps(payload, separators=(",", ":"))
    OUT.write_text(text, encoding="utf-8")
    gz_size = len(gzip.compress(text.encode("utf-8"), compresslevel=6))
    print(f"Products: {len(prod_list)}, Sales: {len(sales_list)}, Lines: {len(lines)}")
    print(f"Raw JSON: {len(text)/1024/1024:.2f} MB | Gzipped (wire size): {gz_size/1024:.0f} KB")


if __name__ == "__main__":
    main()
