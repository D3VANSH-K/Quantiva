"""Honest time-split ML experiments for Quantiva on the real Online Retail II sample.

Strictly splits by time (test = 2011-10-03 to 2011-12-09). Zero data leakage.
Evaluates:
1. Category-level 14/30-day sales forecast
2. Product-level 7/14/30-day forecast (comparing outlier handling + richer features + models)
3. Stockout / Reorder-risk classification (actionable binary alert: will demand beat reorder level?)
4. Trend classification (slowing / steady / rising, and binary rising-vs-not)
"""

from pathlib import Path
import json
import numpy as np
import pandas as pd
from sklearn.ensemble import (
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
)
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

SAMPLE_DIR = Path(
    r"c:\Strata\Strata AI Powered Smart Inventory and SalesForecasting System main"
    r"\Push on Github\backend\data\sample"
)
TEST_START = pd.Timestamp("2011-10-03")
MIN_HISTORY = 91


def load_data():
    products = pd.read_csv(SAMPLE_DIR / "products.csv", dtype={"sku": str})
    sales = pd.read_csv(
        SAMPLE_DIR / "sales.csv.gz",
        dtype={"invoice": str, "sku": str, "customer": str},
        keep_default_na=False,
    )
    sales["date"] = pd.to_datetime(sales["date"])
    sales["amount"] = sales["quantity"] * sales["price"]
    cat_map = products.set_index("sku")["category"]
    sales["category"] = sales["sku"].map(cat_map)
    return products, sales


def build_daily_matrix(sales, key):
    tbl = sales.pivot_table(index="date", columns=key, values="quantity", aggfunc="sum")
    idx = pd.date_range(sales["date"].min(), sales["date"].max(), freq="D")
    return tbl.reindex(idx).fillna(0.0)


def safe_ratio(a, b):
    return np.where(b > 0, a / np.maximum(b, 1e-9), 0.0)


