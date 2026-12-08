import { HISTORICAL_BASKETS, PRODUCTS } from '../data/products';

export interface AlsModelSnapshot {
  versionId: string;
  trainedAt: string;
  factors: number;
  regularization: number;
  alpha: number;
  iterations: number;
  userCount: number;
  itemCount: number;
  userFactors: Record<string, number[]>;
  itemFactors: Record<string, number[]>;
}

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function solveLinearSystem(a: number[][], b: number[]): number[] {
  const n = b.length;
  const mat = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(mat[r][col]) > Math.abs(mat[pivot][col])) pivot = r;
    }
    [mat[col], mat[pivot]] = [mat[pivot], mat[col]];
    const denom = mat[col][col];
    if (Math.abs(denom) < 1e-12) continue;
    const inv = 1 / denom;
    for (let j = col; j <= n; j++) mat[col][j] *= inv;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = mat[r][col];
      if (factor !== 0) {
        for (let j = col; j <= n; j++) mat[r][j] -= factor * mat[col][j];
      }
    }
  }
  return mat.map((row) => row[n]);
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function cosine(a: number[], b: number[]): number {
  let d = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    d += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return d / (Math.sqrt(na) * Math.sqrt(nb));
}

/**
 * Genuine Implicit Alternating Least Squares (Hu, Koren, Volinsky 2008) Collaborative Filtering.
 * Treats missing entries as unobserved (confidence = 1, preference = 0) rather than negative ratings,
 * and positive implicit interactions with confidence c_ui = 1 + alpha * ln(1 + r_ui).
 */
export class ImplicitAlsModel {
  private userFactors = new Map<string, number[]>();
  private itemFactors = new Map<string, number[]>();
  private versionId = 'als-v1.0.0';
  private trainedAt = new Date().toISOString();
  private factors = 12;
  private regularization = 0.08;
  private alpha = 15;
  private iterations = 8;

  constructor(autoTrain = true) {
    if (autoTrain) {
      const interactions = ImplicitAlsModel.interactionsFromBaskets(HISTORICAL_BASKETS);
      this.fit(interactions, { versionId: 'als-v1.0.0', factors: 12, iterations: 8, seed: 42 });
    }
  }

  static interactionsFromBaskets(
    baskets: Array<{ userId: string; items: string[] }>
  ): Map<string, Map<string, number>> {
    const map = new Map<string, Map<string, number>>();
    for (const b of baskets) {
      if (!map.has(b.userId)) map.set(b.userId, new Map());
      const row = map.get(b.userId)!;
      for (const pid of b.items) {
        row.set(pid, (row.get(pid) || 0) + 1);
      }
    }
    return map;
  }

  fit(
    interactions: Map<string, Map<string, number>>,
    opts?: {
      versionId?: string;
      factors?: number;
      regularization?: number;
      alpha?: number;
      iterations?: number;
      seed?: number;
    }
  ): AlsModelSnapshot {
    this.versionId = opts?.versionId || `als-v${Date.now()}`;
    this.factors = opts?.factors ?? 12;
    this.regularization = opts?.regularization ?? 0.08;
    this.alpha = opts?.alpha ?? 15;
    this.iterations = opts?.iterations ?? 8;
    const rng = mulberry32(opts?.seed ?? 42);

    const users = Array.from(interactions.keys()).sort();
    const itemSet = new Set<string>();
    for (const row of interactions.values()) {
      for (const pid of row.keys()) itemSet.add(pid);
    }
    const items = Array.from(itemSet).sort();
    if (users.length === 0 || items.length === 0) {
      this.userFactors.clear();
      this.itemFactors.clear();
      this.trainedAt = new Date().toISOString();
      return this.exportSnapshot();
    }

    const k = Math.min(this.factors, Math.max(2, Math.min(users.length, items.length)));
    const uIdx = new Map(users.map((u, i) => [u, i]));
    const iIdx = new Map(items.map((p, i) => [p, i]));

    const X: number[][] = users.map(() => Array.from({ length: k }, () => (rng() - 0.5) * 0.2));
    const Y: number[][] = items.map(() => Array.from({ length: k }, () => (rng() - 0.5) * 0.2));

    const userPos: Array<Array<[number, number]>> = users.map(() => []);
    const itemPos: Array<Array<[number, number]>> = items.map(() => []);

    for (const [u, row] of interactions.entries()) {
      const ui = uIdx.get(u)!;
      for (const [p, val] of row.entries()) {
        if (val <= 0) continue;
        const ii = iIdx.get(p)!;
        const conf = 1 + this.alpha * Math.log1p(val);
        userPos[ui].push([ii, conf]);
        itemPos[ii].push([ui, conf]);
      }
    }

    for (let iter = 0; iter < this.iterations; iter++) {
      // Y^T Y
      const YtY: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
      for (const vec of Y) {
        for (let r = 0; r < k; r++) {
          const vr = vec[r];
          for (let c = 0; c < k; c++) YtY[r][c] += vr * vec[c];
        }
      }

      // Solve user vectors X
      for (let ui = 0; ui < users.length; ui++) {
        const A = YtY.map((row) => [...row]);
        for (let d = 0; d < k; d++) A[d][d] += this.regularization;
        const b = new Array(k).fill(0);
        for (const [ii, conf] of userPos[ui]) {
          const yi = Y[ii];
          const cm1 = conf - 1;
          for (let r = 0; r < k; r++) {
            const yr = yi[r];
            b[r] += conf * yr;
            for (let c = 0; c < k; c++) A[r][c] += cm1 * yr * yi[c];
          }
        }
        X[ui] = solveLinearSystem(A, b);
      }

      // X^T X
      const XtX: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
      for (const vec of X) {
        for (let r = 0; r < k; r++) {
          const vr = vec[r];
          for (let c = 0; c < k; c++) XtX[r][c] += vr * vec[c];
        }
      }

      // Solve item vectors Y
      for (let ii = 0; ii < items.length; ii++) {
        const A = XtX.map((row) => [...row]);
        for (let d = 0; d < k; d++) A[d][d] += this.regularization;
        const b = new Array(k).fill(0);
        for (const [ui, conf] of itemPos[ii]) {
          const xu = X[ui];
          const cm1 = conf - 1;
          for (let r = 0; r < k; r++) {
            const xr = xu[r];
            b[r] += conf * xr;
            for (let c = 0; c < k; c++) A[r][c] += cm1 * xr * xu[c];
          }
        }
        Y[ii] = solveLinearSystem(A, b);
      }
    }

    this.userFactors = new Map(users.map((u, idx) => [u, X[idx]]));
    this.itemFactors = new Map(items.map((p, idx) => [p, Y[idx]]));
    this.trainedAt = new Date().toISOString();
    return this.exportSnapshot();
  }

