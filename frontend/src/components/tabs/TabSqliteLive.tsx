import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Database, Lock, Play, RefreshCw, Terminal } from 'lucide-react';
import { useSmartShelfStore } from '../../store/useSmartShelfStore';
import { SqlQueryResult } from '../../types/smartshelf';

type TableName = 'skus' | 'slots' | 'events' | 'power_snapshots' | 'whatsapp_alerts';

const TABLE_QUERIES: Record<TableName, string> = {
  slots: 'SELECT * FROM slots ORDER BY slot_id ASC',
  events: 'SELECT * FROM events ORDER BY rowid DESC LIMIT 50',
  skus: 'SELECT * FROM skus ORDER BY context ASC, abc_class ASC, id ASC',
  power_snapshots: 'SELECT * FROM power_snapshots ORDER BY id DESC LIMIT 30',
  whatsapp_alerts: 'SELECT * FROM whatsapp_alerts ORDER BY id DESC LIMIT 30',
};

const QUICK_PRESET_QUERIES: { label: string; sql: string }[] = [
  {
    label: 'Ver últimos eventos',
    sql: 'SELECT event_uid, slot_id, route, delta_m_g, delta_qty, k_hat, ROUND(confidence,4) AS conf, ROUND(chi2,3) AS chi2, resolved, timestamp FROM events ORDER BY rowid DESC LIMIT 20',
  },
  {
    label: 'Ver SKUs bajo mínimo',
    sql: "SELECT code, name, context, abc_class, mode, stock_qty, stock_grams, min_threshold, supplier_name FROM skus WHERE (mode='DISCRETE' AND stock_qty <= min_threshold) OR (mode='BULK' AND stock_grams <= min_threshold) ORDER BY abc_class ASC",
  },
  {
    label: 'Auditar snapshots de apagón',
    sql: 'SELECT id, hub_id, slot_id, saved_mass_g, saved_qty, reconciled, snapshot_time FROM power_snapshots ORDER BY id DESC LIMIT 18',
  },
  {
    label: 'Join Slots + SKUs Clase A',
    sql: 'SELECT s.slot_id, k.code, k.name, s.cell_capacity_kg AS cap_kg, s.tare_g, s.current_mass_g, s.state, s.led_color FROM slots s JOIN skus k ON k.id = s.sku_id ORDER BY s.slot_id ASC',
  },
];

function getRowIdentity(table: TableName, row: Record<string, unknown>, idx: number): string {
  if (table === 'events' && row.event_uid) return String(row.event_uid);
  if (table === 'slots' && row.slot_id) return `${row.slot_id}:${row.current_mass_g}:${row.state}`;
  if (row.id !== undefined) return `${table}:${row.id}:${row.stock_qty ?? ''}:${row.reconciled ?? ''}`;
  return `${table}:${idx}`;
}

