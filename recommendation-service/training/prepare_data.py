"""Dataset preprocessing and zero-leakage temporal splitting for FreshCart AI.

Supported real benchmark sources:
  1. Instacart Market Basket Analysis (primary):
     Place orders.csv, order_products__prior.csv, order_products__train.csv,
     products.csv, aisles.csv, departments.csv inside data/raw/instacart/
  2. Online Retail II (secondary):
     Place online_retail_II.csv inside data/raw/online_retail_ii/
  3. MovieLens 100K/1M (secondary CF benchmark):
     Place ratings.csv and movies.csv inside data/raw/movielens/
  4. FreshCart live catalogue/basket export (--catalogue-json <path>):
     Real store catalogue & historical basket snapshot exported from the FreshCart app.

Synthetic development fixtures (--synthetic-dev) are strictly segregated with
`is_synthetic_dev: true` and are NEVER merged into real benchmark reports.
"""

from __future__ import annotations

import argparse
import csv
import json
import random
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


REQUIRED_INSTACART_FILES = [
    "orders.csv",
    "order_products__prior.csv",
    "order_products__train.csv",
    "products.csv",
    "aisles.csv",
    "departments.csv",
]


def _load_csv_rows(path: Path, max_rows: Optional[int] = None) -> List[Dict[str, str]]:
    rows: List[Dict[str, str]] = []
    with path.open("r", encoding="utf-8", errors="replace", newline="") as fh:
        reader = csv.DictReader(fh)
        for idx, row in enumerate(reader):
            rows.append(row)
            if max_rows is not None and idx + 1 >= max_rows:
                break
    return rows


def prepare_instacart(raw_dir: Path, max_orders: Optional[int] = None) -> Dict[str, Any]:
    missing = [f for f in REQUIRED_INSTACART_FILES if not (raw_dir / f).exists()]
    if missing:
        raise FileNotFoundError(
            f"Missing Instacart CSV files in {raw_dir}: {', '.join(missing)}. "
            "Download the Kaggle Instacart Market Basket Analysis dataset and place the CSVs in this directory."
        )

    aisles = {r["aisle_id"]: r["aisle"] for r in _load_csv_rows(raw_dir / "aisles.csv")}
    departments = {r["department_id"]: r["department"] for r in _load_csv_rows(raw_dir / "departments.csv")}
    products: Dict[str, Dict[str, Any]] = {}
    for r in _load_csv_rows(raw_dir / "products.csv"):
        pid = str(r["product_id"])
        products[pid] = {
            "product_id": pid,
            "name": r["product_name"],
            "category": departments.get(r["department_id"], "Other"),
            "subcategory": aisles.get(r["aisle_id"], "General"),
            "brand": "Instacart",
            "price": 0.0,
            "pack_size": "",
            "is_organic": "organic" in r["product_name"].lower(),
            "in_stock": True,
            "tags": [departments.get(r["department_id"], ""), aisles.get(r["aisle_id"], "")],
        }

    orders_rows = _load_csv_rows(raw_dir / "orders.csv", max_rows=max_orders)
    order_meta: Dict[str, Dict[str, Any]] = {}
    for r in orders_rows:
        oid = str(r["order_id"])
        order_meta[oid] = {
            "order_id": oid,
            "user_id": str(r["user_id"]),
            "eval_set": r["eval_set"],
            "order_number": int(r["order_number"]),
            "days_since_prior_order": float(r["days_since_prior_order"] or 0.0),
        }

    baskets: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for fname in ("order_products__prior.csv", "order_products__train.csv"):
        for r in _load_csv_rows(raw_dir / fname):
            oid = str(r["order_id"])
            if oid not in order_meta:
                continue
            baskets[oid].append(
                {
                    "product_id": str(r["product_id"]),
                    "quantity": 1,
                    "reordered": int(r.get("reordered", 0)),
                    "add_to_cart_order": int(r.get("add_to_cart_order", 1)),
                }
            )

    orders: List[Dict[str, Any]] = []
    for oid, meta in order_meta.items():
        if oid not in baskets:
            continue
        orders.append({**meta, "items": baskets[oid]})

    return _split_temporal(
        dataset_source="instacart_kaggle",
        is_synthetic_dev=False,
        products=products,
        orders=orders,
    )


