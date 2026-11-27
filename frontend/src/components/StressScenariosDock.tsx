import React, { useEffect, useRef, useState } from 'react';
import { useSmartShelfStore } from '../store/useSmartShelfStore';

export const StressScenariosDock: React.FC = () => {
  const shelf = useSmartShelfStore((s) => s.shelf);
  const selectedSlotId = useSmartShelfStore((s) => s.selectedSlotId);
  const setSelectedSlotId = useSmartShelfStore((s) => s.setSelectedSlotId);
  const showTofModule = useSmartShelfStore((s) => s.showTofModule);
  const setShowTofModule = useSmartShelfStore((s) => s.setShowTofModule);
  const lastActionNote = useSmartShelfStore((s) => s.lastActionNote);
  const isBusy = useSmartShelfStore((s) => s.isBusy);
  const dispatchAction = useSmartShelfStore((s) => s.dispatchAction);

  const [pickQty, setPickQty] = useState<number>(2);
  const [pickGrams, setPickGrams] = useState<number>(35);
  const [localDustPct, setLocalDustPct] = useState<number>(Math.round(shelf.hub.tof_dust_pct));
  const [darkPickCount, setDarkPickCount] = useState<number>(0);
  const dustDebounceRef = useRef<number | null>(null);

  const activeSlot = shelf.slots.find((s) => s.slot_id === selectedSlotId) ?? shelf.slots[0];
  const isBulk = activeSlot?.mode === 'BULK';
  const isBinOut = activeSlot?.state === 'BIN_REMOVED';
  const isBlackout = !shelf.hub.power_mains_ok;

  useEffect(() => {
    setLocalDustPct(Math.round(shelf.hub.tof_dust_pct));
  }, [shelf.hub.tof_dust_pct]);

  useEffect(() => {
    if (shelf.hub.power_mains_ok) {
      setDarkPickCount(0);
    }
  }, [shelf.hub.power_mains_ok]);

  const handleDustChange = (val: number) => {
    setLocalDustPct(val);
    if (dustDebounceRef.current !== null) {
      window.clearTimeout(dustDebounceRef.current);
    }
    dustDebounceRef.current = window.setTimeout(() => {
      dispatchAction({ action: 'tof_dust_level', dust_pct: val });
    }, 150);
  };

  const handlePicking = () => {
    if (isBlackout) {
      setDarkPickCount((c) => c + 1);
    }
    if (isBulk) {
      dispatchAction({ action: 'picking', slot_id: selectedSlotId, grams: pickGrams });
    } else {
      dispatchAction({ action: 'picking', slot_id: selectedSlotId, qty: pickQty });
    }
  };

  const liveTransmittance = Math.max(8.0, Math.round((100 - 0.88 * localDustPct) * 10) / 10);
  const tofDegraded = liveTransmittance < 65.0;

  return (
    <div
      data-testid="stress-scenarios-dock"
      className="shrink-0 border-t border-slate-800 bg-slate-900/95 px-2.5 py-2 space-y-1.5 max-h-[235px] overflow-y-auto"
    >
      {/* Top Status & Slot Target Bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded bg-cyan-500/15 border border-cyan-500/40 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300 uppercase tracking-wide">
            Dock de Estrés en Vivo (10 Escenarios)
          </span>
          <span className="font-mono font-bold text-slate-200">
            Slot {selectedSlotId} ({activeSlot?.sku_code}):
          </span>
          <span className="text-slate-400 truncate max-w-[155px]" title={activeSlot?.sku_name}>
            {activeSlot?.sku_name}
          </span>
          <div className="flex items-center gap-0.5 ml-0.5">
            {shelf.slots.map((s) => (
              <button
                key={s.slot_id}
                onClick={() => setSelectedSlotId(s.slot_id)}
                title={`Seleccionar Slot ${s.slot_id}: ${s.sku_name}`}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border transition ${
                  s.slot_id === selectedSlotId
                    ? 'bg-cyan-600 border-cyan-400 text-white shadow'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                S{s.slot_id}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono text-[10px]">
          <span className="text-slate-400">
            μ_m=<b className="text-cyan-300">{activeSlot?.unit_mass_g.toFixed(2)}g</b>
          </span>
          {lastActionNote && (
            <span
              className="rounded bg-slate-950 border border-slate-800 px-2 py-0.5 text-emerald-300 truncate max-w-[300px]"
              title={lastActionNote}
            >
              {lastActionNote}
            </span>
          )}
        </div>
      </div>

      {/* 10 Cyber-Physical Stress Scenarios Grid (5x2 on desktop, 2x5 on narrow screens) */}
      <div className="grid grid-cols-2 xl:grid-cols-5 gap-1.5">
        {/* 1. Retirar Piezas (Picking) */}
        <div className="flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-slate-950/90 p-1">
          <button
            onClick={handlePicking}
            disabled={isBusy}
            title="1. Retirar piezas (discreto) o gramos (granel) sin escaneo obligatorio"
            className="flex-1 text-left rounded-md bg-emerald-600/25 hover:bg-emerald-600/40 px-1.5 py-1 text-[10.5px] font-semibold text-emerald-200 leading-tight transition truncate"
          >
            ➖ Retirar Piezas (Picking)
          </button>
          {isBulk ? (
            <select
              aria-label="Selector de gramos en granel"
              value={pickGrams}
              onChange={(e) => setPickGrams(Number(e.target.value))}
              className="rounded border border-emerald-500/40 bg-slate-900 px-1 py-1 font-mono text-[10px] text-emerald-200 focus:outline-none cursor-pointer"
            >
              {[20, 35, 50, 100, 250].map((g) => (
                <option key={g} value={g}>
                  {g}g
                </option>
              ))}
            </select>
          ) : (
            <select
              aria-label="Selector de piezas 1 a 5"
              value={pickQty}
              onChange={(e) => setPickQty(Number(e.target.value))}
              className="rounded border border-emerald-500/40 bg-slate-900 px-1 py-1 font-mono text-[10px] text-emerald-200 focus:outline-none cursor-pointer"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} pza{n > 1 ? 's' : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* 2. Reabastecer Lote (Poka-Yoke + Supplier Drift +6%) */}
        <div className="flex items-center gap-1 rounded-lg border border-sky-500/35 bg-slate-950/90 p-1">
          <button
            onClick={() =>
              dispatchAction({
                action: 'restock',
                slot_id: selectedSlotId,
                qty: 15,
                grams: 1200,
                supplier_drift_pct: 0.06,
              })
            }
            disabled={isBusy}
            title="2. Simula lote nuevo verificado por Poka-Yoke con +6% cambio de peso y recalibración automática Welford de μ_m"
            className="flex-1 text-left rounded-md bg-sky-600/25 hover:bg-sky-600/40 px-1.5 py-1 text-[10.5px] font-semibold text-sky-200 leading-tight transition truncate"
          >
            📦 Reabastecer Lote (+6% μ_m)
          </button>
          <button
            onClick={() =>
              dispatchAction({
                action: 'restock',
                slot_id: selectedSlotId,
                box_code: 'CAJA-ERR-99',
              })
            }
            disabled={isBusy}
            title="Probar bloqueo Poka-Yoke Asimétrico con código de caja maestra cruzado"
            className="shrink-0 rounded border border-red-500/40 bg-red-950/50 hover:bg-red-900/60 px-1.5 py-1 font-mono text-[9.5px] text-red-200 transition"
          >
            Poka-Yoke
          </button>
        </div>

        {/* 3. Apoyo de Brazo (NOOP_LEAN) */}
        <button
          onClick={() => dispatchAction({ action: 'lean', slot_id: selectedSlotId })}
          disabled={isBusy}
          title="3. Apoyo transitorio de brazo sobre el riel: LED silencioso (0 zumbador) y cero alteración de inventario"
          className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-950/90 hover:bg-slate-800/90 px-2 py-1.5 text-left text-[10.5px] font-medium text-slate-200 transition"
        >
          <span className="truncate">🤚 Apoyo de Brazo (NOOP_LEAN)</span>
          <span className="ml-1 shrink-0 font-mono text-[9px] text-cyan-300">Δ0</span>
        </button>

        {/* 4. Llevar Caja a Mesa (BIN_REMOVED) + Timeout 20m + Regresar Caja */}
        <div className="flex items-center gap-1 rounded-lg border border-blue-500/40 bg-slate-950/90 p-1">
          {!isBinOut ? (
            <button
              onClick={() => dispatchAction({ action: 'remove_bin', slot_id: selectedSlotId })}
              disabled={isBusy}
              title="4. Llevar caja desacoplada a la mesa lateral (BIN_REMOVED, LED Azul)"
              className="flex-1 text-left rounded-md bg-blue-600/25 hover:bg-blue-600/40 px-1.5 py-1 text-[10.5px] font-semibold text-blue-200 leading-tight transition truncate"
            >
              🏗️ Llevar Caja a Mesa
            </button>
          ) : (
            <button
              onClick={() =>
                dispatchAction({ action: 'return_bin', slot_id: selectedSlotId, qty: 2 })
              }
              disabled={isBusy}
              title="Regresar gaveta desde la mesa al riel y descontar consumo neto"
              className="flex-1 text-left rounded-md bg-blue-500 hover:bg-blue-400 px-1.5 py-1 text-[10.5px] font-bold text-slate-950 leading-tight transition truncate"
            >
              ↩️ Regresar Caja
            </button>
          )}
          <button
            onClick={() =>
              dispatchAction({
                action: 'remove_bin',
                slot_id: selectedSlotId,
                accelerate_timeout: true,
              })
            }
            disabled={isBusy}
            title="Simular Timeout > 20 minutos con gaveta fuera (LED Rojo silencioso + alerta crítica)"
            className={`shrink-0 rounded border px-1.5 py-1 font-mono text-[9.5px] font-semibold transition ${
              isBinOut && activeSlot?.bin_removed_elapsed_min >= 20
                ? 'border-red-400 bg-red-600/40 text-red-100'
                : 'border-amber-500/40 bg-amber-950/50 hover:bg-amber-900/60 text-amber-200'
            }`}
          >
            ⏩ 20m
          </button>
          {!isBinOut && (
            <button
              onClick={() =>
                dispatchAction({ action: 'return_bin', slot_id: selectedSlotId, qty: 1 })
              }
              disabled={isBusy}
              title="Regresar caja a celda"
              className="shrink-0 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 px-1 py-1 text-[10px] text-slate-300 transition"
            >
              ↩️
            </button>
          )}
        </div>

        {/* 5. Devolución Abierta (RETURN_MODE) */}
        <button
          onClick={() => dispatchAction({ action: 'return_mode', slot_id: selectedSlotId, qty: 1 })}
          disabled={isBusy}
          title="5. Activa botón físico del riel para reingreso unitario de pieza abierta sin caja maestra (χ² ≤ 10.83)"
          className="flex items-center justify-between rounded-lg border border-indigo-500/40 bg-indigo-950/35 hover:bg-indigo-900/45 px-2 py-1.5 text-left text-[10.5px] font-semibold text-indigo-200 transition"
        >
          <span className="truncate">🔄 Devolución Abierta (RETURN_MODE)</span>
          <span className="ml-1 shrink-0 font-mono text-[9px] text-indigo-300">+1</span>
        </button>

        {/* 6. Pieza Ajena / Error (EXCEPTION) */}
        <button
          onClick={() => dispatchAction({ action: 'wrong_part', slot_id: selectedSlotId })}
          disabled={isBusy}
          title="6. Deposita pieza ajena / herramienta equivocada: dispara χ² > 10.83 y LED rojo silencioso (0 zumbadores)"
          className="flex items-center justify-between rounded-lg border border-red-500/45 bg-red-950/40 hover:bg-red-900/50 px-2 py-1.5 text-left text-[10.5px] font-semibold text-red-200 transition"
        >
          <span className="truncate">🚨 Pieza Ajena / Error (EXCEPTION)</span>
          <span className="ml-1 shrink-0 font-mono text-[9px] text-red-300">χ²&gt;10.8</span>
        </button>

        {/* 7. Compresor Cercano (Vibración 29 Hz) */}
        <button
          onClick={() => dispatchAction({ action: 'compressor_toggle' })}
          disabled={isBusy}
          title="7. Toggle compresor reciprocante ~29 Hz: vibración visual 3D y bloqueo inercial por acelerómetro LIS3DH (>0.08g RMS)"
          className={`flex items-center justify-between rounded-lg border px-2 py-1.5 text-left text-[10.5px] transition ${
            shelf.hub.compressor_on
              ? 'border-amber-400 bg-amber-500/30 text-amber-100 font-bold shadow-[0_0_12px_rgba(245,158,11,0.25)]'
              : 'border-slate-700 bg-slate-950/90 hover:bg-slate-800/90 text-slate-200 font-medium'
          }`}
        >
          <span className="truncate">⚙️ Compresor Cercano (29 Hz)</span>
          <span className="ml-1 shrink-0 font-mono text-[9px]">
            {shelf.hub.compressor_on ? `${shelf.hub.vibration_rms_g.toFixed(2)}g ON` : 'OFF'}
          </span>
        </button>

        {/* 8. Cortar / Restaurar Luz (Apagón + Extracción Offline -> OFFLINE_DELTA) */}
        <div
          className={`flex items-center gap-1 rounded-lg border p-1 ${
            isBlackout
              ? 'border-sky-400 bg-sky-950/50 shadow-[0_0_12px_rgba(56,189,248,0.25)]'
              : 'border-red-500/40 bg-slate-950/90'
          }`}
        >
          {!isBlackout ? (
            <button
              onClick={() => dispatchAction({ action: 'blackout_start' })}
              disabled={isBusy}
              title="8. Cortar energía CFE: el supercapacitor guarda POWER_LOSS_SNAPSHOT en SQLite WAL"
              className="w-full text-left rounded-md bg-red-600/20 hover:bg-red-600/35 px-1.5 py-1 text-[10.5px] font-semibold text-red-200 leading-tight transition truncate"
            >
              ⚡ Cortar / Restaurar Luz (Apagón)
            </button>
          ) : (
            <>
              <button
                onClick={handlePicking}
                disabled={isBusy}
                title="Simular extracción física sin luz en el slot seleccionado (generará OFFLINE_DELTA al restaurar)"
                className="shrink-0 rounded bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/60 px-1.5 py-1 font-mono text-[9.5px] font-bold text-amber-200 transition"
              >
                ➖Sin Luz{darkPickCount > 0 ? `(${darkPickCount})` : ''}
              </button>
              <button
                onClick={() => dispatchAction({ action: 'blackout_restore' })}
                disabled={isBusy}
                title="Restaurar energía CFE sin ejecutar tare(): reconcilia POWER_RECONCILE y OFFLINE_DELTA"
                className="flex-1 text-center rounded-md bg-emerald-500 hover:bg-emerald-400 px-1.5 py-1 text-[10.5px] font-bold text-slate-950 leading-tight transition truncate"
              >
                ⚡ Restaurar Luz
              </button>
            </>
          )}
        </div>

        {/* 9. Fallo de Hub (Degradación Graciosa -> MANUAL_DEGRADED) */}
        <button
          onClick={() => dispatchAction({ action: 'hub_crash_toggle' })}
          disabled={isBusy}
          title="9. Simula pérdida de Hub > 60s: pasa los 6 slots a MANUAL_DEGRADED sin bloquear el acceso físico"
          className={`flex items-center justify-between rounded-lg border px-2 py-1.5 text-left text-[10.5px] transition ${
            shelf.hub.hub_crashed
              ? 'border-amber-400 bg-amber-600/30 text-amber-100 font-bold shadow-[0_0_12px_rgba(245,158,11,0.25)]'
              : 'border-slate-700 bg-slate-950/90 hover:bg-slate-800/90 text-slate-200 font-medium'
          }`}
        >
          <span className="truncate">📡 Fallo de Hub (Degradación)</span>
          <span className="ml-1 shrink-0 font-mono text-[9px]">
            {shelf.hub.hub_crashed ? 'DEGRADED' : 'OK'}
          </span>
        </button>

        {/* 10. Polvo / Harina en ToF (Slider 0-100% cuando módulo ToF experimental está activo) */}
        <div
          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 ${
            showTofModule
              ? tofDegraded
                ? 'border-red-500/60 bg-red-950/35'
                : 'border-purple-500/50 bg-purple-950/30'
              : 'border-slate-700 bg-slate-950/90'
          }`}
        >
          {!showTofModule ? (
            <button
              onClick={() => {
                setShowTofModule(true);
                dispatchAction({
                  action: 'tof_dust_level',
                  dust_pct: localDustPct,
                  tof_enabled: true,
                });
              }}
              title="10. Activar módulo experimental VL53L0X ToF para habilitar el control 0–100% de polvo/harina"
              className="w-full text-left text-[10.5px] font-medium text-purple-200 hover:text-purple-100 truncate"
            >
              🌫️ Polvo / Harina ToF (Activar ToF)
            </button>
          ) : (
            <>
              <span
                className="text-[10px] font-semibold text-purple-200 whitespace-nowrap"
                title="Nivel de polvo/harina sobre ventana óptica VL53L0X (0–100%)"
              >
                🌫️ Polvo {localDustPct}%
              </span>
              <input
                aria-label="Polvo o harina en sensor ToF 0 a 100 por ciento"
                type="range"
                min={0}
                max={100}
                step={1}
                value={localDustPct}
                onChange={(e) => handleDustChange(Number(e.target.value))}
                className="w-full min-w-[52px] accent-purple-500 cursor-pointer"
              />
              <span
                className={`shrink-0 font-mono text-[9.5px] font-bold ${
                  tofDegraded ? 'text-red-300' : 'text-emerald-300'
                }`}
                title="Transmitancia óptica VL53L0X (umbral de auto-diagnóstico < 65%)"
              >
                T:{liveTransmittance.toFixed(0)}%
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
