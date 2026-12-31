export const PUBLIC_PRODUCT_ANALYTICS_REPORT_RPC = 'get_public_product_analytics_report';

export interface ProductRate {
  readonly total: number;
  readonly completed: number;
}

export interface ProductBreakdownRow {
  readonly key: string;
  readonly total?: number;
  readonly entered?: number;
  readonly completed?: number;
  readonly coverage?: string;
  readonly share?: string;
}

export interface ProductGrowth {
  readonly current: number;
  readonly previous: number;
  readonly new: number;
  readonly retained: number;
  readonly resurrected: number;
  readonly churned: number;
  readonly quickRatio: number | null;
}

export interface ProductDistributionBucket {
  readonly key: string;
  readonly total: number;
}

export interface ProductDistribution {
  readonly total: number;
  readonly buckets: readonly ProductDistributionBucket[];
}

export interface ProductActivity {
  readonly sevenDays: ProductDistribution | null;
  readonly twentyEightDays: ProductDistribution | null;
}

export interface ProductCohortCell {
  readonly offset: number;
  readonly active: number | null;
}

export interface ProductCohortRow {
  readonly key: string;
  readonly total?: number;
  readonly cells?: readonly ProductCohortCell[];
}

export interface ProductHistoryPoint {
  readonly endDate: string;
  readonly active?: { readonly current: number; readonly previous: number; readonly returning: number } | null;
  readonly activation?: ProductRate | null;
  readonly retention?: ProductRate | null;
  readonly taskRate?: ProductRate | null;
}

export interface ProductPractice {
  readonly active: number | null;
  readonly sevenDays: ProductDistribution | null;
  readonly twentyEightDays: ProductDistribution | null;
  readonly streaks: ProductDistribution | null;
  readonly minutes: ProductDistribution | null;
}

export interface ProductTaskRow extends ProductBreakdownRow {
  readonly failed?: number;
  readonly cancelled?: number;
  readonly missing?: number;
  readonly applied?: number;
  readonly print_opened?: number;
}

export interface ProductAnalyticsShortfalls {
  readonly activation?: number | null;
  readonly retention?: number | null;
  readonly acquisition?: Readonly<Record<string, number>> | null;
  readonly tasks?: Readonly<Record<string, number>> | null;
  readonly taskDevices?: Readonly<Record<string, number>> | null;
  readonly reasons?: Readonly<Record<string, number>> | null;
  readonly durations?: Readonly<Record<string, number>> | null;
  readonly features?: Readonly<Record<string, number>> | null;
  readonly firstTasks?: number | null;
  readonly retentionWeeks?: Readonly<Record<string, number>> | null;
}

export interface ProductAnalyticsReport {
  readonly version: 1;
  readonly startDate: string | null;
  readonly endDate: string;
  readonly generatedAt: string;
  readonly hasFullWindow: boolean;
  readonly hasPriorWindow: boolean;
  readonly hasActivationWindow: boolean;
  readonly hasRetentionWindow: boolean;
  readonly active: { readonly current: number; readonly previous: number; readonly returning: number };
  readonly activation: ProductRate | null;
  readonly retention: ProductRate | null;
  readonly earlyActivation?: ProductRate | null;
  readonly earlyActive?: { readonly current: number } | null;
  readonly shortfalls?: ProductAnalyticsShortfalls | null;
  readonly previous: {
    readonly activation: ProductRate | null;
    readonly retention: ProductRate | null;
    readonly tasks: readonly ProductTaskRow[];
  } | null;
  readonly retentionWeeks: readonly ProductBreakdownRow[];
  readonly firstTasks: readonly ProductBreakdownRow[] | null;
  readonly acquisition: ProductGroups;
  readonly tasks: readonly ProductTaskRow[];
  readonly taskDevices: ProductGroups;
  readonly reasons: ProductGroups;
  readonly durations: ProductGroups;
  readonly features: readonly ProductBreakdownRow[];
  readonly history?: readonly ProductHistoryPoint[];
  readonly growth?: ProductGrowth | null;
  readonly activity?: ProductActivity | null;
  readonly cohorts?: readonly ProductCohortRow[];
  readonly firstValue?: ProductDistribution | null;
  readonly firstSources?: readonly ProductBreakdownRow[] | null;
  readonly versions?: readonly ProductBreakdownRow[] | null;
  readonly featureUsage?: readonly ProductBreakdownRow[];
  readonly practice?: ProductPractice | null;
}

type ProductGroups = Readonly<Record<string, readonly ProductBreakdownRow[] | null>>;

export function readProductAnalyticsReport(data: unknown): ProductAnalyticsReport | null {
  if (data === null) return null;
  if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1
    || !('generatedAt' in data) || typeof data.generatedAt !== 'string' || !Number.isFinite(Date.parse(data.generatedAt))
    || !('endDate' in data) || typeof data.endDate !== 'string'
    || !('tasks' in data) || !Array.isArray(data.tasks)
    || !('features' in data) || !Array.isArray(data.features)
    || !('active' in data) || !data.active || typeof data.active !== 'object') {
    throw new Error('Invalid product analytics report');
  }
  return data as ProductAnalyticsReport;
}