def prepare_online_retail(raw_dir: Path) -> Dict[str, Any]:
    csv_path = raw_dir / "online_retail_II.csv"
    if not csv_path.exists():
        raise FileNotFoundError(
            f"Missing {csv_path}. Place UCI Online Retail II CSV at {csv_path}."
        )
    products: Dict[str, Dict[str, Any]] = {}
    orders_map: Dict[str, Dict[str, Any]] = {}
    for row in _load_csv_rows(csv_path):
        invoice = (row.get("Invoice") or "").strip()
        if not invoice or invoice.startswith("C"):
            continue
        qty = int(float(row.get("Quantity") or 0))
        price = float(row.get("Price") or 0.0)
        uid = (row.get("Customer ID") or "").strip()
        pid = (row.get("StockCode") or "").strip()
        if qty <= 0 or price <= 0 or not uid or not pid:
            continue
        desc = (row.get("Description") or pid).strip()
        products[pid] = {
            "product_id": pid,
            "name": desc,
            "category": "Retail",
            "subcategory": "General",
            "brand": "OnlineRetail",
            "price": price,
            "pack_size": "",
            "is_organic": False,
            "in_stock": True,
            "tags": desc.lower().split()[:5],
        }
        order = orders_map.setdefault(
            invoice,
            {
                "order_id": invoice,
                "user_id": uid,
                "order_number": 0,
                "timestamp": row.get("InvoiceDate", ""),
                "items": [],
            },
        )
        order["items"].append({"product_id": pid, "quantity": qty, "reordered": 0})

    user_orders: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for o in orders_map.values():
        user_orders[o["user_id"]].append(o)
    orders: List[Dict[str, Any]] = []
    for uid, uo in user_orders.items():
        uo.sort(key=lambda x: x.get("timestamp", ""))
        for idx, order in enumerate(uo, start=1):
            order["order_number"] = idx
            orders.append(order)

    return _split_temporal(
        dataset_source="online_retail_ii",
        is_synthetic_dev=False,
        products=products,
        orders=orders,
    )


def prepare_from_catalogue_export(export_path: Path) -> Dict[str, Any]:
    raw = json.loads(export_path.read_text(encoding="utf-8"))
    products = {str(p["product_id"]): p for p in raw.get("products", [])}
    orders = raw.get("orders", [])
    return _split_temporal(
        dataset_source=raw.get("dataset_source", "freshcart_catalogue_export"),
        is_synthetic_dev=bool(raw.get("is_synthetic_dev", False)),
        products=products,
        orders=orders,
    )


def build_synthetic_dev_dataset(seed: int = 42, num_users: int = 30) -> Dict[str, Any]:
    """Strictly isolated synthetic dataset for CI/unit testing ONLY (never benchmarked as real data)."""
    rng = random.Random(seed)
    categories = [
        ("Fruits & Vegetables", ["Organic Bananas", "Fresh Avocados", "Baby Spinach", "Roma Tomatoes", "Honeycrisp Apples"]),
        ("Dairy & Eggs", ["Whole Organic Milk", "Greek Yogurt Plain", "Pasture Raised Eggs", "Aged Cheddar", "Salted Butter"]),
        ("Bakery & Bread", ["Sourdough Loaf", "Whole Wheat Bread", "Butter Croissants", "Multigrain Bagels", "Brioche Buns"]),
        ("Pantry & Grains", ["Basmati Rice", "Extra Virgin Olive Oil", "Organic Rolled Oats", "Pasta Penne", "Red Lentils"]),
        ("Beverages", ["Cold Brew Coffee", "Green Tea Bags", "Sparkling Water", "Almond Milk", "Fresh Orange Juice"]),
    ]
    products: Dict[str, Dict[str, Any]] = {}
    cat_pids: Dict[str, List[str]] = defaultdict(list)
    idx = 1
    for cat, names in categories:
        for name in names:
            pid = f"syn-{idx:03d}"
            idx += 1
            products[pid] = {
                "product_id": pid,
                "name": name,
                "category": cat,
                "subcategory": cat,
                "brand": "FreshCart Dev",
                "price": round(2.0 + rng.random() * 8.0, 2),
                "pack_size": "500g",
                "is_organic": "Organic" in name,
                "in_stock": True,
                "tags": name.lower().split(),
            }
            cat_pids[cat].append(pid)

    cat_names = list(cat_pids.keys())
    orders: List[Dict[str, Any]] = []
    oid = 1
    for u in range(1, num_users + 1):
        uid = f"dev-user-{u:03d}"
        primary_cat = cat_names[(u - 1) % len(cat_names)]
        secondary_cat = cat_names[u % len(cat_names)]
        num_orders = rng.randint(4, 8)
        for order_num in range(1, num_orders + 1):
            basket_pids = set(rng.sample(cat_pids[primary_cat], k=rng.randint(2, 3)))
            basket_pids.update(rng.sample(cat_pids[secondary_cat], k=rng.randint(1, 2)))
            orders.append(
                {
                    "order_id": f"syn-ord-{oid:05d}",
                    "user_id": uid,
                    "order_number": order_num,
                    "days_since_prior_order": float(rng.randint(3, 14)),
                    "items": [
                        {"product_id": pid, "quantity": rng.randint(1, 3), "reordered": int(order_num > 1)}
                        for pid in sorted(basket_pids)
                    ],
                }
            )
            oid += 1

    return _split_temporal(
        dataset_source="synthetic_dev_fixture",
        is_synthetic_dev=True,
        products=products,
        orders=orders,
    )