  hasUser(userId: string): boolean {
    return this.userFactors.has(userId);
  }

  hasItem(productId: string): boolean {
    return this.itemFactors.has(productId);
  }

  /**
   * Returns a normalized [0, 1] predicted implicit affinity score using sigmoid(x_u · y_i).
   */
  predict(userId: string, productId: string): number {
    const u = this.userFactors.get(userId);
    const i = this.itemFactors.get(productId);
    if (!u || !i) return 0;
    const raw = dot(u, i);
    const clamped = Math.max(-8, Math.min(8, raw));
    return Number((1 / (1 + Math.exp(-clamped))).toFixed(4));
  }

  /**
   * Fold-in prediction for a user not yet in the ALS user matrix using their purchased item factors.
   */
  predictFromItems(purchasedItemIds: string[], candidateProductId: string): number {
    const cand = this.itemFactors.get(candidateProductId);
    if (!cand || purchasedItemIds.length === 0) return 0;
    let simSum = 0;
    let count = 0;
    for (const pid of purchasedItemIds) {
      const vec = this.itemFactors.get(pid);
      if (vec) {
        simSum += Math.max(0, cosine(vec, cand));
        count += 1;
      }
    }
    return count > 0 ? Number((simSum / count).toFixed(4)) : 0;
  }

  similarItems(productId: string, limit = 6): Array<{ productId: string; similarity: number }> {
    const anchor = this.itemFactors.get(productId);
    if (!anchor) return [];
    const results: Array<{ productId: string; similarity: number }> = [];
    for (const [pid, vec] of this.itemFactors.entries()) {
      if (pid === productId) continue;
      results.push({ productId: pid, similarity: Number(cosine(anchor, vec).toFixed(4)) });
    }
    return results.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
  }

  exportSnapshot(): AlsModelSnapshot {
    const uf: Record<string, number[]> = {};
    const itf: Record<string, number[]> = {};
    for (const [k, v] of this.userFactors.entries()) {
      uf[k] = v.map((n) => Number(n.toFixed(5)));
    }
    for (const [k, v] of this.itemFactors.entries()) {
      itf[k] = v.map((n) => Number(n.toFixed(5)));
    }
    return {
      versionId: this.versionId,
      trainedAt: this.trainedAt,
      factors: this.factors,
      regularization: this.regularization,
      alpha: this.alpha,
      iterations: this.iterations,
      userCount: this.userFactors.size,
      itemCount: this.itemFactors.size,
      userFactors: uf,
      itemFactors: itf,
    };
  }

  loadSnapshot(snapshot: AlsModelSnapshot) {
    this.versionId = snapshot.versionId;
    this.trainedAt = snapshot.trainedAt;
    this.factors = snapshot.factors;
    this.regularization = snapshot.regularization;
    this.alpha = snapshot.alpha;
    this.iterations = snapshot.iterations;
    this.userFactors = new Map(Object.entries(snapshot.userFactors));
    this.itemFactors = new Map(Object.entries(snapshot.itemFactors));
  }

  getVersion(): string {
    return this.versionId;
  }

  getCatalogCoverageCount(): number {
    return Math.min(PRODUCTS.length, this.itemFactors.size);
  }
}

export const implicitAlsModel = new ImplicitAlsModel(true);