export const TabSqliteLive: React.FC = () => {
  const stateVersion = useSmartShelfStore((s) => s.stateVersion);
  const runSqlQuery = useSmartShelfStore((s) => s.runSqlQuery);

  const [selectedTable, setSelectedTable] = useState<TableName>('events');
  const [liveTableData, setLiveTableData] = useState<SqlQueryResult | null>(null);
  const [highlightedKeys, setHighlightedKeys] = useState<Set<string>>(new Set());

  const [customSql, setCustomSql] = useState<string>(QUICK_PRESET_QUERIES[0].sql);
  const [consoleResult, setConsoleResult] = useState<SqlQueryResult | null>(null);
  const [consoleError, setConsoleError] = useState<string | null>(null);
  const [isRunningConsole, setIsRunningConsole] = useState<boolean>(false);

  const seenKeysRef = useRef<Record<TableName, Set<string>>>({
    skus: new Set(),
    slots: new Set(),
    events: new Set(),
    power_snapshots: new Set(),
    whatsapp_alerts: new Set(),
  });

  const refreshTable = useCallback(
    async (table: TableName, detectNewRows: boolean) => {
      try {
        const res = await runSqlQuery(TABLE_QUERIES[table], 120);
        setLiveTableData(res);

        const currentKeys = new Set<string>();
        const newlyInserted = new Set<string>();
        const prevSeen = seenKeysRef.current[table];

        res.rows.forEach((r, idx) => {
          const key = getRowIdentity(table, r, idx);
          currentKeys.add(key);
          if (detectNewRows && prevSeen.size > 0 && !prevSeen.has(key)) {
            newlyInserted.add(key);
          }
        });

        seenKeysRef.current[table] = currentKeys;

        if (newlyInserted.size > 0) {
          setHighlightedKeys(newlyInserted);
          window.setTimeout(() => {
            setHighlightedKeys(new Set());
          }, 1800);
        }
      } catch {
        // Ignore transient offline error
      }
    },
    [runSqlQuery]
  );

  // Refresh live table automatically whenever table selector or 3D/WS stateVersion changes
  useEffect(() => {
    refreshTable(selectedTable, true);
  }, [selectedTable, stateVersion, refreshTable]);

  const handleRunCustomSql = async (sqlToExecute?: string) => {
    const q = sqlToExecute ?? customSql;
    setIsRunningConsole(true);
    setConsoleError(null);
    try {
      const res = await runSqlQuery(q, 200);
      setConsoleResult(res);
    } catch (err) {
      setConsoleError(err instanceof Error ? err.message : 'Error ejecutando consulta SQL');
      setConsoleResult(null);
    } finally {
      setIsRunningConsole(false);
    }
  };

  const tables: { id: TableName; label: string }[] = [
    { id: 'events', label: 'events' },
    { id: 'slots', label: 'slots' },
    { id: 'skus', label: 'skus' },
    { id: 'power_snapshots', label: 'power_snapshots' },
    { id: 'whatsapp_alerts', label: 'whatsapp_alerts' },
  ];

  return (
    <div className="space-y-4 pb-6">
      {/* ================================================================= */}
      {/* 1. SQLite WAL File Header Banner                                  */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/20 p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Database className="w-5 h-5 text-cyan-400 shrink-0" />
          <div>
            <div className="text-xs font-bold text-slate-100 font-mono">
              backend/smartshelf_v3.db · <span className="text-emerald-300">WAL Mode Activo</span>
            </div>
            <div className="text-[11px] text-slate-400">
              Sincronizado en tiempo real con cada acción 3D · Las filas nuevas/modificadas destellan en verde
            </div>
          </div>
        </div>
        <button
          onClick={() => refreshTable(selectedTable, false)}
          className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 transition"
        >
          <RefreshCw className="w-3 h-3 text-cyan-400" />
          Refrescar
        </button>
      </div>

      {/* ================================================================= */}
      {/* 2. Live 5-Table Browser with Green Row Flash                      */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {tables.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setHighlightedKeys(new Set());
                  setSelectedTable(t.id);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold transition ${
                  selectedTable === t.id
                    ? 'bg-cyan-600 text-white shadow'
                    : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {liveTableData && (
            <span className="text-[11px] font-mono text-slate-400">
              {liveTableData.row_count} filas · {liveTableData.elapsed_ms} ms
            </span>
          )}
        </div>

        <div className="max-h-60 overflow-auto rounded-lg border border-slate-800 bg-slate-950">
          {liveTableData && liveTableData.columns.length > 0 ? (
            <table className="w-full text-left text-[11px] font-mono whitespace-nowrap">
              <thead className="sticky top-0 bg-slate-900 text-slate-300 border-b border-slate-800">
                <tr>
                  {liveTableData.columns.map((col) => (
                    <th key={col} className="py-1.5 px-2.5 font-semibold">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {liveTableData.rows.map((row, rIdx) => {
                  const rowKey = getRowIdentity(selectedTable, row, rIdx);
                  const isHighlighted = highlightedKeys.has(rowKey);
                  return (
                    <tr
                      key={rowKey}
                      className={`transition-colors duration-700 ${
                        isHighlighted
                          ? 'bg-emerald-500/30 text-emerald-100'
                          : 'hover:bg-slate-900/70 text-slate-300'
                      }`}
                    >
                      {liveTableData.columns.map((col) => (
                        <td key={col} className="py-1.5 px-2.5 max-w-[260px] truncate">
                          {String(row[col] ?? '')}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="p-4 text-xs text-slate-400 text-center">
              Tabla `{selectedTable}` sin registros aún (ejecuta una acción en el visor 3D).
            </div>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 3. Consola SQL Interactiva (Read-Only URI mode=ro + query_only)   */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5 text-emerald-400" />
            Consola SQL Interactiva (`/api/sql`)
          </h3>
          <span className="flex items-center gap-1 text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 rounded px-2 py-0.5">
            <Lock className="w-3 h-3" />
            URI mode=ro + query_only=ON
          </span>
        </div>

        {/* Quick Preset Query Buttons */}
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PRESET_QUERIES.map((preset) => (
            <button
              key={preset.label}
              onClick={() => {
                setCustomSql(preset.sql);
                handleRunCustomSql(preset.sql);
              }}
              className="rounded-md border border-slate-700 bg-slate-950 hover:border-cyan-500/50 hover:text-cyan-200 px-2 py-1 text-[11px] text-slate-300 transition"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <textarea
          rows={3}
          value={customSql}
          onChange={(e) => setCustomSql(e.target.value)}
          spellCheck={false}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 font-mono text-xs text-emerald-200 focus:border-cyan-400 focus:outline-none"
          placeholder="Escribe una consulta SELECT sobre smartshelf_v3.db..."
        />

        <div className="flex items-center justify-between">
          <span className="text-[10px] text-slate-400">
            Solo consultas `SELECT` permitidas (comandos `DROP`/`DELETE`/`UPDATE` son rechazados).
          </span>
          <button
            onClick={() => handleRunCustomSql()}
            disabled={isRunningConsole}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-1.5 text-xs font-bold text-white shadow transition"
          >
            <Play className="w-3.5 h-3.5" />
            {isRunningConsole ? 'Ejecutando...' : 'Ejecutar SELECT'}
          </button>
        </div>

        {consoleError && (
          <div className="rounded-lg border border-red-500/50 bg-red-950/40 p-2.5 text-xs font-mono text-red-200">
            Bloqueado / Error SQL: {consoleError}
          </div>
        )}

        {consoleResult && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-cyan-300">
              <span>Resultado: {consoleResult.row_count} fila(s)</span>
              <span>Tiempo motor SQLite: {consoleResult.elapsed_ms} ms</span>
            </div>
            <div className="max-h-52 overflow-auto rounded-lg border border-slate-800 bg-slate-950">
              <table className="w-full text-left text-[11px] font-mono whitespace-nowrap">
                <thead className="sticky top-0 bg-slate-900 text-slate-300 border-b border-slate-800">
                  <tr>
                    {consoleResult.columns.map((c) => (
                      <th key={c} className="py-1.5 px-2.5">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {consoleResult.rows.map((r, idx) => (
                    <tr key={idx} className="hover:bg-slate-900/60 text-slate-200">
                      {consoleResult.columns.map((c) => (
                        <td key={c} className="py-1.5 px-2.5 max-w-[260px] truncate">
                          {String(r[c] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
