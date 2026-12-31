"""Second ML benchmark: clean, non-overfitting models suitable for in-browser inference.

Strictly causal time split (test = 2011-10-03 to 2011-12-09).
Also compares directly against the existing Strata forecast.joblib on the exact same rows!
"""

import os
os.environ["LOKY_MAX_CPU_COUNT"] = "1"

from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import HuberRegressor, Ridge
from sklearn.metrics import r2_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
import sys

SAMPLE_DIR = Path(
    r"c:\Strata\Strata AI Powered Smart Inventory and SalesForecasting System main"
    r"\Push on Github\backend\data\sample"
)
STRATA_BACKEND = Path(
    r"c:\Strata\Strata AI Powered Smart Inventory and SalesForecasting System main"
    r"\Push on Github\backend"
)
sys.path.insert(0, str(STRATA_BACKEND))
from app.forecasting.features import build_features, usual_pace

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
    sales["category"] = sales["sku"].map(products.set_index("sku")["category"])
    return products, sales


def daily_mat(sales, key, value="quantity"):
    tbl = sales.pivot_table(index="date", columns=key, values=value, aggfunc="sum")
    idx = pd.date_range(sales["date"].min(), sales["date"].max(), freq="D")
    return tbl.reindex(idx).fillna(0.0)


def wape(actual, pred):
    return float(np.abs(pred - actual).sum() / max(actual.sum(), 1e-9))


def ewma_daily(hist, alpha):
    """Causal exponential weighted mean along axis=0."""
    n = len(hist)
    weights = (1 - alpha) ** np.arange(n - 1, -1, -1)
    weights = weights / weights.sum()
    return (hist * weights[:, None]).sum(axis=0)


def eval_level(name, mat, test_day, horizons):
    print(f"\n=== {name} ({mat.shape[1]} series, test {TEST_START.date()} to 2011-12-09) ===")
    arr = mat.to_numpy()
    dates = mat.index
    for h in horizons:
        starts = list(range(test_day, len(arr) - h + 1, 1))
        actuals = np.stack([arr[d : d + h].sum(axis=0) for d in starts])
        # Simple 8wk avg
        p_8w = np.stack([arr[d - 56 : d].mean(axis=0) * h for d in starts])
        # 4wk avg
        p_4w = np.stack([arr[d - 28 : d].mean(axis=0) * h for d in starts])
        # EWMA with alpha tuned on PAST ONLY (pre-test validation)
        val_start = max(MIN_HISTORY, test_day - 70)
        val_starts = list(range(val_start, test_day - h + 1, 2))
        val_act = np.stack([arr[d : d + h].sum(axis=0) for d in val_starts])
        best_a, best_w = 0.05, 9e9
        for a in (0.02, 0.03, 0.05, 0.07, 0.10, 0.15):
            vp = np.stack([ewma_daily(arr[d - 91 : d], a) * h for d in val_starts])
            sc = wape(val_act, vp)
            if sc < best_w:
                best_w, best_a = sc, a
        p_ewma = np.stack([ewma_daily(arr[d - 91 : d], best_a) * h for d in starts])

        # Seasonal lift: blend EWMA with same-period-last-year ratio (only if history >= 364+28)
        lifts = []
        for d in starts:
            hist = arr[:d]
            yr = d - 364
            base = ewma_daily(hist[-91:], best_a)
            if yr >= 28:
                # whole-series total last year lift (shrink 50% toward 1.0 to stay conservative)
                tot_yr = arr[yr : yr + h].sum()
                tot_pre = arr[max(0, yr - 56) : yr].mean() * h
                raw_lift = np.clip(tot_yr / max(tot_pre, 1e-6), 0.7, 1.8)
                lift = 1.0 + 0.35 * (raw_lift - 1.0)
            else:
                lift = 1.0
            lifts.append(base * lift * h)
        p_seas = np.stack(lifts)

        # Clipped/robust EWMA + seasonal (caps freak days > 98th pct of past 91 days)
        rob = []
        for d in starts:
            hist = arr[d - 91 : d]
            cap = np.maximum(np.quantile(hist, 0.98, axis=0), 1.0)
            clean = np.minimum(hist, cap)
            base = ewma_daily(clean, best_a)
            yr = d - 364
            if yr >= 28:
                tot_yr = arr[yr : yr + h].sum()
                tot_pre = arr[max(0, yr - 56) : yr].mean() * h
                raw_lift = np.clip(tot_yr / max(tot_pre, 1e-6), 0.7, 1.8)
                lift = 1.0 + 0.35 * (raw_lift - 1.0)
            else:
                lift = 1.0
            rob.append(base * lift * h)
        p_rob = np.stack(rob)

        print(
            f"  {h:2d}d | 8wk={1-wape(actuals,p_8w):.1%} (err {wape(actuals,p_8w):.1%})"
            f" | 4wk={1-wape(actuals,p_4w):.1%}"
            f" | EWMA(a={best_a})={1-wape(actuals,p_ewma):.1%} (R2={r2_score(actuals.ravel(), p_ewma.ravel()):.3f})"
            f" | EWMA+Seas={1-wape(actuals,p_seas):.1%} (bias {p_seas.sum()/actuals.sum()-1:+.1%}, R2={r2_score(actuals.ravel(), p_seas.ravel()):.3f})"
            f" | Robust+Seas={1-wape(actuals,p_rob):.1%}"
        )


