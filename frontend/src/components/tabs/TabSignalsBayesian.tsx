import React, { useEffect, useMemo, useRef } from 'react';
import { Activity, Cpu, Gauge, Radio } from 'lucide-react';
import { useSmartShelfStore } from '../../store/useSmartShelfStore';
import { SlotMachineState } from '../../types/smartshelf';

const WINDOW_POINTS = 300;

interface MassSample {
  mass: number;
  state: SlotMachineState;
}

interface VibSample {
  rms: number;
  ax: number;
  az: number;
}

const STATE_BAND_COLOR: Record<SlotMachineState, string> = {
  IDLE: 'rgba(16, 185, 129, 0.08)',
  ACTIVE: 'rgba(56, 189, 248, 0.16)',
  SETTLING: 'rgba(245, 158, 11, 0.20)',
  BIN_REMOVED: 'rgba(59, 130, 246, 0.18)',
  MANUAL_DEGRADED: 'rgba(234, 179, 8, 0.16)',
  OFFLINE: 'rgba(100, 116, 139, 0.18)',
};

export const TabSignalsBayesian: React.FC = () => {
  const shelf = useSmartShelfStore((s) => s.shelf);
  const selectedSlotId = useSmartShelfStore((s) => s.selectedSlotId);
  const setSelectedSlotId = useSmartShelfStore((s) => s.setSelectedSlotId);
  const mPreBySlot = useSmartShelfStore((s) => s.mPreBySlot);
  const handAnim = useSmartShelfStore((s) => s.handAnim);

  const activeSlot =
    shelf.slots.find((s) => s.slot_id === selectedSlotId) ?? shelf.slots[0];

  const massCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const vibCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bayesCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Live latest references for 60 FPS requestAnimationFrame loop without re-mounting
  const slotRef = useRef(activeSlot);
  const hubRef = useRef(shelf.hub);
  const mPreRef = useRef(mPreBySlot[selectedSlotId] ?? activeSlot.current_mass_g);
  const handRef = useRef(handAnim);

  slotRef.current = activeSlot;
  hubRef.current = shelf.hub;
  mPreRef.current = mPreBySlot[selectedSlotId] ?? activeSlot.current_mass_g;
  handRef.current = handAnim;

  const latestSlotEvent = useMemo(
    () => shelf.recent_events.find((e) => e.slot_id === selectedSlotId),
    [shelf.recent_events, selectedSlotId]
  );

  // Precompute Bayesian Posterior P(k | delta_m) for Discrete Mode
  const bayesianModel = useMemo(() => {
    const mu = activeSlot.welford_mean_g || activeSlot.unit_mass_g;
    const cv = Math.max(0.008, activeSlot.cv_m);
    const sigmaAdc = activeSlot.cell_capacity_kg === 3 ? 0.09 : 0.38;

    const mPre = mPreBySlot[selectedSlotId] ?? activeSlot.current_mass_g;
    const rawStep = Math.abs(activeSlot.current_mass_g - mPre);
    const evDelta =
      latestSlotEvent && Math.abs(latestSlotEvent.delta_m_g) > 1.0
        ? Math.abs(latestSlotEvent.delta_m_g)
        : 0;
    const absDelta = evDelta > 1.0 ? evDelta : rawStep > 1.5 ? rawStep : 2.0 * mu;

    const centerK = Math.max(1, Math.min(20, Math.round(absDelta / Math.max(1, mu))));
    const minK = Math.max(1, centerK - 3);
    const maxK = minK + 6;

    const ks: number[] = [];
    const logL: number[] = [];
    for (let k = minK; k <= maxK; k++) {
      ks.push(k);
      const varK = k * Math.pow(mu * cv, 2) + sigmaAdc * sigmaAdc + 0.04 * 0.04;
      const ll =
        -0.5 * (Math.pow(absDelta - k * mu, 2) / varK) -
        0.5 * Math.log(2 * Math.PI * varK);
      logL.push(ll);
    }

    const maxLl = Math.max(...logL);
    const exps = logL.map((l) => Math.exp(l - maxLl));
    const sumExp = exps.reduce((a, b) => a + b, 0) || 1;
    const probs = exps.map((e) => e / sumExp);

    let bestIdx = 0;
    probs.forEach((p, i) => {
      if (p > probs[bestIdx]) bestIdx = i;
    });

    const kHat = ks[bestIdx];
    const bestVar = kHat * Math.pow(mu * cv, 2) + sigmaAdc * sigmaAdc + 0.04 * 0.04;
    const chi2 =
      latestSlotEvent && Math.abs(latestSlotEvent.delta_m_g) > 1.0
        ? latestSlotEvent.chi2
        : Math.pow(absDelta - kHat * mu, 2) / bestVar;

    return {
      ks,
      probs,
      kHat,
      maxProb: probs[bestIdx],
      chi2,
      absDelta,
    };
  }, [activeSlot, mPreBySlot, selectedSlotId, latestSlotEvent]);

  const bayesRef = useRef(bayesianModel);
  bayesRef.current = bayesianModel;

  // Initialize rolling 300-point buffers when slot changes
  useEffect(() => {
    const massBuf: MassSample[] = Array.from({ length: WINDOW_POINTS }, () => ({
      mass: slotRef.current.current_mass_g,
      state: slotRef.current.state,
    }));
    const vibBuf: VibSample[] = Array.from({ length: WINDOW_POINTS }, () => ({
      rms: hubRef.current.vibration_rms_g,
      ax: 0,
      az: 0,
    }));

    let smoothMass = slotRef.current.current_mass_g;
    let phase = 0;
    let rafId = 0;

    const renderLoop = () => {
      phase += 0.24;
      const s = slotRef.current;
      const h = hubRef.current;
      const sigma = s.cell_capacity_kg === 3 ? 0.09 : 0.38;

      // Transient lean bump if operator hand is leaning on current slot
      let leanTransient = 0;
      if (handRef.current && handRef.current.kind === 'LEAN' && handRef.current.slotId === s.slot_id) {
        const el = performance.now() - handRef.current.startedAt;
        if (el >= 0 && el <= handRef.current.durationMs) {
          leanTransient = Math.sin((el / handRef.current.durationMs) * Math.PI) * 580;
        }
      }

      const targetM = s.current_mass_g + leanTransient;
      smoothMass += (targetM - smoothMass) * 0.18;
      const adcJitter =
        (Math.sin(phase * 1.9) * 0.45 + Math.cos(phase * 3.7) * 0.55) * sigma +
        (h.compressor_on ? Math.sin(phase * 5.8) * 1.9 : 0);

      const sampleState: SlotMachineState =
        leanTransient > 25 ? 'SETTLING' : h.vibration_frozen ? 'SETTLING' : s.state;

      massBuf.push({ mass: Math.max(0, smoothMass + adcJitter), state: sampleState });
      if (massBuf.length > WINDOW_POINTS) massBuf.shift();

      // Triaxial LIS3DH Accelerometer Signal
      const baseRms = h.compressor_on ? 0.142 : h.vibration_rms_g;
      const vibRms = Math.max(
        0.004,
        baseRms + (h.compressor_on ? Math.sin(phase * 4.4) * 0.018 : Math.sin(phase * 1.3) * 0.003)
      );
      const ax = (h.compressor_on ? 0.11 : 0.009) * Math.sin(phase * 6.2);
      const az = (h.compressor_on ? 0.09 : 0.007) * Math.cos(phase * 5.1);
      vibBuf.push({ rms: vibRms, ax, az });
      if (vibBuf.length > WINDOW_POINTS) vibBuf.shift();

      drawMassCanvas(massCanvasRef.current, massBuf, mPreRef.current, s.current_mass_g);
      drawVibCanvas(vibCanvasRef.current, vibBuf, h.vibration_limit_g);
      drawThirdCanvas(bayesCanvasRef.current, s, bayesRef.current);

      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  }, [selectedSlotId]);

  return (
    <div className="space-y-3.5 pb-6">
      {/* Slot Selector Strip */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/85 px-3 py-2">
        <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          <Activity className="w-4 h-4 text-cyan-400" />
          Telemetría 60 FPS (Ventana 300 muestras) · Slot {activeSlot.slot_id} ({activeSlot.sku_code})
        </div>
        <div className="flex gap-1">
          {shelf.slots.map((sl) => (
            <button
              key={sl.slot_id}
              onClick={() => setSelectedSlotId(sl.slot_id)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold transition ${
                sl.slot_id === selectedSlotId
                  ? 'bg-cyan-600 text-white'
                  : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              S{sl.slot_id}
            </button>
          ))}
        </div>
      </div>

      {/* ================================================================= */}
      {/* Canvas 1: Curva Gravimétrica NAU7802 (g) + Bandas + m_pre/m_post  */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-200 flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-emerald-400" />
            1. Señal Gravimétrica ADC NAU7802 (24-bit, 50/60 Hz Notch)
          </span>
          <span className="font-mono text-[11px] text-emerald-300">
            m_post={activeSlot.current_mass_g.toFixed(1)}g · Auto-Zero:{' '}
            {activeSlot.auto_zero_active ? 'ACTIVO (<0.05g/min)' : 'CONGELADO'}
          </span>
        </div>
        <canvas
          ref={massCanvasRef}
          width={620}
          height={145}
          className="w-full h-[145px] rounded-lg border border-slate-800 bg-slate-950"
        />
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>Bandas: Verde=IDLE · Azul=ACTIVE/BIN_OUT · Ámbar=SETTLING</span>
          <span>
            m_pre={(mPreBySlot[selectedSlotId] ?? activeSlot.current_mass_g).toFixed(1)}g → m_post=
            {activeSlot.current_mass_g.toFixed(1)}g
          </span>
        </div>
      </div>

      {/* ================================================================= */}
      {/* Canvas 2: Señal Triaxial Acelerómetro LIS3DH (g RMS) + Umbral     */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-200 flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-amber-400" />
            2. Acelerómetro Triaxial LIS3DH en Chasis del Hub (g RMS)
          </span>
          <span
            className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
              shelf.hub.vibration_frozen
                ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
            }`}
          >
            {shelf.hub.vibration_frozen
              ? `BLOQUEO VIBRACIÓN (${shelf.hub.vibration_rms_g.toFixed(3)}g > 0.08g)`
              : `ESTABLE (${shelf.hub.vibration_rms_g.toFixed(3)}g ≤ 0.08g)`}
          </span>
        </div>
        <canvas
          ref={vibCanvasRef}
          width={620}
          height={130}
          className="w-full h-[130px] rounded-lg border border-slate-800 bg-slate-950"
        />
      </div>

      {/* ================================================================= */}
      {/* Canvas 3: Posterior Bayesiano P(k|Δm) o Curva Time-to-Empty       */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-200 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            {activeSlot.mode === 'DISCRETE'
              ? '3. Distribución Posterior Bayesiana P(k | Δm) + Compuerta χ²'
              : '3. Proyección Continua Time-to-Empty (Modo Granel + Filtro Evaporación)'}
          </span>
          {activeSlot.mode === 'DISCRETE' ? (
            <span className="font-mono text-[11px] text-cyan-300">
              Welford μ̂={activeSlot.welford_mean_g.toFixed(2)}g (N={activeSlot.welford_n}) · χ²=
              {bayesianModel.chi2.toFixed(3)}
            </span>
          ) : (
            <span className="font-mono text-[11px] text-amber-300">
              TTE Estimado: {activeSlot.tte_hours.toFixed(1)} hrs ({(activeSlot.tte_hours / 24).toFixed(1)} días)
            </span>
          )}
        </div>
        <canvas
          ref={bayesCanvasRef}
          width={620}
          height={155}
          className="w-full h-[155px] rounded-lg border border-slate-800 bg-slate-950"
        />
      </div>
    </div>
  );
};

// =============================================================================
// Fast Native 2D Canvas Renderers (60 FPS)
// =============================================================================

function drawMassCanvas(
  canvas: HTMLCanvasElement | null,
  samples: MassSample[],
  mPre: number,
  mPost: number
) {
  if (!canvas || samples.length < 2) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  let minM = Math.min(mPre, mPost);
  let maxM = Math.max(mPre, mPost);
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].mass < minM) minM = samples[i].mass;
    if (samples[i].mass > maxM) maxM = samples[i].mass;
  }
  const span = Math.max(25, maxM - minM);
  const lo = minM - span * 0.22;
  const hi = maxM + span * 0.22;
  const yOf = (val: number) => h - 14 - ((val - lo) / (hi - lo)) * (h - 28);

  // 1. State background bands
  const dx = w / (WINDOW_POINTS - 1);
  for (let i = 0; i < samples.length - 1; i++) {
    ctx.fillStyle = STATE_BAND_COLOR[samples[i].state] ?? STATE_BAND_COLOR.IDLE;
    ctx.fillRect(i * dx, 0, dx + 1, h);
  }

  // 2. Subtle grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
  ctx.lineWidth = 1;
  for (let g = 1; g <= 3; g++) {
    const gy = (h / 4) * g;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  // 3. m_pre & m_post horizontal reference markers
  ctx.save();
  ctx.setLineDash([5, 4]);
  const yPre = yOf(mPre);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
  ctx.beginPath();
  ctx.moveTo(0, yPre);
  ctx.lineTo(w, yPre);
  ctx.stroke();

  const yPost = yOf(mPost);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
  ctx.beginPath();
  ctx.moveTo(0, yPost);
  ctx.lineTo(w, yPost);
  ctx.stroke();
  ctx.restore();

  ctx.font = '11px monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`m_pre: ${mPre.toFixed(1)} g`, 8, Math.max(12, yPre - 4));
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(`m_post: ${mPost.toFixed(1)} g`, w - 135, Math.min(h - 5, yPost + 12));

  // 4. Live NAU7802 24-bit Mass Trace
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < samples.length; i++) {
    const x = i * dx;
    const y = yOf(samples[i].mass);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawVibCanvas(
  canvas: HTMLCanvasElement | null,
  samples: VibSample[],
  limitG: number
) {
  if (!canvas || samples.length < 2) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const maxG = 0.20;
  const yOf = (gVal: number) => h - 16 - (Math.max(0, Math.min(maxG, gVal)) / maxG) * (h - 28);
  const dx = w / (WINDOW_POINTS - 1);

  // Subtle X/Z raw axis waves around center
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < samples.length; i++) {
    const x = i * dx;
    const y = yOf(Math.abs(samples[i].ax) * 0.9);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Red Threshold Line at 0.08g RMS
  const yThresh = yOf(limitG);
  ctx.save();
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, yThresh);
  ctx.lineTo(w, yThresh);
  ctx.stroke();
  ctx.restore();

  ctx.font = '11px monospace';
  ctx.fillStyle = '#f87171';
  ctx.fillText(`Umbral Bloqueo LIS3DH = ${limitG.toFixed(2)} g RMS`, 8, yThresh - 5);

  // Bold RMS Envelope Trace
  const latestRms = samples[samples.length - 1].rms;
  ctx.strokeStyle = latestRms > limitG ? '#f59e0b' : '#22d3ee';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i < samples.length; i++) {
    const x = i * dx;
    const y = yOf(samples[i].rms);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawThirdCanvas(
  canvas: HTMLCanvasElement | null,
  slot: {
    mode: string;
    stock_grams: number;
    min_threshold: number;
    tte_hours: number;
    daily_usage_rate: number;
  },
  bayes: {
    ks: number[];
    probs: number[];
    kHat: number;
    maxProb: number;
    chi2: number;
    absDelta: number;
  }
) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (slot.mode === 'DISCRETE') {
    const padL = 42;
    const padR = 18;
    const padT = 22;
    const padB = 26;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    // Abstention line tau = 0.95
    const yTau = padT + (1 - 0.95) * plotH;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(padL, yTau);
    ctx.lineTo(w - padR, yTau);
    ctx.stroke();
    ctx.restore();

    ctx.font = '10px monospace';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('τ = 0.95 (Abstención)', w - 145, yTau + 12);

    const nBars = bayes.ks.length;
    const stepW = plotW / nBars;
    const barW = Math.min(44, stepW * 0.58);

    bayes.ks.forEach((kVal, idx) => {
      const p = bayes.probs[idx];
      const bh = Math.max(2, p * plotH);
      const bx = padL + idx * stepW + (stepW - barW) / 2;
      const by = padT + plotH - bh;

      const isWinner = kVal === bayes.kHat;
      ctx.fillStyle =
        bayes.chi2 > 10.83
          ? '#ef4444'
          : isWinner && p >= 0.95
            ? '#10b981'
            : isWinner
              ? '#f59e0b'
              : '#334155';
      ctx.fillRect(bx, by, barW, bh);

      ctx.fillStyle = '#cbd5e1';
      ctx.textAlign = 'center';
      ctx.fillText(`k=${kVal}`, bx + barW / 2, h - 8);
      if (p > 0.02) {
        ctx.fillStyle = isWinner ? '#e2e8f0' : '#94a3b8';
        ctx.fillText(`${(p * 100).toFixed(1)}%`, bx + barW / 2, Math.max(12, by - 4));
      }
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = bayes.chi2 > 10.83 ? '#f87171' : '#94a3b8';
    ctx.fillText(
      `|Δm|=${bayes.absDelta.toFixed(1)}g · χ²=${bayes.chi2.toFixed(2)} (lím 10.83)`,
      padL,
      13
    );
    return;
  }

  // BULK Mode: Time-to-Empty Depletion Projection Curve
  const padL = 48;
  const padR = 20;
  const padT = 20;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const startG = Math.max(10, slot.stock_grams);
  const maxY = Math.max(startG * 1.15, slot.min_threshold * 1.6);
  const tteH = Math.max(2, slot.tte_hours);
  const yOf = (g: number) => padT + plotH - (Math.max(0, g) / maxY) * plotH;

  // Min threshold reorder line
  const yMin = yOf(slot.min_threshold);
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(padL, yMin);
  ctx.lineTo(w - padR, yMin);
  ctx.stroke();
  ctx.restore();

  ctx.font = '10px monospace';
  ctx.fillStyle = '#fbbf24';
  ctx.fillText(`Punto Reorden: ${slot.min_threshold.toFixed(0)} g`, padL + 6, yMin - 5);

  // Depletion line from (0, startG) to (tteH, 0)
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(padL, yOf(startG));
  ctx.lineTo(padL + plotW, yOf(0));
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.fillText('Ahora (0 h)', padL, h - 7);
  ctx.fillText(`Vacío en ~${tteH.toFixed(1)} h`, w - 125, h - 7);
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(
    `Stock Neto: ${slot.stock_grams.toFixed(0)}g · Consumo: ${slot.daily_usage_rate}g/día · Filtro Evap. <2.0g ON`,
    padL,
    13
  );
}
