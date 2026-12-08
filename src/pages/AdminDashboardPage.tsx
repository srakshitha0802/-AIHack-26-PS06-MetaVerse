import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Camera,
  Cpu,
  Gauge,
  Leaf,
  Lock,
  LogIn,
  Mic,
  MousePointerClick,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AdminAnalyticsPayload, AppRoute } from '../types';
import { ALL_CATEGORIES, CATALOG_RETAILERS, PRODUCTS, QUARANTINED_PRODUCTS } from '../data/products';
import { getLatencyPercentiles, PRECOMPUTED_EVALUATION } from '../engine/recommender';
import { useStore } from '../context/StoreContext';
import { isAuthorizedAdminEmail } from '../lib/adminAuth';

interface AdminDashboardPageProps {
  onNavigate: (route: AppRoute) => void;
}

function buildFallbackAnalytics(): AdminAnalyticsPayload {
  const activeCount = PRODUCTS.filter((p) => p.status === 'active').length;
  const outOfStockCount = PRODUCTS.filter((p) => p.stock <= 0).length;
  return {
    isSimulatedBenchmark: true,
    dataSourceNotice:
      'Live runtime counters reflect this session; historical trend charts and ML benchmarks use the chronological 70/30 offline evaluation over sample demo data.',
    kpis: {
      totalCustomers: 21,
      totalProducts: PRODUCTS.length,
      totalOrders: 27,
      recClicks: 2112,
      recConversionRate: 16.2,
      avgBasketValue: 522,
      voiceCommandsCount: 142,
    },
    latency: getLatencyPercentiles(),
    catalogueHealth: {
      activeCount,
      outOfStockCount,
      quarantinedCount: QUARANTINED_PRODUCTS.length,
      retailersCount: CATALOG_RETAILERS.length,
      sampleDataLabeled: true,
    },
    voiceMetrics: {
      totalCommands: 0,
      transcriptionsAttempted: 0,
      transcriptionFailures: 0,
      cartMutations: 0,
      avgLatencyMs: 0,
      promptInjectionsBlocked: 0,
    },
    visionMetrics: {
      totalScans: 0,
      successfulMatches: 0,
      unrecognizedScans: 0,
      rejectedUploads: 0,
      avgLatencyMs: 0,
    },
    shoppingMetrics: {
      cartAddAttempts: 0,
      cartAddSuccesses: 0,
      cartAddRejections: 0,
      recommendationsDismissed: 0,
      ordersCompleted: 0,
    },
    infraMetrics: {
      uptimeSeconds: 0,
      memoryRssMb: 0,
      heapUsedMb: 0,
      apiErrors: 0,
      rateLimitedRequests: 0,
      externalApiFailures: 0,
      geminiCircuitState: 'CLOSED',
    },
    clicksOverTime: [
      { day: 'Day 1', clicks: 185, conversions: 28, voiceCommands: 14 },
      { day: 'Day 5', clicks: 220, conversions: 34, voiceCommands: 19 },
      { day: 'Day 10', clicks: 265, conversions: 41, voiceCommands: 24 },
      { day: 'Day 15', clicks: 310, conversions: 49, voiceCommands: 28 },
      { day: 'Day 20', clicks: 342, conversions: 56, voiceCommands: 33 },
      { day: 'Day 25', clicks: 378, conversions: 63, voiceCommands: 39 },
      { day: 'Today', clicks: 412, conversions: 71, voiceCommands: 44 },
    ],
    moduleConversions: [
      { module: 'Recommended', rate: 16.4, share: 38 },
      { module: 'Basket Comp.', rate: 19.2, share: 29 },
      { module: 'Voice Agent', rate: 24.8, share: 18 },
      { module: 'Similar Items', rate: 11.6, share: 15 },
    ],
    categoryPopularity: ALL_CATEGORIES.map((c, idx) => ({
      category: c.split(' ')[0],
      purchases: 24 - idx * 2,
      revenue: (24 - idx * 2) * 185,
    })),
    topPurchasedProducts: PRODUCTS.slice(0, 5).map((p, idx) => ({
      productId: p.id,
      name: p.shortName,
      category: p.category,
      units: 18 - idx * 2,
    })),
    topRecommendedProducts: PRODUCTS.slice(0, 5).map((p, idx) => ({
      productId: p.id,
      name: p.shortName,
      ctr: Number((14.8 - idx * 1.1).toFixed(1)),
      conversions: 42 - idx * 5,
    })),
    modelBenchmarks: PRECOMPUTED_EVALUATION,
    recentInteractions: [],
  };
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({ onNavigate }) => {
  const {
    prefs,
    updatePrefs,
    showToast,
    firebaseUser,
    handleGoogleSignIn,
    handleSignOut,
  } = useStore();
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [section, setSection] = useState<'overview' | 'models' | 'monitoring' | 'tuning'>('overview');
  const [data, setData] = useState<AdminAnalyticsPayload>(() => buildFallbackAnalytics());
  const [loading, setLoading] = useState(false);
  const [retraining, setRetraining] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);

  const verifiedEmail = firebaseUser?.email?.toLowerCase() || '';
  const isVerifiedAdmin = Boolean(firebaseUser && isAuthorizedAdminEmail(verifiedEmail));

  const fetchAnalytics = async (selectedRange: 7 | 30 | 90) => {
    if (!isVerifiedAdmin) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/analytics?range=${selectedRange}`, {
        headers: {
          'x-user-email': verifiedEmail,
        },
      });
      if (res.ok) {
        const json = (await res.json()) as AdminAnalyticsPayload;
        setData(json);
      }
    } catch {
      // Keep fallback data if offline
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isVerifiedAdmin) {
      void fetchAnalytics(range);
    }
  }, [range, isVerifiedAdmin]);

  const handleRetrain = async () => {
    if (!isVerifiedAdmin) return;
    setRetraining(true);
    try {
      const res = await fetch('/api/recommendations/retrain', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-email': verifiedEmail,
        },
        body: JSON.stringify({ datasetSource: 'freshcart_live_baskets' }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showToast(json.error || 'Retraining requires verified admin access (403).');
      } else {
        showToast(`Model retrained & promoted: ${json.activeVersion?.versionId || 'new version'}`);
        await fetchAnalytics(range);
      }
    } catch {
      showToast('Unable to reach model retraining endpoint.');
    } finally {
      setRetraining(false);
    }
  };

  const handleRollback = async () => {
    if (!isVerifiedAdmin) return;
    setRollingBack(true);
    try {
      const res = await fetch('/api/models/rollback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-email': verifiedEmail,
        },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showToast(json.error || 'Rollback requires verified admin access and a prior snapshot.');
      } else {
        showToast(`Rolled back active model to ${json.activeVersion?.versionId || 'previous'}`);
        await fetchAnalytics(range);
      }
    } catch {
      showToast('Unable to reach rollback endpoint.');
    } finally {
      setRollingBack(false);
    }
  };

  if (!isVerifiedAdmin) {
    return (
      <div className="min-h-screen bg-bg-light flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-md w-full bg-white border border-border-subtle rounded-3xl p-7 sm:p-8 text-center space-y-5 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-soft-mint text-fresh-green mx-auto flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-fresh-green">Restricted Area · 403</p>
            <h1 className="font-heading font-bold text-2xl text-text-primary">
              Administrator Sign-In Required
            </h1>
            <p className="text-xs text-text-muted leading-relaxed">
              This operations console is isolated from the customer storefront. Please sign in with
              an authorised administrator Google account to continue.
            </p>
          </div>

          {firebaseUser && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
              Currently signed in as <strong>{firebaseUser.email}</strong>, which does not have
              administrator permissions.
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            {firebaseUser ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full py-3 px-4 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-heading font-bold text-xs transition-colors cursor-pointer"
              >
                Sign Out &amp; Switch Account
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white font-heading font-bold text-xs transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                Sign In with Admin Google Account
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-white border border-border-subtle hover:border-fresh-green text-text-primary text-xs font-semibold transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to FreshCart Storefront
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-light flex flex-col lg:flex-row">
      {/* Stitch Admin Left Sidebar */}
      <aside className="lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-border-subtle p-5 flex flex-col justify-between shrink-0">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-fresh-green text-white flex items-center justify-center">
              <Leaf className="w-5 h-5" />
            </div>
            <div>
              <span className="font-heading font-bold text-base text-text-primary block leading-none">
                FreshCart <span className="text-fresh-green">AI</span>
              </span>
              <span className="text-[11px] text-text-muted">ML Analytics Console</span>
            </div>
          </div>

          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto">
            {[
              { id: 'overview' as const, label: 'Performance Overview', icon: BarChart3 },
              { id: 'models' as const, label: 'ML Model Benchmarks', icon: Cpu },
              { id: 'monitoring' as const, label: 'System & Safety Ops', icon: Server },
              { id: 'tuning' as const, label: 'Hybrid Engine Tuning', icon: Sliders },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    section === item.id
                      ? 'bg-soft-mint text-fresh-green'
                      : 'text-text-muted hover:bg-bg-light hover:text-text-primary'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <button
          onClick={() => onNavigate('home')}
          className="mt-6 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border-subtle hover:border-fresh-green text-xs font-bold text-text-primary hover:text-fresh-green transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Return to Storefront
        </button>
      </aside>

      {/* Main Analytics Content */}
      <main className="flex-1 p-5 sm:p-8 max-w-[1280px] space-y-6">
        {/* Top Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary">
              AI Recommendation, Voice &amp; Vision Operations
            </h1>
            <p className="text-xs text-text-muted mt-1">{data.dataSourceNotice}</p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex bg-white border border-border-subtle rounded-xl p-1">
              {([7, 30, 90] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    range === r ? 'bg-fresh-green text-white' : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  {r}D
                </button>
              ))}
            </div>
            <button
              onClick={() => void fetchAnalytics(range)}
              disabled={loading}
              className="p-2.5 rounded-xl bg-white border border-border-subtle hover:border-fresh-green text-text-primary cursor-pointer"
              title="Refresh live analytics"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* KPI Cards Row */}
        <section className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3.5">
          {[
            { label: 'Customers', value: String(data.kpis.totalCustomers), icon: Users },
            { label: 'Products', value: String(data.kpis.totalProducts), icon: Package },
            { label: 'Orders', value: String(data.kpis.totalOrders), icon: ShoppingBag },
            { label: 'Rec Clicks', value: data.kpis.recClicks.toLocaleString(), icon: MousePointerClick },
            { label: 'Rec Conv.', value: `${data.kpis.recConversionRate}%`, icon: TrendingUp },
            { label: 'Avg Basket', value: `₹${data.kpis.avgBasketValue}`, icon: Activity },
            { label: 'Voice Cmds', value: String(data.kpis.voiceCommandsCount), icon: Mic },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="bg-white border border-border-subtle rounded-2xl p-4 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-text-muted">
                  <span className="text-[11px] font-semibold">{kpi.label}</span>
                  <Icon className="w-3.5 h-3.5 text-fresh-green" />
                </div>
                <p className="font-heading font-bold text-xl text-text-primary">{kpi.value}</p>
              </div>
            );
          })}
        </section>

        {/* Live Recommendation Latency SLA Strip */}
        <section className="bg-white border border-border-subtle rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-soft-mint text-fresh-green flex items-center justify-center">
              <Gauge className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="font-heading font-bold text-sm text-text-primary">
                Recommendation Engine API Latency
              </h2>
              <p className="text-[11px] text-text-muted">
                Target SLA &lt; 200ms · Cached hybrid TF-IDF + CF inference ({data.latency.sampleCount}{' '}
                samples)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {[
              { label: 'p50', val: `${data.latency.p50Ms} ms` },
              { label: 'p95', val: `${data.latency.p95Ms} ms` },
              { label: 'p99', val: `${data.latency.p99Ms} ms` },
            ].map((m) => (
              <div key={m.label} className="px-3 py-1.5 rounded-xl bg-bg-light border border-border-subtle text-center">
                <p className="text-[10px] font-bold uppercase text-text-muted">{m.label}</p>
                <p className="font-mono font-bold text-xs text-fresh-green">{m.val}</p>
              </div>
            ))}
          </div>
        </section>

        {section === 'overview' && (
          <>
            {/* Charts Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Clicks, Conversions & Voice Commands Trend */}
              <div className="xl:col-span-7 bg-white border border-border-subtle rounded-2xl p-5 space-y-4">
                <div>
                  <h2 className="font-heading font-bold text-base text-text-primary">
                    Recommendation Clicks, Conversions & Voice Usage
                  </h2>
                  <p className="text-xs text-text-muted">
                    Time-series engagement over the selected {range}-day window
                  </p>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.clicksOverTime}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#6B7280' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="clicks"
                        name="Rec Clicks"
                        stroke="#168653"
                        fill="#E8F5ED"
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="conversions"
                        name="Conversions"
                        stroke="#F59E0B"
                        fill="#FEF3C7"
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="voiceCommands"
                        name="Voice Commands"
                        stroke="#0EA5E9"
                        fill="#E0F2FE"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Category Popularity BarChart */}
              <div className="xl:col-span-5 bg-white border border-border-subtle rounded-2xl p-5 space-y-4">
                <div>
                  <h2 className="font-heading font-bold text-base text-text-primary">
                    Category Popularity (Purchases)
                  </h2>
                  <p className="text-xs text-text-muted">
                    Units sold across all {ALL_CATEGORIES.length} FreshCart aisles
                  </p>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.categoryPopularity.map((c) => ({
                        ...c,
                        shortCat: c.category.split(' ')[0],
                      }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                      <XAxis dataKey="shortCat" tick={{ fontSize: 11, fill: '#6B7280' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} />
                      <Tooltip />
                      <Bar dataKey="purchases" name="Units Purchased" fill="#168653" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Module Conversion Chart + Top Products Tables */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="bg-white border border-border-subtle rounded-2xl p-5 space-y-4">
                <h2 className="font-heading font-bold text-base text-text-primary">
                  Conversion Rate by AI Module (%)
                </h2>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.moduleConversions} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#6B7280' }} />
                      <YAxis
                        type="category"
                        dataKey="module"
                        width={110}
                        tick={{ fontSize: 10, fill: '#111827' }}
                      />
                      <Tooltip />
                      <Bar dataKey="rate" name="Conversion %" fill="#168653" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white border border-border-subtle rounded-2xl p-5 space-y-3">
                <h2 className="font-heading font-bold text-base text-text-primary">
                  Most Purchased Products
                </h2>
                <div className="divide-y divide-border-subtle">
                  {data.topPurchasedProducts.map((p, idx) => (
                    <div key={p.productId} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-mono text-text-muted mr-2">0{idx + 1}</span>
                        <span className="font-semibold text-text-primary">{p.name}</span>
                        <p className="text-[10px] text-text-muted pl-6">{p.category}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-soft-mint text-fresh-green font-bold">
                        {p.units} sold
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-border-subtle rounded-2xl p-5 space-y-3">
                <h2 className="font-heading font-bold text-base text-text-primary">
                  Top Recommended Products
                </h2>
                <div className="divide-y divide-border-subtle">
                  {data.topRecommendedProducts.map((p) => (
                    <div key={p.productId} className="py-2.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-text-primary truncate pr-2">{p.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-fresh-green font-bold">{p.ctr}% CTR</span>
                        <span className="text-text-muted">({p.conversions})</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {section === 'models' && (
          <section className="bg-white border border-border-subtle rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading font-bold text-lg text-text-primary">
                  Offline ML Evaluation — Model Comparison
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  Leakage-free chronological 70% train / 30% test split on historical baskets
                  (simulated benchmark dataset).
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
                Simulated Demo Benchmark
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border-subtle text-text-muted uppercase text-[10px]">
                    <th className="py-3 pr-4">Model Architecture</th>
                    <th className="py-3 px-2.5">P@10</th>
                    <th className="py-3 px-2.5">R@10</th>
                    <th className="py-3 px-2.5">NDCG@10</th>
                    <th className="py-3 px-2.5">MAP@10</th>
                    <th className="py-3 px-2.5">Hit Rate</th>
                    <th className="py-3 px-2.5">Coverage</th>
                    <th className="py-3 px-2.5">Diversity (ILD)</th>
                    <th className="py-3 px-2.5">Avg Latency</th>
                    <th className="py-3 pl-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.modelBenchmarks.map((row) => (
                    <tr key={row.model} className={row.isActive ? 'bg-soft-mint/45' : ''}>
                      <td className="py-3.5 pr-4 font-bold text-text-primary">{row.model}</td>
                      <td className="py-3.5 px-2.5 font-mono">{row.precisionAt10.toFixed(3)}</td>
                      <td className="py-3.5 px-2.5 font-mono">{row.recallAt10.toFixed(3)}</td>
                      <td className="py-3.5 px-2.5 font-mono font-bold text-fresh-green">
                        {row.ndcgAt10.toFixed(3)}
                      </td>
                      <td className="py-3.5 px-2.5 font-mono">{row.mapAt10.toFixed(3)}</td>
                      <td className="py-3.5 px-2.5 font-mono">{row.hitRateAt10}%</td>
                      <td className="py-3.5 px-2.5 font-mono">{row.catalogueCoverage}%</td>
                      <td className="py-3.5 px-2.5 font-mono">{row.diversityScore.toFixed(3)}</td>
                      <td className="py-3.5 px-2.5 font-mono">{row.avgLatencyMs} ms</td>
                      <td className="py-3.5 pl-2.5">
                        {row.isActive ? (
                          <span className="px-2 py-0.5 rounded-md bg-fresh-green text-white font-bold text-[10px]">
                            Active Production
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-bg-light text-text-muted font-semibold text-[10px]">
                            Baseline
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Recommendation Operations, Model Versioning, Retrain & Rollback */}
            {data.recommendationOps && (
              <div className="pt-6 border-t border-border-subtle space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-heading font-bold text-base text-text-primary">
                      Model Lifecycle &amp; Controlled Retraining
                    </h3>
                    <p className="text-xs text-text-muted mt-0.5">
                      Active version:{' '}
                      <strong className="font-mono text-fresh-green">
                        {data.recommendationOps.activeModelVersion.versionId}
                      </strong>{' '}
                      · Dataset: {data.recommendationOps.activeModelVersion.datasetSource} · Cache
                      Hit Rate:{' '}
                      <strong className="tabular-nums">
                        {data.recommendationOps.cacheHitRate}%
                      </strong>{' '}
                      ({data.recommendationOps.cacheHits} hits / {data.recommendationOps.cacheMisses}{' '}
                      misses)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={retraining}
                      onClick={() => void handleRetrain()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-fresh-green hover:bg-fresh-green-dark disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {retraining ? 'Retraining...' : 'Retrain Model'}
                    </button>
                    <button
                      type="button"
                      disabled={rollingBack}
                      onClick={() => void handleRollback()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-border-subtle hover:border-fresh-green disabled:opacity-50 text-text-primary text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {rollingBack ? 'Rolling Back...' : 'Rollback Version'}
                    </button>
                  </div>
                </div>

                {/* Cold-Start & Feedback Telemetry */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl bg-bg-light border border-border-subtle space-y-2">
                    <h4 className="font-heading font-bold text-xs text-text-primary uppercase tracking-wider">
                      Cold-Start Distribution
                    </h4>
                    <dl className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                      <div>
                        <dt className="text-text-muted">Stage 1 (New)</dt>
                        <dd className="font-bold text-text-primary">
                          {data.recommendationOps.coldStartStats.newUsersCount}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-text-muted">Stage 2 (Early)</dt>
                        <dd className="font-bold text-text-primary">
                          {data.recommendationOps.coldStartStats.earlyStageUsersCount}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-text-muted">Stage 3 (Established)</dt>
                        <dd className="font-bold text-fresh-green">
                          {data.recommendationOps.coldStartStats.establishedUsersCount}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-text-muted">New Arrivals / Exposures</dt>
                        <dd className="font-bold text-text-primary">
                          {data.recommendationOps.coldStartStats.newProductsActiveCount} /{' '}
                          {data.recommendationOps.coldStartStats.newProductExposuresTotal}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="p-4 rounded-2xl bg-bg-light border border-border-subtle space-y-2">
                    <h4 className="font-heading font-bold text-xs text-text-primary uppercase tracking-wider">
                      7-Type Feedback Breakdown
                    </h4>
                    <div className="grid grid-cols-2 gap-1.5 text-xs tabular-nums">
                      {Object.entries(data.recommendationOps.feedbackBreakdown).map(([k, v]) => (
                        <div key={k} className="flex justify-between pr-2">
                          <span className="text-text-muted capitalize">
                            {k.replace(/_/g, ' ')}
                          </span>
                          <span className="font-bold text-text-primary">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Segmented Offline Evaluation Table */}
                <div className="space-y-2">
                  <h4 className="font-heading font-bold text-sm text-text-primary">
                    Segmented Offline Evaluation Matrix
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-border-subtle text-text-muted uppercase text-[10px]">
                          <th className="py-2 pr-3">Segment</th>
                          <th className="py-2 px-2">P@10</th>
                          <th className="py-2 px-2">R@10</th>
                          <th className="py-2 px-2">NDCG@10</th>
                          <th className="py-2 px-2">Coverage</th>
                          <th className="py-2 px-2">Diversity</th>
                          <th className="py-2 px-2">Latency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle tabular-nums">
                        {data.recommendationOps.segmentEvaluations.map((seg) => (
                          <tr key={seg.segment}>
                            <td className="py-2.5 pr-3">
                              <p className="font-bold text-text-primary">{seg.segment}</p>
                              <p className="text-[10px] text-text-muted">{seg.notes}</p>
                            </td>
                            <td className="py-2.5 px-2 font-mono">{seg.precisionAt10.toFixed(3)}</td>
                            <td className="py-2.5 px-2 font-mono">{seg.recallAt10.toFixed(3)}</td>
                            <td className="py-2.5 px-2 font-mono font-bold text-fresh-green">
                              {seg.ndcgAt10.toFixed(3)}
                            </td>
                            <td className="py-2.5 px-2 font-mono">{seg.coveragePct}%</td>
                            <td className="py-2.5 px-2 font-mono">
                              {seg.diversityScore.toFixed(3)}
                            </td>
                            <td className="py-2.5 px-2 font-mono">{seg.avgLatencyMs} ms</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Model Versions & Training Logs */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl bg-bg-light border border-border-subtle space-y-2">
                    <h4 className="font-heading font-bold text-xs text-text-primary uppercase tracking-wider">
                      Registered Model Versions ({data.recommendationOps.modelVersions.length})
                    </h4>
                    <div className="divide-y divide-border-subtle text-xs">
                      {data.recommendationOps.modelVersions.slice(0, 5).map((v) => (
                        <div key={v.versionId} className="py-2 flex items-center justify-between">
                          <div>
                            <p className="font-mono font-bold text-text-primary">{v.versionId}</p>
                            <p className="text-[10px] text-text-muted">{v.algorithm}</p>
                          </div>
                          <span className="font-mono text-[11px] font-bold text-fresh-green">
                            {v.status} · NDCG {v.metrics.ndcgAt10.toFixed(3)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-bg-light border border-border-subtle space-y-2">
                    <h4 className="font-heading font-bold text-xs text-text-primary uppercase tracking-wider">
                      Training &amp; Error Logs
                    </h4>
                    {data.recommendationOps.trainingLogs.length === 0 ? (
                      <p className="text-xs text-text-muted">
                        No manual retrain jobs executed in this session yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-border-subtle text-xs">
                        {data.recommendationOps.trainingLogs.slice(0, 5).map((log) => (
                          <div key={log.jobId} className="py-2 flex items-center justify-between">
                            <div>
                              <p className="font-mono font-bold text-text-primary">
                                {log.promotedVersionId || log.jobId}
                              </p>
                              <p className="text-[10px] text-text-muted">
                                {log.basketsTrained} baskets · {log.durationMs}ms · by{' '}
                                {log.triggeredBy}
                              </p>
                            </div>
                            <span className="font-bold text-fresh-green">{log.status}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {section === 'monitoring' && (
          <section className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {/* Catalogue Data Quality */}
              <div className="bg-white border border-border-subtle rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-fresh-green">
                  <Package className="w-4 h-4" />
                  <h2 className="font-heading font-bold text-sm text-text-primary">
                    Catalogue Quality
                  </h2>
                </div>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Active Canonical SKUs</dt>
                    <dd className="font-mono font-bold text-text-primary">
                      {data.catalogueHealth.activeCount}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Out of Stock SKUs</dt>
                    <dd className="font-mono font-bold text-amber-700">
                      {data.catalogueHealth.outOfStockCount}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Quarantined Records</dt>
                    <dd className="font-mono font-bold text-fresh-green">
                      {data.catalogueHealth.quarantinedCount}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Sample Retailers</dt>
                    <dd className="font-mono font-bold text-text-primary">
                      {data.catalogueHealth.retailersCount}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Live Voice Metrics */}
              <div className="bg-white border border-border-subtle rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-fresh-green">
                  <Mic className="w-4 h-4" />
                  <h2 className="font-heading font-bold text-sm text-text-primary">
                    Voice Agent (Live)
                  </h2>
                </div>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Commands Processed</dt>
                    <dd className="font-mono font-bold">{data.voiceMetrics.totalCommands}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Cart Mutations</dt>
                    <dd className="font-mono font-bold text-fresh-green">
                      {data.voiceMetrics.cartMutations}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Avg Voice Latency</dt>
                    <dd className="font-mono font-bold">{data.voiceMetrics.avgLatencyMs} ms</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Prompt Injections Blocked</dt>
                    <dd className="font-mono font-bold text-red-600">
                      {data.voiceMetrics.promptInjectionsBlocked}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Live Visual Search Metrics */}
              <div className="bg-white border border-border-subtle rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-fresh-green">
                  <Camera className="w-4 h-4" />
                  <h2 className="font-heading font-bold text-sm text-text-primary">
                    Visual Search (Live)
                  </h2>
                </div>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Total Scans</dt>
                    <dd className="font-mono font-bold">{data.visionMetrics.totalScans}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Matched Scans</dt>
                    <dd className="font-mono font-bold text-fresh-green">
                      {data.visionMetrics.successfulMatches}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Rejected Unsafe Uploads</dt>
                    <dd className="font-mono font-bold text-amber-700">
                      {data.visionMetrics.rejectedUploads}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Avg Vision Latency</dt>
                    <dd className="font-mono font-bold">{data.visionMetrics.avgLatencyMs} ms</dd>
                  </div>
                </dl>
              </div>

              {/* Infrastructure & Safety */}
              <div className="bg-white border border-border-subtle rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-fresh-green">
                  <ShieldCheck className="w-4 h-4" />
                  <h2 className="font-heading font-bold text-sm text-text-primary">
                    Runtime &amp; Resilience
                  </h2>
                </div>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Gemini Circuit Breaker</dt>
                    <dd className="font-mono font-bold text-fresh-green">
                      {data.infraMetrics.geminiCircuitState}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Heap / RSS Memory</dt>
                    <dd className="font-mono font-bold">
                      {data.infraMetrics.heapUsedMb} / {data.infraMetrics.memoryRssMb} MB
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">Rate-Limited Requests</dt>
                    <dd className="font-mono font-bold">{data.infraMetrics.rateLimitedRequests}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-text-muted">API Errors / Cart Rejections</dt>
                    <dd className="font-mono font-bold">
                      {data.infraMetrics.apiErrors} / {data.shoppingMetrics.cartAddRejections}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </section>
        )}

        {section === 'tuning' && (
          <section className="bg-white border border-border-subtle rounded-2xl p-6 space-y-6 max-w-2xl">
            <div>
              <h2 className="font-heading font-bold text-lg text-text-primary">
                Live Hybrid Recommender Weight Tuning
              </h2>
              <p className="text-xs text-text-muted mt-0.5">
                Adjusting these weights immediately re-ranks the customer storefront’s hybrid
                recommendation shelves.
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs font-bold">
                <span>Collaborative Filtering (ALS) Weight: {prefs.hybridCfWeight}%</span>
                <span className="text-fresh-green">
                  Content-Based (TF-IDF) Weight: {100 - prefs.hybridCfWeight}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={prefs.hybridCfWeight}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  updatePrefs({ hybridCfWeight: val });
                  showToast(`Updated Hybrid Blend to ${val}% CF / ${100 - val}% TF-IDF`);
                }}
                className="w-full accent-fresh-green cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between p-4 rounded-xl bg-bg-light border border-border-subtle cursor-pointer">
                <span className="text-xs font-bold text-text-primary">
                  Enable Collaborative Filtering
                </span>
                <input
                  type="checkbox"
                  checked={prefs.collaborativeFiltering}
                  onChange={(e) => updatePrefs({ collaborativeFiltering: e.target.checked })}
                  className="w-4 h-4 accent-fresh-green"
                />
              </label>
              <label className="flex items-center justify-between p-4 rounded-xl bg-bg-light border border-border-subtle cursor-pointer">
                <span className="text-xs font-bold text-text-primary">
                  Show Explainable AI Badges
                </span>
                <input
                  type="checkbox"
                  checked={prefs.showAiExplanations}
                  onChange={(e) => updatePrefs({ showAiExplanations: e.target.checked })}
                  className="w-4 h-4 accent-fresh-green"
                />
              </label>
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