def eval_products_vs_strata(sales, p_u, test_day):
    print("\n=== PRODUCT-LEVEL (300 products): Existing Strata model vs Clean JS-friendly models ===")
    arr = p_u.to_numpy()
    shop = arr.sum(axis=1)
    strata_models = joblib.load(STRATA_BACKEND / "models" / "forecast.joblib")
    for h in (7, 14, 30):
        starts = list(range(test_day, len(arr) - h + 1, 7))
        act_all, st_all, b8_all, ew_all, r_all = [], [], [], [], []
        # Fit simple scale-free Ridge on PAST ONLY (no month extrapolation!)
        tr_X, tr_y, tr_w = [], [], []
        for d in range(MIN_HISTORY, test_day - h, 7):
            known = arr[:d]
            active = np.flatnonzero(known[-MIN_HISTORY:].any(axis=0))
            if not len(active):
                continue
            pace = usual_pace(known)[active]
            fx = build_features(known[:, active], shop[:d], h)
            # drop NaNs cleanly
            fx = np.nan_to_num(fx, nan=1.0, posinf=5.0, neginf=0.0)
            y = arr[d : d + h, active].sum(axis=0)
            tr_X.append(fx)
            tr_y.append(np.clip(y / np.maximum(pace * h, 1e-6), 0, 8))
            tr_w.append(pace * h)
        tr_X = np.concatenate(tr_X)
        tr_y = np.concatenate(tr_y)
        tr_w = np.concatenate(tr_w)
        ridge = make_pipeline(StandardScaler(), Ridge(alpha=500.0)).fit(tr_X, tr_y, ridge__sample_weight=tr_w)

        for d in starts:
            known = arr[:d]
            active = np.flatnonzero(known[-MIN_HISTORY:].any(axis=0))
            pace = usual_pace(known)[active]
            fx = build_features(known[:, active], shop[:d], h)
            fx_clean = np.nan_to_num(fx, nan=1.0, posinf=5.0, neginf=0.0)
            act = arr[d : d + h, active].sum(axis=0)
            st = np.maximum(strata_models["expected"].predict(fx), 0) * pace * h
            b8 = known[-56:, active].mean(axis=0) * h
            # Pure JS-friendly: EWMA + damped seasonal lift
            base_ew = ewma_daily(known[-91:, active], 0.04)
            yr = d - 364
            lift = 1.0
            if yr >= 28:
                tot_yr = shop[yr : yr + h].sum()
                tot_pre = shop[max(0, yr - 56) : yr].mean() * h
                raw = np.clip(tot_yr / max(tot_pre, 1e-6), 0.7, 1.8)
                lift = 1.0 + 0.45 * (raw - 1.0)
            ew = base_ew * lift * h
            rp = np.maximum(ridge.predict(fx_clean), 0) * pace * h

            act_all.append(act)
            st_all.append(st)
            b8_all.append(b8)
            ew_all.append(ew)
            r_all.append(rp)

        act_all = np.concatenate(act_all)
        st_all = np.concatenate(st_all)
        b8_all = np.concatenate(b8_all)
        ew_all = np.concatenate(ew_all)
        r_all = np.concatenate(r_all)
        # Blend: Strata's trained full-dataset GBR vs Ridge vs EWMA+Seas
        bl = 0.5 * r_all + 0.5 * ew_all
        print(
            f"  {h:2d}d | 8wkAvg={1-wape(act_all,b8_all):.1%} (err {wape(act_all,b8_all):.1%})"
            f" | Strata(GBR)={1-wape(act_all,st_all):.1%} (err {wape(act_all,st_all):.1%}, bias {st_all.sum()/act_all.sum()-1:+.1%})"
            f" | Ridge(JS)={1-wape(act_all,r_all):.1%} (err {wape(act_all,r_all):.1%})"
            f" | EWMA+Seas(JS)={1-wape(act_all,ew_all):.1%} (err {wape(act_all,ew_all):.1%}, bias {ew_all.sum()/act_all.sum()-1:+.1%})"
            f" | Blend(JS)={1-wape(act_all,bl):.1%} (err {wape(act_all,bl):.1%})"
        )


def main():
    products, sales = load_data()
    test_day = int(pd.date_range(sales["date"].min(), sales["date"].max()).get_loc(TEST_START))
    sh_all = sales.assign(whole="ALL")
    eval_level("WHOLE-SHOP UNITS", daily_mat(sh_all, "whole", "quantity"), test_day, (7, 14, 30))
    eval_level("WHOLE-SHOP REVENUE", daily_mat(sh_all, "whole", "amount"), test_day, (7, 14, 30))
    eval_level("CATEGORY UNITS", daily_mat(sales, "category", "quantity"), test_day, (7, 14, 30))
    eval_level("CATEGORY REVENUE", daily_mat(sales, "category", "amount"), test_day, (7, 14, 30))
    eval_products_vs_strata(sales, daily_mat(sales, "sku", "quantity"), test_day)


if __name__ == "__main__":
    main()
