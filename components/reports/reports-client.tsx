'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Database,
  Download,
  FileBarChart,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Target,
  TrendingUp,
} from 'lucide-react';
import { Badge } from '@/components/ui/status-badge';
import { EmptyState } from '@/components/ui/empty-state';
import { MetricCard } from '@/components/ui/metric-card';
import { downloadCsv } from '@/lib/csv';
import {
  cn,
  formatDate,
  formatNumber,
} from '@/lib/format';
import type { ReportBundle, SessionUser } from '@/lib/types';

type TabId = 'scope' | 'compliance' | 'top' | 'breaches';

const SQL_FILES: Record<TabId, string> = {
  scope: 'scope',
  compliance: 'compliance',
  top: 'top',
  breaches: 'breaches',
};

const tabConcepts: Record<TabId, string[]> = {
  scope: ['VIEW', 'JOIN', 'GROUP BY', 'HAVING', 'AVG'],
  compliance: ['VIEW', 'LEFT JOIN', 'COALESCE', 'CASE'],
  top: ['GROUP BY', 'HAVING', 'ORDER BY', 'LIMIT'],
  breaches: ['SUBQUERY', 'IN', 'HAVING', 'CORRELATED'],
};

export function ReportsClient({
  session,
  bundle,
  departmentId,
}: {
  session: SessionUser;
  bundle: ReportBundle;
  departmentId: number | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>('scope');
  const [pending, startTransition] = useTransition();

  const [table, setTable] = useState<{
    columns: string[];
    rows: unknown[][];
  } | null>(null);
  const [sqlText, setSqlText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const summary = useMemo(() => {
    const emissions = bundle.compliance.reduce(
      (total, row) => total + row.ytd_emissions,
      0,
    );
    const compliant = bundle.compliance.filter(
      (row) => row.status === 'Compliant',
    ).length;
    return {
      emissions,
      compliant,
      breaches: bundle.cap_breaches.length,
      departments: bundle.compliance.length,
    };
  }, [bundle]);

  const tabs: Array<{
    id: TabId;
    label: string;
    count: number;
    icon: typeof Layers;
  }> = [
    {
      id: 'scope',
      label: 'Scope breakdown',
      count: bundle.scope_breakdown.length,
      icon: Layers,
    },
    {
      id: 'compliance',
      label: 'Compliance',
      count: bundle.compliance.length,
      icon: ShieldCheck,
    },
    {
      id: 'top',
      label: 'Top emitters',
      count: bundle.top_emitters.length,
      icon: TrendingUp,
    },
    {
      id: 'breaches',
      label: 'Cap breaches',
      count: bundle.cap_breaches.length,
      icon: AlertTriangle,
    },
  ];

  const activeTab = tabs.find((item) => item.id === tab) ?? tabs[0];

  const getParams = (tabId: TabId): unknown[] => {
    switch (tabId) {
      case 'top':
        return [departmentId, departmentId, bundle.threshold];
      default:
        return [departmentId, departmentId];
    }
  };

  const runReport = async (tabId: TabId) => {
    const file = SQL_FILES[tabId];
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/reports/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file, params: getParams(tabId) }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Request failed');
      }
      const data = await res.json();
      // mysql2 returns rows as objects keyed by column name; the table body
      // and the CSV export both expect positional arrays.
      const rows = (data.rows as Record<string, unknown>[]).map((row) =>
        Array.isArray(row)
          ? row
          : (data.columns as string[]).map((column) => row[column]),
      );
      setTable({ columns: data.columns, rows });
      setSqlText(data.sql);
    } catch (err: any) {
      setError(err.message || 'Failed to load report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runReport(tab);
  }, [tab, departmentId, bundle.threshold]);

  const handleDownload = () => {
    const date = new Date().toISOString().slice(0, 10);
    if (!table || table.rows.length === 0) return;
    downloadCsv(
      `ecotrace-${tab}-${date}.csv`,
      table.columns,
      table.rows as (string | number | null | undefined)[][],
    );
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="eyebrow">Analytics · MySQL</p>
          <h1 className="mt-2 text-[2rem] font-semibold leading-tight tracking-tight sm:text-[2.35rem]">
            Reports & SQL insights
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-500">
            Four live reports built on views, joins, aggregates and subqueries.
            Every figure below is generated from SQL files in
            <code className="font-mono text-ink-400">db/queries/</code> at
            request time. Edit a <code className="font-mono text-ink-400">.sql</code>
            file, save, and refresh to see the table change.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="badge border-brand-200 bg-brand-50 text-brand-800">
              <Building2 className="h-3.5 w-3.5" />
              {bundle.scope_label}
            </span>
            <span className="badge border-ink-200 bg-white text-ink-500">
              <Database className="h-3.5 w-3.5" />
              5 tables · 3 views
            </span>
            <span className="badge border-ink-200 bg-white text-ink-500">
              Snapshot {formatDate(bundle.generated_at, true)} UTC
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              startTransition(() => {
                router.refresh();
              })
            }
            disabled={pending}
            className="btn-secondary"
          >
            <RefreshCw className={cn('h-4 w-4', pending && 'animate-spin')} />
            {pending ? 'Refreshing…' : 'Refresh data'}
          </button>
          <button type="button" onClick={handleDownload} className="btn-primary">
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Reported emissions"
          value={formatNumber(summary.emissions)}
          suffix="kg CO2e"
          helper="Year-to-date across visible departments."
          icon={BarChart3}
          accent="brand"
        />
        <MetricCard
          label="Compliant"
          value={`${summary.compliant}/${summary.departments}`}
          suffix="departments"
          helper="Based on the compliance_summary view."
          icon={CheckCircle2}
          accent={summary.compliant === summary.departments ? 'brand' : 'amber'}
        />
        <MetricCard
          label="Top-emitter threshold"
          value={formatNumber(bundle.threshold)}
          suffix="kg"
          helper="HAVING filter used by the ranking report."
          icon={Target}
          accent="sky"
        />
        <MetricCard
          label="Cap breaches"
          value={String(summary.breaches)}
          suffix="departments"
          helper="Detected with a correlated IN subquery."
          icon={AlertTriangle}
          accent={summary.breaches > 0 ? 'amber' : 'brand'}
        />
      </section>

      <section className="card overflow-hidden">
        <div className="scrollbar-thin overflow-x-auto border-b border-ink-100 px-3 pt-3">
          <div className="flex min-w-max gap-1">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = item.id === tab;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={cn(
                    'relative flex items-center gap-2 rounded-t-xl px-3.5 py-3 text-[12px] font-semibold transition',
                    active
                      ? 'bg-brand-50/80 text-brand-800'
                      : 'text-ink-500 hover:bg-ink-50 hover:text-ink-800',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px]',
                      active
                        ? 'bg-brand-200/70 text-brand-800'
                        : 'bg-ink-100 text-ink-500',
                    )}
                  >
                    {item.count}
                  </span>
                  {active ? (
                    <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand-600" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-3 border-b border-ink-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-semibold">{activeTab.label}</h2>
              {tabConcepts[tab].map((concept) => (
                <Badge key={concept} tone="neutral" className="font-mono text-[9.5px]">
                  {concept}
                </Badge>
              ))}
            </div>
            <p className="mt-1.5 text-xs leading-5 text-ink-500">
              {tab === 'scope' &&
                'Average and total emissions per department per GHG scope, from the dept_scope_summary view.'}
              {tab === 'compliance' &&
                'Cap utilisation and compliance status, calculated with COALESCE and CASE.'}
              {tab === 'top' &&
                `Departments whose YTD total is at least ${formatNumber(bundle.threshold)} kg, ranked with HAVING and ORDER BY.`}
              {tab === 'breaches' &&
                'Departments whose YTD emissions exceed their own cap, found through a correlated IN subquery.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownload}
            className="btn-ghost shrink-0 self-start text-[11px] sm:self-auto"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
        </div>

        <div className="scrollbar-thin overflow-x-auto">
          {loading && (
            <div className="p-5 flex items-center gap-2 text-ink-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading report…
            </div>
          )}
          {error && (
            <div className="p-5 text-ink-500">
              Error loading report: {error}
            </div>
          )}
          {table && table.rows.length > 0 && (
            <table className="table-base">
              <thead>
                <tr>
                  {table.columns.map((col) => (
                    <th key={col}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, rowIdx) => (
                  <tr key={rowIdx}>
                    {row.map((cell, colIdx) => (
                      <td key={colIdx}>
                        {cell === null || cell === undefined ? '' : String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {table && table.rows.length === 0 && (
            <div className="p-5">
              <EmptyState
                icon={<Layers className="h-5 w-5" />}
                title="No rows returned"
                description={
                  'The SQL query returned no rows for the current department filter.'
                }
              />
            </div>
          )}
        </div>

        <div className="border-t border-ink-100 bg-ink-50/60">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3.5 text-[11px] font-semibold text-ink-600 transition hover:text-ink-900">
              <FileBarChart className="h-3.5 w-3.5" />
              View SQL executed for this report
              <span className="ml-auto text-[10px] font-normal text-ink-400 group-open:hidden">
                Expand
              </span>
            </summary>
            <pre className="scrollbar-thin max-h-[360px] overflow-auto border-t border-ink-200/70 bg-ink-950 px-5 py-4 text-[10.5px] leading-5 text-brand-100/85">
              <code>{sqlText}</code>
            </pre>
          </details>
        </div>
      </section>

      <div className="flex flex-col gap-2 rounded-2xl border border-ink-200/80 bg-white px-5 py-4 text-[11px] leading-5 text-ink-500 sm:flex-row sm:items-center sm:justify-between">
        <span className="flex items-center gap-2">
          <Database className="h-4 w-4 text-brand-600" />
          Reports run against MySQL · role scope:{' '}
          <span className="font-medium text-ink-700">
            {session.role === 'auditor' ? 'all departments' : session.deptName}
          </span>
        </span>
        <span className="font-mono text-[10px] text-ink-400">
          dept_scope_summary · compliance_summary · carbon_credits
        </span>
      </div>
    </div>
  );
}