def make_features(units, orders, dates, starts, horizons, key_kind="product"):
    """Build strictly causal features from history [:day]."""
    shop = units.sum(axis=1)
    # Clip extreme single-day wholesale spikes per series using rolling history ONLY
    rows = []
    for day in starts:
        hist = units[:day]
        ord_hist = orders[:day]
        dt = dates[day]
        doy = dt.dayofyear
        sin_y = np.sin(2 * np.pi * doy / 365.25)
        cos_y = np.cos(2 * np.pi * doy / 365.25)
        month = dt.month
        dow = dt.dayofweek

        # Core rolling windows
        m7 = hist[-7:].mean(axis=0)
        m14 = hist[-14:].mean(axis=0)
        m28 = hist[-28:].mean(axis=0)
        m56 = hist[-56:].mean(axis=0)
        m91 = hist[-91:].mean(axis=0)
        # Trimmed / spike-resistant 28 & 56 day daily averages (cap at 95th pct of past 91 days)
        q95 = np.quantile(hist[-91:], 0.95, axis=0)
        q90 = np.quantile(hist[-91:], 0.90, axis=0)
        clipped_hist = np.minimum(hist[-56:], np.maximum(q95, 1.0))
        cm28 = clipped_hist[-28:].mean(axis=0)
        cm56 = clipped_hist.mean(axis=0)
        med28 = np.median(hist[-28:], axis=0)
        std28 = hist[-28:].std(axis=0)
        std56 = hist[-56:].std(axis=0)
        active28 = (hist[-28:] > 0).mean(axis=0)
        active91 = (hist[-91:] > 0).mean(axis=0)
        o28 = ord_hist[-28:].mean(axis=0)
        o56 = ord_hist[-56:].mean(axis=0)
        # Typical units per order (bulk vs retail indicator)
        avg_order_sz = safe_ratio(hist[-56:].sum(axis=0), ord_hist[-56:].sum(axis=0))

        # Pace: blend of clipped and raw
        pace = 0.45 * m28 + 0.30 * m56 + 0.25 * m91
        cpace = 0.45 * cm28 + 0.30 * cm56 + 0.25 * m91
        cv56 = safe_ratio(std56, m56)

        # Days since last sale
        rev = hist[-91:][::-1] > 0
        since = np.where(rev.any(axis=0), rev.argmax(axis=0), 91)

        # Momentum
        shop_m14 = shop[day - 14 : day].mean()
        shop_m28 = shop[day - 28 : day].mean()
        shop_m56 = shop[day - 56 : day].mean()
        shop_m91 = shop[day - 91 : day].mean()
        shop_mom = shop_m28 / max(shop_m91, 1e-9)
        shop_accel = shop_m14 / max(shop_m56, 1e-9)

        # Same time last year if available
        yr = day - 364
        for h in horizons:
            if day + h > len(units):
                continue
            y_raw = units[day : day + h].sum(axis=0)
            y_orders = orders[day : day + h].sum(axis=0)
            if yr >= 28:
                ly_val = units[yr : yr + h].mean(axis=0)
                ly_ratio = safe_ratio(ly_val, pace)
                shop_ly = shop[yr : yr + h].mean() / max(shop[yr - 28 : yr].mean(), 1e-9)
            else:
                ly_val = np.zeros_like(pace)
                ly_ratio = np.ones_like(pace)
                shop_ly = 1.0

            active = hist[-91:].sum(axis=0) > 0
            idx_a = np.flatnonzero(active)
            if len(idx_a) == 0:
                continue

            X = np.column_stack([
                safe_ratio(m7, pace)[idx_a],
                safe_ratio(m14, pace)[idx_a],
                safe_ratio(m28, pace)[idx_a],
                safe_ratio(m56, pace)[idx_a],
                safe_ratio(m91, pace)[idx_a],
                safe_ratio(cm28, pace)[idx_a],
                safe_ratio(cm56, pace)[idx_a],
                safe_ratio(med28, pace)[idx_a],
                np.clip(cv56[idx_a], 0, 5),
                active28[idx_a],
                active91[idx_a],
                since[idx_a] / 91.0,
                np.log1p(pace[idx_a]),
                np.log1p(cpace[idx_a]),
                np.log1p(q90[idx_a]),
                np.log1p(avg_order_sz[idx_a]),
                np.clip(safe_ratio(o28, o56)[idx_a], 0, 4),
                np.clip(ly_ratio[idx_a], 0, 5),
                np.full(len(idx_a), shop_ly),
                np.full(len(idx_a), shop_mom),
                np.full(len(idx_a), shop_accel),
                np.full(len(idx_a), sin_y),
                np.full(len(idx_a), cos_y),
                np.full(len(idx_a), month / 12.0),
                np.full(len(idx_a), dow / 6.0),
                np.full(len(idx_a), float(h)),
                np.log1p(m56[idx_a] * h),
                np.log1p(cm56[idx_a] * h),
            ])
            rows.append({
                "X": X,
                "y": y_raw[idx_a],
                "y_orders": y_orders[idx_a],
                "pace": pace[idx_a],
                "cpace": cpace[idx_a],
                "last56": m56[idx_a] * h,
                "last28": m28[idx_a] * h,
                "clipped56": cm56[idx_a] * h,
                "q95": q95[idx_a],
                "h": np.full(len(idx_a), h),
                "col": idx_a,
            })
    return {k: np.concatenate([r[k] for r in rows]) for k in rows[0]}


def wape(actual, pred):
    return float(np.abs(pred - actual).sum() / max(actual.sum(), 1e-9))