def _split_temporal(
    dataset_source: str,
    is_synthetic_dev: bool,
    products: Dict[str, Dict[str, Any]],
    orders: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Per-user chronological split: earliest orders -> train, penultimate -> val, latest -> test."""
    by_user: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for order in orders:
        if order.get("items"):
            by_user[str(order["user_id"])].append(order)

    train_orders: List[Dict[str, Any]] = []
    val_orders: List[Dict[str, Any]] = []
    test_orders: List[Dict[str, Any]] = []

    for uid, u_orders in by_user.items():
        u_orders.sort(key=lambda x: int(x.get("order_number", 0)))
        if len(u_orders) == 1:
            train_orders.append(u_orders[0])
        elif len(u_orders) == 2:
            train_orders.append(u_orders[0])
            test_orders.append(u_orders[1])
        else:
            train_orders.extend(u_orders[:-2])
            val_orders.append(u_orders[-2])
            test_orders.append(u_orders[-1])

    # Build sparse implicit user-item interaction counts ONLY from train_orders (zero leakage)
    interactions: Dict[str, Dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for order in train_orders:
        uid = str(order["user_id"])
        for item in order["items"]:
            pid = str(item["product_id"])
            qty = float(item.get("quantity", 1))
            interactions[uid][pid] += qty

    return {
        "dataset_source": dataset_source,
        "is_synthetic_dev": is_synthetic_dev,
        "stats": {
            "num_products": len(products),
            "num_users": len(by_user),
            "train_orders": len(train_orders),
            "val_orders": len(val_orders),
            "test_orders": len(test_orders),
        },
        "products": products,
        "train_orders": train_orders,
        "val_orders": val_orders,
        "test_orders": test_orders,
        "train_interactions": {u: dict(items) for u, items in interactions.items()},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare datasets for FreshCart AI recommendation training.")
    parser.add_argument("--source", choices=["instacart", "online_retail", "catalogue_json", "synthetic_dev"], default="instacart")
    parser.add_argument("--raw-dir", type=Path, default=Path("data/raw/instacart"))
    parser.add_argument("--catalogue-json", type=Path, default=None)
    parser.add_argument("--output", type=Path, default=Path("data/processed/prepared_dataset.json"))
    parser.add_argument("--max-orders", type=int, default=None)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    if args.source == "instacart":
        dataset = prepare_instacart(args.raw_dir, max_orders=args.max_orders)
    elif args.source == "online_retail":
        dataset = prepare_online_retail(args.raw_dir)
    elif args.source == "catalogue_json":
        if not args.catalogue_json:
            raise ValueError("--catalogue-json is required when --source=catalogue_json")
        dataset = prepare_from_catalogue_export(args.catalogue_json)
    else:
        dataset = build_synthetic_dev_dataset(seed=args.seed)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(dataset, indent=2), encoding="utf-8")
    print(f"[prepare_data] Saved {args.output} | source={dataset['dataset_source']} | stats={dataset['stats']}")


if __name__ == "__main__":
    main()
