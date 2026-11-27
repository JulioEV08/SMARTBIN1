import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FlaskConical, Play } from 'lucide-react';
import { useSmartShelfStore } from '../../store/useSmartShelfStore';

export const TabMitLab: React.FC = () => {
  const experimentsData = useSmartShelfStore((s) => s.experimentsData);
  const experimentsLoading = useSmartShelfStore((s) => s.experimentsLoading);
  const runExperiments = useSmartShelfStore((s) => s.runExperiments);
  const [selectedFocus, setSelectedFocus] = useState<1 | 2 | 3 | 4 | 'ALL'>('ALL');

  useEffect(() => {
    if (!experimentsData && !experimentsLoading) {
      runExperiments();
    }
  }, [experimentsData, experimentsLoading, runExperiments]);

  const handleRunFocus = async (expId: 1 | 2 | 3 | 4 | 'ALL') => {
    setSelectedFocus(expId);
    await runExperiments();
  };

  const handleExportBenchmarkCsv = () => {
    if (!experimentsData) return;
    const m = experimentsData.experiment_4_benchmark_300.models;
    const v99 = experimentsData.clopper_pearson_test_vectors.target_99_pct_zero_failures;
    const v98 = experimentsData.clopper_pearson_test_vectors.target_98_pct_zero_failures;

    const lines = [
      '\ufeffModelo,Corridas_N,Cobertura_Pct,Exactitud_Pct,Errores_Silenciosos,Clopper_Pearson_95_Low_Pct,Clopper_Pearson_95_High_Pct',
      `"${m.E1_solo_masa.label}",${m.E1_solo_masa.n},${m.E1_solo_masa.coverage_pct},${m.E1_solo_masa.accuracy_pct},${m.E1_solo_masa.silent_errors},${m.E1_solo_masa.ci95_clopper_pearson_pct[0]},${m.E1_solo_masa.ci95_clopper_pearson_pct[1]}`,
      `"${m.E2_masa_tof.label}",${m.E2_masa_tof.n},${m.E2_masa_tof.coverage_pct},${m.E2_masa_tof.accuracy_pct},${m.E2_masa_tof.silent_errors},${m.E2_masa_tof.ci95_clopper_pearson_pct[0]},${m.E2_masa_tof.ci95_clopper_pearson_pct[1]}`,
      `"${m.E3_fusion_abstencion.label}",${m.E3_fusion_abstencion.n},${m.E3_fusion_abstencion.coverage_pct},${m.E3_fusion_abstencion.committed_accuracy_pct},${m.E3_fusion_abstencion.silent_errors},${m.E3_fusion_abstencion.committed_ci95_clopper_pearson_pct[0]},${m.E3_fusion_abstencion.committed_ci95_clopper_pearson_pct[1]}`,
      '',
      'Test_Vector_Clopper_Pearson,Confiabilidad_Objetivo,Confianza,Fallos,n_Requerido,LB_en_n,Verificado',
      `Certificacion_99pct,${v99.target_reliability},${v99.confidence},0,${v99.n_required},${v99.lower_bound_at_n},${v99.certified ? 'OK' : 'FAIL'}`,
      `Certificacion_98pct,${v98.target_reliability},${v98.confidence},0,${v98.n_required},${v98.lower_bound_at_n},${v98.certified ? 'OK' : 'FAIL'}`,
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smartshelf_v3_mit_q1_benchmark_seed42.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exp1Subset =
    experimentsData?.experiment_1_density_aliasing.series.filter((r) => r.cv_pct === 2.0) ?? [];
  const exp2Timeline = experimentsData?.experiment_2_thermal_vibration.timeline ?? [];
  const exp3Days = experimentsData?.experiment_3_tof_dust_30d.daily_series ?? [];
  const exp4 = experimentsData?.experiment_4_benchmark_300;
  const cp99 = experimentsData?.clopper_pearson_test_vectors.target_99_pct_zero_failures;
  const cp98 = experimentsData?.clopper_pearson_test_vectors.target_98_pct_zero_failures;

  return (
    <div className="space-y-4 pb-6">
      {/* Header & Experiment Trigger Bar */}
      <div className="rounded-xl border border-purple-500/40 bg-purple-950/20 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-purple-400 shrink-0" />
            <div>
              <h3 className="text-xs font-bold text-slate-100">
                Protocolo Experimental MIT / Q1 (`seed=42` determinista)
              </h3>
              <p className="text-[11px] text-slate-400">
                Simulación Monte Carlo reproducible desde `/api/experiments/run`
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => handleRunFocus('ALL')}
              disabled={experimentsLoading}
              className="flex items-center gap-1 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 px-2.5 py-1.5 text-xs font-bold text-white transition"
            >
              <Play className="w-3.5 h-3.5" />
              {experimentsLoading ? 'Corriendo...' : 'Correr los 4'}
            </button>
            {experimentsData && (
              <button
                onClick={handleExportBenchmarkCsv}
                className="flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-950/60 hover:bg-emerald-900/60 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 transition"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            )}
          </div>
        </div>

        {/* Individual Run / Filter Buttons for each of the 4 Experiments */}
        <div className="grid grid-cols-5 gap-1.5">
          {[
            { id: 'ALL' as const, lbl: 'Todos (1–4)' },
            { id: 1 as const, lbl: 'Exp 1: Aliasing' },
            { id: 2 as const, lbl: 'Exp 2: Térmico' },
            { id: 3 as const, lbl: 'Exp 3: Polvo ToF' },
            { id: 4 as const, lbl: 'Exp 4: n=300' },
          ].map((b) => (
            <button
              key={String(b.id)}
              onClick={() => handleRunFocus(b.id)}
              className={`rounded-md py-1 px-1.5 text-[11px] font-medium transition ${
                selectedFocus === b.id
                  ? 'bg-purple-500 text-white shadow'
                  : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-purple-500/40'
              }`}
            >
              {b.lbl}
            </button>
          ))}
        </div>
      </div>

      {!experimentsData ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 text-center text-xs text-slate-400">
          {experimentsLoading
            ? 'Ejecutando simulaciones Monte Carlo (seed=42) en FastAPI...'
            : 'Inicia el servidor FastAPI y pulsa "Correr los 4" para cargar los resultados.'}
        </div>
      ) : (
        <>
          {/* =============================================================== */}
          {/* Exp 1: Aliasing de Densidad (rho = m/V, 1x vs 2x mismo acero)   */}
          {/* =============================================================== */}
          {(selectedFocus === 'ALL' || selectedFocus === 1) && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-cyan-300">
                  1. Aliasing de Densidad (ρ = m/V, 1× vs 2× acero) y Solapamiento √k·CV
                </h4>
                <span className="text-[10px] font-mono text-emerald-300">
                  Poka-Yoke Asimétrico + χ²
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                En CV=2.0%, el redondeo ingenuo confunde piezas 1.5×–2× del mismo acero y falla al crecer k; el Poka-Yoke en restock + compuerta χ²/abstención elimina errores silenciosos:
              </p>
              <div className="grid grid-cols-6 gap-2 pt-1">
                {exp1Subset.map((pt) => (
                  <div
                    key={pt.k_pick}
                    className="rounded-lg border border-slate-800 bg-slate-950 p-2 flex flex-col items-center"
                  >
                    <div className="h-20 w-full flex items-end justify-center gap-1.5 border-b border-slate-800 pb-1">
                      <div
                        title={`Error Ingenuo: ${pt.naive_error_rate_pct}%`}
                        style={{ height: `${Math.max(6, Math.min(100, pt.naive_error_rate_pct * 2.2))}%` }}
                        className="w-3 rounded-t bg-red-500/85"
                      />
                      <div
                        title={`Error Silencioso SmartShelf: ${pt.bayesian_silent_error_pct}%`}
                        style={{
                          height: `${Math.max(4, Math.min(100, pt.bayesian_silent_error_pct * 2.2))}%`,
                        }}
                        className="w-3 rounded-t bg-emerald-400"
                      />
                    </div>
                    <span className="mt-1 text-[10px] font-mono font-bold text-slate-300">
                      k={pt.k_pick}
                    </span>
                    <span className="text-[9px] font-mono text-red-400">
                      {pt.naive_error_rate_pct.toFixed(0)}% vs{' '}
                      <b className="text-emerald-300">{pt.bayesian_silent_error_pct.toFixed(0)}%</b>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* Exp 2: Estrés Térmico (12-42 C) y Vibración Cruzada LIS3DH      */}
          {/* =============================================================== */}
          {(selectedFocus === 'ALL' || selectedFocus === 2) && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-amber-300">
                  2. Estrés Térmico Monterrey (12–42 °C) y Vibración Cruzada Compresor
                </h4>
                <div className="flex gap-2 text-[10px] font-mono">
                  <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-red-300">
                    LIS3DH OFF: {experimentsData.experiment_2_thermal_vibration.uncompensated_false_triggers_24h} falsos disparos
                  </span>
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-300">
                    LIS3DH + Auto-Zero ON: {experimentsData.experiment_2_thermal_vibration.smartshelf_false_triggers_24h} falsos disparos
                  </span>
                </div>
              </div>

              <svg viewBox="0 0 500 110" className="w-full h-28 rounded-lg bg-slate-950 border border-slate-800">
                <line x1="0" y1="55" x2="500" y2="55" stroke="#334155" strokeDasharray="4 4" />
                {/* Uncompensated Red Polyline */}
                <polyline
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="1.8"
                  points={exp2Timeline
                    .map((p, idx) => {
                      const x = 15 + (idx / Math.max(1, exp2Timeline.length - 1)) * 470;
                      const y = Math.max(8, Math.min(102, 55 - p.raw_uncompensated_drift_g * 7));
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
                {/* SmartShelf Compensated Emerald Polyline */}
                <polyline
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2.2"
                  points={exp2Timeline
                    .map((p, idx) => {
                      const x = 15 + (idx / Math.max(1, exp2Timeline.length - 1)) * 470;
                      const y = Math.max(8, Math.min(102, 55 - p.smartshelf_residual_g * 7));
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
              </svg>
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>Rojo: Sin LIS3DH ni Auto-Zero (deriva 12–42°C + ráfagas 29 Hz)</span>
                <span className="text-emerald-400">Verde: Residual compensado SmartShelf v3.0</span>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* Exp 3: Degradación Óptica ToF (30 días polvo/harina)            */}
          {/* =============================================================== */}
          {(selectedFocus === 'ALL' || selectedFocus === 3) && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-purple-300">
                  3. Degradación Óptica VL53L0X (30 Días Polvo / Harina)
                </h4>
                <span className="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-mono text-amber-200">
                  Alerta Limpieza (&lt;65%): Día {experimentsData.experiment_3_tof_dust_30d.self_diagnostic_triggered_day}
                </span>
              </div>

              <svg viewBox="0 0 500 115" className="w-full h-28 rounded-lg bg-slate-950 border border-slate-800">
                {/* 65% Threshold Horizontal */}
                <line x1="15" y1={105 - 0.65 * 90} x2="485" y2={105 - 0.65 * 90} stroke="#f59e0b" strokeDasharray="4 4" />
                {/* Day Alert Vertical Marker */}
                {experimentsData.experiment_3_tof_dust_30d.self_diagnostic_triggered_day && (
                  <line
                    x1={
                      15 +
                      ((experimentsData.experiment_3_tof_dust_30d.self_diagnostic_triggered_day - 1) / 29) *
                        470
                    }
                    y1="8"
                    x2={
                      15 +
                      ((experimentsData.experiment_3_tof_dust_30d.self_diagnostic_triggered_day - 1) / 29) *
                        470
                    }
                    y2="106"
                    stroke="#f59e0b"
                    strokeWidth="1.5"
                  />
                )}
                {/* Cyan Transmittance Decay Curve */}
                <polyline
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="2"
                  points={exp3Days
                    .map((d, i) => `${15 + (i / 29) * 470},${105 - (d.transmittance_pct / 100) * 90}`)
                    .join(' ')}
                />
                {/* Red Naive Fusion Error Surge */}
                <polyline
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="1.8"
                  points={exp3Days
                    .map((d, i) => `${15 + (i / 29) * 470},${105 - (d.naive_mass_tof_error_pct / 100) * 90}`)
                    .join(' ')}
                />
              </svg>
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span className="text-cyan-300">Cian: Transmitancia ventana óptica (99% → 19%)</span>
                <span className="text-red-400">Rojo: Error Masa+ToF sin auto-diagnóstico</span>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* Exp 4: Benchmark n=300 + Intervalos Exactos Clopper-Pearson     */}
          {/* =============================================================== */}
          {(selectedFocus === 'ALL' || selectedFocus === 4) && exp4 && (
            <div className="rounded-xl border border-emerald-500/40 bg-slate-900/90 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-emerald-300">
                  4. Benchmark Estadístico Formal (n = {exp4.n_runs} corridas · Clopper-Pearson 95%)
                </h4>
                <span className="text-[10px] font-mono text-slate-400">τ = {exp4.abstention_tau}</span>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950">
                <table className="w-full text-left text-[11px] font-mono">
                  <thead className="bg-slate-900 text-slate-300 border-b border-slate-800">
                    <tr>
                      <th className="py-2 px-2.5">Arquitectura</th>
                      <th className="py-2 px-2 text-right">Cobertura</th>
                      <th className="py-2 px-2 text-right">Exactitud</th>
                      <th className="py-2 px-2 text-right">IC 95% Clopper-Pearson</th>
                      <th className="py-2 px-2.5 text-right">Err. Silenc.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    <tr>
                      <td className="py-2 px-2.5 text-slate-200">E1: Solo Masa</td>
                      <td className="py-2 px-2 text-right">{exp4.models.E1_solo_masa.coverage_pct}%</td>
                      <td className="py-2 px-2 text-right text-amber-300 font-bold">
                        {exp4.models.E1_solo_masa.accuracy_pct}%
                      </td>
                      <td className="py-2 px-2 text-right text-slate-400">
                        [{exp4.models.E1_solo_masa.ci95_clopper_pearson_pct[0]}%,{' '}
                        {exp4.models.E1_solo_masa.ci95_clopper_pearson_pct[1]}%]
                      </td>
                      <td className="py-2 px-2.5 text-right text-red-400">
                        {exp4.models.E1_solo_masa.silent_errors}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2.5 text-slate-200">E2: Masa + ToF (Ingenuo)</td>
                      <td className="py-2 px-2 text-right">{exp4.models.E2_masa_tof.coverage_pct}%</td>
                      <td className="py-2 px-2 text-right text-red-300 font-bold">
                        {exp4.models.E2_masa_tof.accuracy_pct}%
                      </td>
                      <td className="py-2 px-2 text-right text-slate-400">
                        [{exp4.models.E2_masa_tof.ci95_clopper_pearson_pct[0]}%,{' '}
                        {exp4.models.E2_masa_tof.ci95_clopper_pearson_pct[1]}%]
                      </td>
                      <td className="py-2 px-2.5 text-right text-red-400">
                        {exp4.models.E2_masa_tof.silent_errors}
                      </td>
                    </tr>
                    <tr className="bg-emerald-950/25">
                      <td className="py-2 px-2.5 font-bold text-emerald-300">
                        E3: Fusión + Abstención (τ=0.95)
                      </td>
                      <td className="py-2 px-2 text-right text-cyan-300">
                        {exp4.models.E3_fusion_abstencion.coverage_pct}%
                      </td>
                      <td className="py-2 px-2 text-right text-emerald-300 font-bold">
                        {exp4.models.E3_fusion_abstencion.committed_accuracy_pct}%
                      </td>
                      <td className="py-2 px-2 text-right text-emerald-200">
                        [{exp4.models.E3_fusion_abstencion.committed_ci95_clopper_pearson_pct[0]}%,{' '}
                        {exp4.models.E3_fusion_abstencion.committed_ci95_clopper_pearson_pct[1]}%]
                      </td>
                      <td className="py-2 px-2.5 text-right text-emerald-400 font-bold">
                        {exp4.models.E3_fusion_abstencion.silent_errors}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Mandatory Clopper-Pearson Exact Test Vectors Verification */}
              {cp99 && cp98 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 p-2.5 flex items-center justify-between">
                    <div className="text-[11px] font-mono">
                      <div className="font-bold text-emerald-200">Vector 99% (0 fallos, α=0.05)</div>
                      <div className="text-slate-400">
                        n = <b className="text-white">{cp99.n_required}</b> · LB={cp99.lower_bound_at_n.toFixed(6)}
                      </div>
                    </div>
                    <span className="flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {cp99.certified && cp99.n_required === 299 ? 'OK (n=299)' : 'FAIL'}
                    </span>
                  </div>

                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 p-2.5 flex items-center justify-between">
                    <div className="text-[11px] font-mono">
                      <div className="font-bold text-emerald-200">Vector 98% (0 fallos, α=0.05)</div>
                      <div className="text-slate-400">
                        n = <b className="text-white">{cp98.n_required}</b> · LB={cp98.lower_bound_at_n.toFixed(6)}
                      </div>
                    </div>
                    <span className="flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {cp98.certified && cp98.n_required === 149 ? 'OK (n=149)' : 'FAIL'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
