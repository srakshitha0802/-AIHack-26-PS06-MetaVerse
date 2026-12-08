"""Train Implicit Alternating Least Squares (ALS) Collaborative Filtering model.

Uses `implicit.als.AlternatingLeastSquares` when `implicit` + `scipy` are installed,
and falls back to an exact pure-Python Weighted Implicit ALS solver (Hu, Koren, Volinsky 2008)
solving (Y^T C^u Y + lambda * I) x_u = Y^T C^u p_u so the pipeline runs deterministically
in any Python 3.11+ environment without faking latent factors.
"""

from __future__ import annotations

import argparse
import json
import math
import random
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple


def _solve_linear_system(a: List[List[float]], b: List[float]) -> List[float]:
    """Gaussian elimination with partial pivoting for small KxK ALS normal equations."""
    n = len(b)
    mat = [row[:] + [b[i]] for i, row in enumerate(a)]
    for col in range(n):
        pivot = max(range(col, n), key=lambda r: abs(mat[r][col]))
        mat[col], mat[pivot] = mat[pivot], mat[col]
        denom = mat[col][col]
        if abs(denom) < 1e-12:
            continue
        inv = 1.0 / denom
        for j in range(col, n + 1):
            mat[col][j] *= inv
        for r in range(n):
            if r != col:
                factor = mat[r][col]
                if factor != 0.0:
                    for j in range(col, n + 1):
                        mat[r][j] -= factor * mat[col][j]
    return [mat[i][n] for i in range(n)]


def _train_als_pure_python(
    interactions: Dict[str, Dict[str, float]],
    factors: int = 16,
    regularization: float = 0.08,
    alpha: float = 15.0,
    iterations: int = 12,
    seed: int = 42,
) -> Tuple[Dict[str, List[float]], Dict[str, List[float]], str]:
    rng = random.Random(seed)
    users = sorted(interactions.keys())
    items_set = set()
    for u_items in interactions.values():
        items_set.update(u_items.keys())
    items = sorted(items_set)

    if not users or not items:
        return {}, {}, "pure_python_implicit_als"

    k = min(factors, max(2, min(len(users), len(items))))
    u_idx = {u: i for i, u in enumerate(users)}
    i_idx = {p: i for i, p in enumerate(items)}

    X = [[rng.gauss(0.0, 0.1) for _ in range(k)] for _ in users]
    Y = [[rng.gauss(0.0, 0.1) for _ in range(k)] for _ in items]

    user_pos: List[List[Tuple[int, float]]] = [[] for _ in users]
    item_pos: List[List[Tuple[int, float]]] = [[] for _ in items]
    for u, pmap in interactions.items():
        ui = u_idx[u]
        for p, val in pmap.items():
            if val <= 0:
                continue
            ii = i_idx[p]
            conf = 1.0 + alpha * math.log1p(val)
            user_pos[ui].append((ii, conf))
            item_pos[ii].append((ui, conf))

    for _ in range(iterations):
        # Precompute Y^T Y
        YtY = [[0.0] * k for _ in range(k)]
        for vec in Y:
            for r in range(k):
                vr = vec[r]
                for c in range(k):
                    YtY[r][c] += vr * vec[c]

        # Update user factors X
        for ui, pos_list in enumerate(user_pos):
            A = [row[:] for row in YtY]
            for d in range(k):
                A[d][d] += regularization
            b = [0.0] * k
            for ii, conf in pos_list:
                yi = Y[ii]
                c_minus_1 = conf - 1.0
                for r in range(k):
                    yr = yi[r]
                    b[r] += conf * yr
                    for c in range(k):
                        A[r][c] += c_minus_1 * yr * yi[c]
            X[ui] = _solve_linear_system(A, b)

        # Precompute X^T X
        XtX = [[0.0] * k for _ in range(k)]
        for vec in X:
            for r in range(k):
                vr = vec[r]
                for c in range(k):
                    XtX[r][c] += vr * vec[c]

        # Update item factors Y
        for ii, pos_list in enumerate(item_pos):
            A = [row[:] for row in XtX]
            for d in range(k):
                A[d][d] += regularization
            b = [0.0] * k
            for ui, conf in pos_list:
                xu = X[ui]
                c_minus_1 = conf - 1.0
                for r in range(k):
                    xr = xu[r]
                    b[r] += conf * xr
                    for c in range(k):
                        A[r][c] += c_minus_1 * xr * xu[c]
            Y[ii] = _solve_linear_system(A, b)

    user_factors = {users[i]: [round(v, 6) for v in X[i]] for i in range(len(users))}
    item_factors = {items[i]: [round(v, 6) for v in Y[i]] for i in range(len(items))}
    return user_factors, item_factors, "pure_python_implicit_als"


