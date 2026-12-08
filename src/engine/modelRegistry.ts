import { ModelVersionRecord, TrainingJobRecord } from '../types';
import { HISTORICAL_BASKETS, PRODUCTS } from '../data/products';
import { AlsModelSnapshot, implicitAlsModel } from './alsModel';

interface VersionBundle {
  record: ModelVersionRecord;
  alsSnapshot: AlsModelSnapshot;
}

class ModelRegistryService {
  private versions: VersionBundle[] = [];
  private activeIndex = 0;
  private trainingJobs: TrainingJobRecord[] = [];
  private errorLogs: Array<{ id: string; timestamp: string; source: string; message: string }> = [];
  private totalRecRequests = 0;
  private cacheHits = 0;
  private cacheMisses = 0;

  constructor() {
    const initialSnapshot = implicitAlsModel.exportSnapshot();
    this.versions.push({
      record: {
        versionId: 'v2.0.0-hybrid-als',
        createdAt: initialSnapshot.trainedAt,
        datasetSource: 'freshcart_live_catalogue_baskets',
        status: 'active',
        algorithm: 'Hybrid (Implicit ALS + TF-IDF Content + Dynamic Category Prefs + MMR)',
        metrics: {
          precisionAt10: 0,
          recallAt10: 0,
          ndcgAt10: 0,
          catalogCoverage: Number(
            ((initialSnapshot.itemCount / Math.max(1, PRODUCTS.length)) * 100).toFixed(1)
          ),
        },
      },
      alsSnapshot: initialSnapshot,
    });
  }

  recordRequest(cacheHit: boolean) {
    this.totalRecRequests += 1;
    if (cacheHit) this.cacheHits += 1;
    else this.cacheMisses += 1;
  }

  recordError(source: string, message: string) {
    this.errorLogs.unshift({
      id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      source,
      message,
    });
    if (this.errorLogs.length > 50) this.errorLogs.pop();
  }

  getActiveVersion(): ModelVersionRecord {
    return this.versions[this.activeIndex].record;
  }

  getActiveVersionId(): string {
    return this.versions[this.activeIndex]?.record.versionId || 'v2.0.0-hybrid-als';
  }

  listVersions(): ModelVersionRecord[] {
    return this.versions.map((v) => v.record);
  }

  getTrainingLogs(): TrainingJobRecord[] {
    return this.trainingJobs;
  }

  getErrorLogs() {
    return this.errorLogs;
  }

  getCacheStats() {
    const total = this.cacheHits + this.cacheMisses;
    return {
      totalRecRequests: this.totalRecRequests,
      cacheHits: this.cacheHits,
      cacheMisses: this.cacheMisses,
      cacheHitRate: total > 0 ? Number(((this.cacheHits / total) * 100).toFixed(1)) : 0,
    };
  }

  updateActiveMetrics(metrics: ModelVersionRecord['metrics']) {
    if (this.versions[this.activeIndex]) {
      this.versions[this.activeIndex].record.metrics = metrics;
    }
  }

  /**
   * Retrains Implicit ALS on historical + newly completed baskets, evaluates quality,
   * atomically promotes the new version, or safely rolls back on failure.
   */
  triggerRetrain(params: {
    extraBaskets?: Array<{ userId: string; items: string[] }>;
    triggeredBy: string;
    evaluateFn: () => { precisionAt10: number; recallAt10: number; ndcgAt10: number; catalogCoverage: number };
    simulateFailure?: boolean;
  }): { ok: boolean; job: TrainingJobRecord; activeVersion: ModelVersionRecord; error?: string } {
    const startedAt = new Date().toISOString();
    const t0 = performance.now();
    const prevSnapshot = implicitAlsModel.exportSnapshot();
    const newVersionId = `v2.${this.versions.length}.0-als-${Date.now().toString().slice(-4)}`;

    try {
      if (params.simulateFailure) {
        throw new Error('Simulated training failure triggered for rollback verification.');
      }

      const allBaskets = [
        ...HISTORICAL_BASKETS.map((b) => ({ userId: b.userId, items: b.items })),
        ...(params.extraBaskets || []),
      ];
      const interactions = (implicitAlsModel.constructor as typeof import('./alsModel').ImplicitAlsModel).interactionsFromBaskets(allBaskets);
      const snapshot = implicitAlsModel.fit(interactions, {
        versionId: newVersionId,
        factors: 12,
        iterations: 8,
        seed: 42 + this.versions.length,
      });

      const metrics = params.evaluateFn();

      // Mark previous versions archived
      this.versions.forEach((v) => {
        if (v.record.status === 'active') v.record.status = 'archived';
      });

      const record: ModelVersionRecord = {
        versionId: newVersionId,
        createdAt: snapshot.trainedAt,
        datasetSource: `freshcart_baskets (${allBaskets.length} orders)`,
        status: 'active',
        algorithm: 'Hybrid (Implicit ALS + TF-IDF Content + Dynamic Category Prefs + MMR)',
        metrics,
      };
      this.versions.unshift({ record, alsSnapshot: snapshot });
      this.activeIndex = 0;
      if (this.versions.length > 12) this.versions.pop();

      const job: TrainingJobRecord = {
        jobId: `job_${Date.now()}`,
        startedAt,
        completedAt: new Date().toISOString(),
        durationMs: Number((performance.now() - t0).toFixed(1)),
        status: 'completed',
        triggeredBy: params.triggeredBy,
        promotedVersionId: newVersionId,
        basketsTrained: allBaskets.length,
        metrics,
      };
      this.trainingJobs.unshift(job);
      if (this.trainingJobs.length > 30) this.trainingJobs.pop();

      return { ok: true, job, activeVersion: record };
    } catch (err) {
      // Automatic rollback to previous healthy ALS weights
      implicitAlsModel.loadSnapshot(prevSnapshot);
      const msg = err instanceof Error ? err.message : 'Unknown training error';
      this.recordError('model_retrain', msg);
      const job: TrainingJobRecord = {
        jobId: `job_${Date.now()}`,
        startedAt,
        completedAt: new Date().toISOString(),
        durationMs: Number((performance.now() - t0).toFixed(1)),
        status: 'rolled_back',
        triggeredBy: params.triggeredBy,
        basketsTrained: HISTORICAL_BASKETS.length + (params.extraBaskets?.length || 0),
        error: msg,
      };
      this.trainingJobs.unshift(job);
      return { ok: false, job, activeVersion: this.getActiveVersion(), error: msg };
    }
  }

  rollbackToPreviousVersion(): { ok: boolean; activeVersion: ModelVersionRecord; error?: string } {
    if (this.versions.length < 2) {
      return {
        ok: false,
        activeVersion: this.getActiveVersion(),
        error: 'No previous model version available to roll back to.',
      };
    }
    const nextIdx = this.activeIndex === 0 ? 1 : 0;
    this.versions[this.activeIndex].record.status = 'rolled_back';
    this.activeIndex = nextIdx;
    this.versions[this.activeIndex].record.status = 'active';
    implicitAlsModel.loadSnapshot(this.versions[this.activeIndex].alsSnapshot);
    return { ok: true, activeVersion: this.versions[this.activeIndex].record };
  }
}

export const modelRegistry = new ModelRegistryService();
