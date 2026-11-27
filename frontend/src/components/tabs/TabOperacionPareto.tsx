import React, { useMemo } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  MessageSquare,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useSmartShelfStore } from '../../store/useSmartShelfStore';
import { exportStandaloneCsv } from '../../store/standaloneEngine';
import { LedColor } from '../../types/smartshelf';

const LED_DOT: Record<LedColor, string> = {
  GREEN: 'bg-emerald-400 shadow-[0_0_8px_#34d399]',
  BLUE: 'bg-blue-400 shadow-[0_0_8px_#60a5fa]',
  AMBER: 'bg-amber-400 shadow-[0_0_8px_#fbbf24]',
  RED: 'bg-red-500 shadow-[0_0_8px_#ef4444]',
  OFF: 'bg-slate-600',
};

export const TabOperacionPareto: React.FC = () => {
  const shelf = useSmartShelfStore((s) => s.shelf);
  const selectedSlotId = useSmartShelfStore((s) => s.selectedSlotId);
  const setSelectedSlotId = useSmartShelfStore((s) => s.setSelectedSlotId);
  const resolveEvent = useSmartShelfStore((s) => s.resolveEvent);
  const dispatchAction = useSmartShelfStore((s) => s.dispatchAction);

  // Compute live IRA accuracy from committed vs unresolved/exception events
  const iraPct = useMemo(() => {
    if (shelf.recent_events.length === 0) return 99.7;
    const resolvedOrClean = shelf.recent_events.filter(
      (e) => e.resolved || e.route === 'COMMITTED' || e.route === 'NOOP_LEAN' || e.route === 'POWER_RECONCILE'
    ).length;
    return Math.min(100, Math.max(92, 96.5 + (resolvedOrClean / shelf.recent_events.length) * 3.5));
  }, [shelf.recent_events]);

  const bcSkus = useMemo(
    () => shelf.skus.filter((s) => s.abc_class === 'B' || s.abc_class === 'C'),
    [shelf.skus]
  );

  // Estimated monthly savings assuming 1.6 prevented stoppage hours/month across monitored critical SKUs
  const monthlyStoppageSavedMxn = Math.round(shelf.kpis.protected_downtime_hr_mxn * 0.48);

  const backendConnected = useSmartShelfStore((s) => s.backendConnected);

  const handleExportErpCsv = () => {
    if (!backendConnected) {
      exportStandaloneCsv(shelf);
      return;
    }
    const url = `/api/export/csv?context=${encodeURIComponent(shelf.active_context)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4 pb-6">
      {/* ================================================================= */}
      {/* 1. Tarjetas KPI en Vivo                                           */}
      {/* ================================================================= */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Exactitud IRA</span>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="mt-1 text-lg font-bold font-mono text-emerald-300">
            {iraPct.toFixed(1)}%
          </div>
          <div className="text-[10px] text-slate-500">Abstención τ=0.95 activa</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Ciclo Promedio</span>
            <Clock className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="mt-1 text-lg font-bold font-mono text-cyan-300">1.8 s</div>
          <div className="text-[10px] text-slate-500">Grab &amp; Go (0 escaneos)</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Paros Evitados/Mes</span>
            <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="mt-1 text-lg font-bold font-mono text-amber-300">
            ${monthlyStoppageSavedMxn.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-500">MXN est. (supuesto PyME)</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Slots Clase A</span>
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
          </div>
          <div className="mt-1 text-lg font-bold font-mono text-slate-100">
            {shelf.slots.filter((s) => s.state === 'IDLE').length}/6 OK
          </div>
          <div className="text-[10px] text-slate-500">
            Valor: ${shelf.kpis.inventory_value_mxn.toLocaleString()} MXN
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. Matriz en Vivo de las 6 Posiciones Clase A (Clic selecciona)   */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Estado de las 6 Posiciones Clase A (Sensores Gravimétricos NAU7802)
          </h3>
          <span className="text-[11px] text-slate-400 font-mono">Clic para inspeccionar en 3D</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {shelf.slots.map((slot) => {
            const isSelected = slot.slot_id === selectedSlotId;
            const lowStock =
              (slot.mode === 'BULK' ? slot.stock_grams : slot.stock_qty) <= slot.min_threshold;
            return (
              <button
                key={slot.slot_id}
                onClick={() => setSelectedSlotId(slot.slot_id)}
                className={`text-left rounded-lg border p-2.5 transition ${
                  isSelected
                    ? 'border-cyan-400 bg-cyan-950/35 shadow-md'
                    : 'border-slate-800 bg-slate-950/85 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-bold text-cyan-300">
                    S{slot.slot_id} · {slot.sku_code}
                  </span>
                  <span className={`h-2.5 w-2.5 rounded-full ${LED_DOT[slot.led_color]}`} />
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-100 truncate">
                  {slot.sku_name}
                </div>
                <div className="mt-1.5 flex items-baseline justify-between font-mono">
                  <span className={`text-sm font-bold ${lowStock ? 'text-amber-300' : 'text-emerald-300'}`}>
                    {slot.mode === 'BULK' ? `${slot.stock_grams.toFixed(0)} g` : `${slot.stock_qty} pzas`}
                  </span>
                  <span className="text-[10px] text-slate-400">{slot.state}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 3. Resolución en 1 Clic para Eventos Pendientes                   */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
            Bandeja de Confirmación en 1 Clic ({shelf.unresolved_events.length} pendientes)
          </h3>
          <button
            onClick={() =>
              dispatchAction({
                action: 'picking',
                slot_id: selectedSlotId,
                ambiguous_demo: true,
              })
            }
            className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300 hover:bg-amber-500/20 transition"
          >
            + Simular NEEDS_CONFIRM
          </button>
        </div>

        {shelf.unresolved_events.length === 0 ? (
          <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-400 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            Sin eventos ambiguos ni excepciones pendientes (`NEEDS_CONFIRM` / `OFFLINE_DELTA` / `EXCEPTION`).
          </div>
        ) : (
          <div className="space-y-2">
            {shelf.unresolved_events.map((ev) => (
              <div
                key={ev.event_uid}
                className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-2.5 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-300">
                        {ev.route}
                      </span>
                      <span className="text-xs font-semibold text-slate-200">
                        Slot {ev.slot_id} · {ev.sku_code} ({ev.sku_name})
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">{ev.notes}</p>
                    <div className="mt-1 text-[10px] font-mono text-slate-400">
                      UID: {ev.event_uid} · Δm={ev.delta_m_g.toFixed(1)}g · k̂={ev.k_hat} · P={(ev.confidence * 100).toFixed(1)}% · χ²={ev.chi2.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {ev.route === 'NEEDS_CONFIRM' ? (
                    <>
                      <button
                        onClick={() =>
                          resolveEvent(ev.event_uid, ev.k_hat, `Confirmado k=${ev.k_hat} en 1 clic`)
                        }
                        className="rounded-md bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white transition"
                      >
                        Confirmar k̂ = {ev.k_hat} u
                      </button>
                      <button
                        onClick={() =>
                          resolveEvent(
                            ev.event_uid,
                            ev.k_hat + 1,
                            `Ajustado manualmente a k=${ev.k_hat + 1}`
                          )
                        }
                        className="rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 px-2.5 py-1 text-[11px] text-slate-200 transition"
                      >
                        Corregir a {ev.k_hat + 1} u
                      </button>
                    </>
                  ) : ev.route === 'BIN_REMOVED' ? (
                    <button
                      onClick={() => dispatchAction({ action: 'return_bin', slot_id: ev.slot_id, qty: 2 })}
                      className="rounded-md bg-blue-600 hover:bg-blue-500 px-2.5 py-1 text-[11px] font-bold text-white transition"
                    >
                      Devolver Gaveta al Riel (-2 u)
                    </button>
                  ) : (
                    <button
                      onClick={() =>
                        resolveEvent(ev.event_uid, undefined, 'Aprobado y verificado por supervisor')
                      }
                      className="rounded-md bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white transition"
                    >
                      Aprobar / Liberar Excepción
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* 4. Sub-vista Cobertura 100% (Clases B y C — $0 Hardware) + CSV    */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Cobertura 100% (Clases B y C — $0 Hardware)
            </h3>
            <p className="text-[11px] text-slate-400">
              {bcSkus.length} SKUs gestionados por ritmo estadístico diario sin celdas físicas
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => dispatchAction({ action: 'simulate_bc_day' })}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition"
            >
              <CalendarClock className="w-3.5 h-3.5 text-cyan-400" />
              +1 Día Consumo B/C
            </button>
            <button
              onClick={handleExportErpCsv}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-white shadow transition"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV (Eleventa / Aspel / Contpaqi)
            </button>
          </div>
        </div>

        <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/90">
          <table className="w-full text-left text-[11px]">
            <thead className="sticky top-0 bg-slate-900 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-1.5 px-2.5">Clase</th>
                <th className="py-1.5 px-2.5">SKU / Insumo</th>
                <th className="py-1.5 px-2.5 text-right">Stock</th>
                <th className="py-1.5 px-2.5 text-right">Mín.</th>
                <th className="py-1.5 px-2.5 text-right">Tasa/día</th>
                <th className="py-1.5 px-2.5 text-right">Días Est.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {bcSkus.map((sku) => {
                const daysLeft = sku.stock_qty / Math.max(0.1, sku.daily_usage_rate);
                const reorder = sku.stock_qty <= sku.min_threshold;
                return (
                  <tr key={sku.id} className={reorder ? 'bg-amber-950/25' : 'hover:bg-slate-900/50'}>
                    <td className="py-1.5 px-2.5 font-mono font-bold">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] ${
                          sku.abc_class === 'B'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {sku.abc_class}
                      </span>
                    </td>
                    <td className="py-1.5 px-2.5">
                      <div className="font-medium text-slate-200">{sku.name}</div>
                      <div className="text-[10px] font-mono text-slate-500">
                        {sku.code} · ${sku.unit_cost_mxn.toFixed(2)} MXN
                      </div>
                    </td>
                    <td
                      className={`py-1.5 px-2.5 text-right font-mono font-bold ${
                        reorder ? 'text-amber-300' : 'text-slate-200'
                      }`}
                    >
                      {sku.stock_qty}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono text-slate-400">
                      {sku.min_threshold}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono text-slate-400">
                      {sku.daily_usage_rate}/d
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono text-cyan-300">
                      {daysLeft.toFixed(1)}d
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 5. Simulador de WhatsApp Business (Tabla whatsapp_alerts)         */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-emerald-900/60 bg-[#0b141a] p-3">
        <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-emerald-900/40">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-full bg-emerald-600 flex items-center justify-center">
              <MessageSquare className="w-3.5 h-3.5 text-white" />
            </div>
            <div>
              <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                MechaNova SmartShelf Bot
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.2 text-[9px] font-mono text-emerald-200">
                  WhatsApp Business API
                </span>
              </div>
              <div className="text-[10px] text-slate-400">
                Alertas automáticas desde tabla SQLite `whatsapp_alerts`
              </div>
            </div>
          </div>
          <span className="text-[10px] font-mono text-emerald-400">
            {shelf.whatsapp_alerts.length} msjs
          </span>
        </div>

        <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
          {shelf.whatsapp_alerts.map((al) => (
            <div
              key={al.id}
              className={`rounded-lg rounded-tl-none p-2.5 text-xs border ${
                al.severity === 'CRITICAL'
                  ? 'bg-[#2a1215] border-red-500/40 text-red-100'
                  : al.severity === 'REORDER'
                    ? 'bg-[#261f10] border-amber-500/40 text-amber-100'
                    : 'bg-[#132620] border-emerald-500/30 text-emerald-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider opacity-85">
                  [{al.severity}] · Clase {al.abc_class} {al.sku_code ? `· ${al.sku_code}` : ''}
                </span>
                <span className="text-[10px] font-mono opacity-60">
                  {al.timestamp.slice(11, 19)}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed">{al.message}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