def train_als_model(
    dataset: Dict[str, Any],
    version_id: str,
    factors: int = 16,
    regularization: float = 0.08,
    alpha: float = 15.0,
    iterations: int = 12,
    seed: int = 42,
) -> Dict[str, Any]:
    interactions: Dict[str, Dict[str, float]] = dataset.get("train_interactions", {})
    backend = "pure_python_implicit_als"
    user_factors: Dict[str, List[float]]
    item_factors: Dict[str, List[float]]

    try:
        import numpy as np  # type: ignore
        from scipy.sparse import csr_matrix  # type: ignore
        from implicit.als import AlternatingLeastSquares  # type: ignore

        users = sorted(interactions.keys())
        items = sorted({p for pm in interactions.values() for p in pm})
        u_idx = {u: i for i, u in enumerate(users)}
        i_idx = {p: i for i, p in enumerate(items)}
        rows, cols, data = [], [], []
        for u, pm in interactions.items():
            for p, val in pm.items():
                if val > 0:
                    rows.append(u_idx[u])
                    cols.append(i_idx[p])
                    data.append(1.0 + alpha * math.log1p(val))
        mat = csr_matrix((data, (rows, cols)), shape=(len(users), len(items)), dtype=np.float32)
        model = AlternatingLeastSquares(
            factors=factors,
            regularization=regularization,
            iterations=iterations,
            random_state=seed,
        )
        model.fit(mat)
        user_factors = {users[i]: [round(float(x), 6) for x in model.user_factors[i]] for i in range(len(users))}
        item_factors = {items[i]: [round(float(x), 6) for x in model.item_factors[i]] for i in range(len(items))}
        backend = "implicit_als_cython"
    except ImportError:
        user_factors, item_factors, backend = _train_als_pure_python(
            interactions=interactions,
            factors=factors,
            regularization=regularization,
            alpha=alpha,
            iterations=iterations,
            seed=seed,
        )

    return {
        "model_type": "implicit_als",
        "backend": backend,
        "version_id": version_id,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset_source": dataset.get("dataset_source", "unknown"),
        "is_synthetic_dev": bool(dataset.get("is_synthetic_dev", False)),
        "hyperparameters": {
            "factors": factors,
            "regularization": regularization,
            "alpha": alpha,
            "iterations": iterations,
            "seed": seed,
        },
        "user_factors": user_factors,
        "item_factors": item_factors,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train Implicit ALS collaborative filtering model.")
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/collaborative"))
    parser.add_argument("--version", type=str, default="v1")
    parser.add_argument("--factors", type=int, default=16)
    parser.add_argument("--iterations", type=int, default=12)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    artifact = train_als_model(
        dataset,
        version_id=args.version,
        factors=args.factors,
        iterations=args.iterations,
        seed=args.seed,
    )
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for fname in (f"als_{args.version}.json", "als_latest.json"):
        (args.output_dir / fname).write_text(json.dumps(artifact, indent=2), encoding="utf-8")
    print(
        f"[train_als] Saved als_{args.version}.json | backend={artifact['backend']} | "
        f"users={len(artifact['user_factors'])} items={len(artifact['item_factors'])}"
    )


if __name__ == "__main__":
    main()