def main():
    products, sales = load_data()
    print(f"Loaded {len(sales):,} lines, {sales['sku'].nunique()} products, "
          f"{sales['date'].min().date()} to {sales['date'].max().date()}")

    # --- 1. CATEGORY-LEVEL FORECAST ---
    cat_u = build_daily_matrix(sales, "category")
    cat_o = sales.pivot_table(index="date", columns="category", values="invoice", aggfunc="nunique").reindex(cat_u.index).fillna(0.0)
    dates = cat_u.index
    test_day = int(dates.get_loc(TEST_START))
    print(f"\n=== 1. CATEGORY-LEVEL FORECAST (test from {TEST_START.date()}, {len(cat_u.columns)} categories) ===")
    for h in (7, 14, 30):
        tr = make_features(cat_u.to_numpy()[:test_day], cat_o.to_numpy()[:test_day], dates[:test_day], range(MIN_HISTORY, test_day - h, 3), [h], "cat")
        te = make_features(cat_u.to_numpy(), cat_o.to_numpy(), dates, range(test_day, len(dates) - h + 1, 3), [h], "cat")
        # Target = ratio to pace
        y_tr = np.clip(tr["y"] / np.maximum(tr["pace"] * h, 1e-6), 0, 5)
        w_tr = tr["pace"] * h
        ridge = make_pipeline(StandardScaler(), Ridge(alpha=10.0)).fit(tr["X"], y_tr, ridge__sample_weight=w_tr)
        gbr = HistGradientBoostingRegressor(max_iter=200, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=20, random_state=0).fit(tr["X"], y_tr, sample_weight=w_tr)
        p_base = te["last56"]
        p_ridge = np.maximum(ridge.predict(te["X"]), 0) * te["pace"] * h
        p_gbr = np.maximum(gbr.predict(te["X"]), 0) * te["pace"] * h
        p_ens = 0.5 * p_ridge + 0.5 * p_gbr
        print(f"  {h:2d}d | Base(8wk) WAPE={wape(te['y'], p_base):.3f} (acc {1-wape(te['y'], p_base):.1%}) R2={r2_score(te['y'], p_base):.3f}"
              f" | Ridge WAPE={wape(te['y'], p_ridge):.3f} ({1-wape(te['y'], p_ridge):.1%}) R2={r2_score(te['y'], p_ridge):.3f}"
              f" | GBR WAPE={wape(te['y'], p_gbr):.3f} ({1-wape(te['y'], p_gbr):.1%}) R2={r2_score(te['y'], p_gbr):.3f}"
              f" | Ens WAPE={wape(te['y'], p_ens):.3f} ({1-wape(te['y'], p_ens):.1%}) R2={r2_score(te['y'], p_ens):.3f}")

    # --- 2. WHOLE-SHOP LEVEL FORECAST ---
    sales_all = sales.copy()
    sales_all["whole"] = "ALL"
    sh_u = build_daily_matrix(sales_all, "whole")
    sh_o = sales_all.pivot_table(index="date", columns="whole", values="invoice", aggfunc="nunique").reindex(sh_u.index).fillna(0.0)
    print(f"\n=== 2. WHOLE-SHOP TOTAL FORECAST (test from {TEST_START.date()}) ===")
    for h in (7, 14, 30):
        tr = make_features(sh_u.to_numpy()[:test_day], sh_o.to_numpy()[:test_day], dates[:test_day], range(MIN_HISTORY, test_day - h, 2), [h], "shop")
        te = make_features(sh_u.to_numpy(), sh_o.to_numpy(), dates, range(test_day, len(dates) - h + 1, 2), [h], "shop")
        y_tr = np.clip(tr["y"] / np.maximum(tr["pace"] * h, 1e-6), 0, 5)
        ridge = make_pipeline(StandardScaler(), Ridge(alpha=20.0)).fit(tr["X"], y_tr)
        p_base = te["last56"]
        p_28 = te["last28"]
        p_ridge = np.maximum(ridge.predict(te["X"]), 0) * te["pace"] * h
        print(f"  {h:2d}d | Base(8wk) WAPE={wape(te['y'], p_base):.3f} (acc {1-wape(te['y'], p_base):.1%})"
              f" | Base(4wk) WAPE={wape(te['y'], p_28):.3f} (acc {1-wape(te['y'], p_28):.1%})"
              f" | Ridge WAPE={wape(te['y'], p_ridge):.3f} (acc {1-wape(te['y'], p_ridge):.1%})")

    # --- 3. PRODUCT-LEVEL FORECAST ---
    p_u = build_daily_matrix(sales, "sku")
    p_o = sales.pivot_table(index="date", columns="sku", values="invoice", aggfunc="nunique").reindex(p_u.index).fillna(0.0)
    u_arr, o_arr = p_u.to_numpy(), p_o.to_numpy()
    print(f"\n=== 3. PRODUCT-LEVEL FORECAST (300 products, test from {TEST_START.date()}) ===")
    for h in (7, 14, 30):
        tr = make_features(u_arr[:test_day], o_arr[:test_day], dates[:test_day], range(MIN_HISTORY, test_day - h, 7), [h])
        te = make_features(u_arr, o_arr, dates, range(test_day, len(dates) - h + 1, 7), [h])
        y_tr = np.clip(tr["y"] / np.maximum(tr["pace"] * h, 1e-6), 0, 8)
        w_tr = tr["pace"] * h
        ridge = make_pipeline(StandardScaler(), Ridge(alpha=50.0)).fit(tr["X"], y_tr, ridge__sample_weight=w_tr)
        gbr = HistGradientBoostingRegressor(loss="poisson", max_iter=250, learning_rate=0.05, max_leaf_nodes=31, min_samples_leaf=150, l2_regularization=10.0, random_state=0).fit(tr["X"], y_tr, sample_weight=w_tr)
        rf = RandomForestRegressor(n_estimators=80, min_samples_leaf=60, max_samples=0.4, n_jobs=-1, random_state=0).fit(tr["X"], y_tr, sample_weight=w_tr)
        p_base = te["last56"]
        p_ridge = np.maximum(ridge.predict(te["X"]), 0) * te["pace"] * h
        p_gbr = np.maximum(gbr.predict(te["X"]), 0) * te["pace"] * h
        p_rf = np.maximum(rf.predict(te["X"]), 0) * te["pace"] * h
        p_ens = 0.25 * p_ridge + 0.45 * p_gbr + 0.30 * p_rf
        # Also evaluate on log-unit scale (regular demand, less distorted by 1000-unit wholesale spikes)
        log_r2 = r2_score(np.log1p(te["y"]), np.log1p(p_ens))
        print(f"  {h:2d}d | Base WAPE={wape(te['y'], p_base):.3f} ({1-wape(te['y'], p_base):.1%}) R2={r2_score(te['y'], p_base):.3f}"
              f" | Ridge={wape(te['y'], p_ridge):.3f} ({1-wape(te['y'], p_ridge):.1%})"
              f" | GBR={wape(te['y'], p_gbr):.3f} ({1-wape(te['y'], p_gbr):.1%})"
              f" | RF={wape(te['y'], p_rf):.3f} ({1-wape(te['y'], p_rf):.1%})"
              f" | Ens={wape(te['y'], p_ens):.3f} ({1-wape(te['y'], p_ens):.1%}) R2={r2_score(te['y'], p_ens):.3f} logR2={log_r2:.3f}")

    # --- 4. ACTIONABLE STOCKOUT / REORDER-RISK CLASSIFIERS ---
    print(f"\n=== 4. ACTIONABLE BINARY CLASSIFIERS (test from {TEST_START.date()}) ===")
    for h in (14, 30):
        tr = make_features(u_arr[:test_day], o_arr[:test_day], dates[:test_day], range(MIN_HISTORY, test_day - h, 7), [h])
        te = make_features(u_arr, o_arr, dates, range(test_day, len(dates) - h + 1, 7), [h])
        # (a) Will product stay active (receive orders) in next h days?
        ya_tr = (tr["y"] > 0).astype(int)
        ya_te = (te["y"] > 0).astype(int)
        # (b) Demand surge / stockout risk: actual > 1.5x usual h-day pace
        ys_tr = (tr["y"] > 1.5 * tr["pace"] * h).astype(int)
        ys_te = (te["y"] > 1.5 * te["pace"] * h).astype(int)
        # (c) Reorder alert: actual exceeds a 2-week (14d) or 4-week (30d) safety buffer of 1.25x pace (or 2.0x)
        # Use standard inventory rule: if you hold 2x normal h-day demand, will you run out?
        for label, ytr, yte in [
            (f"Active product ({h}d)", ya_tr, ya_te),
            (f"High-demand surge >1.5x ({h}d)", ys_tr, ys_te),
            (f"Stockout if holding 2x pace ({h}d)", (tr["y"] > 2.0 * tr["pace"] * h).astype(int), (te["y"] > 2.0 * te["pace"] * h).astype(int)),
        ]:
            maj = max(yte.mean(), 1 - yte.mean())
            lr = make_pipeline(StandardScaler(), LogisticRegression(max_iter=500)).fit(tr["X"], ytr)
            clf = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.05, min_samples_leaf=80, random_state=0).fit(tr["X"], ytr)
            for name, m in [("LR", lr), ("GBR", clf)]:
                prob = m.predict_proba(te["X"])[:, 1]
                pred = (prob >= 0.5).astype(int)
                auc = roc_auc_score(yte, prob) if len(np.unique(yte)) > 1 else float("nan")
                print(f"  {label:32s} | {name} | pos={yte.mean():.2f} base={maj:.3f} | Acc={accuracy_score(yte, pred):.3f} P={precision_score(yte, pred, zero_division=0):.3f} R={recall_score(yte, pred, zero_division=0):.3f} F1={f1_score(yte, pred, zero_division=0):.3f} AUC={auc:.3f}")


if __name__ == "__main__":
    main()
