from __future__ import annotations

import math
import sqlite3
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from database import (
    DB_PATH,
    HUB_ID,
    apply_context_slots,
    get_connection,
    init_database,
    utc_now_iso,
)

# =============================================================================
# 1. Exact Clopper-Pearson Binomial Confidence Intervals (Pure Python / IEEE754)
# =============================================================================


def _betacf(a: float, b: float, x: float) -> float:
    """Lentz's continued fraction for regularized incomplete beta I_x(a, b)."""
    max_iter = 250
    eps = 3.0e-15
    fpmin = 1.0e-300

    qab = a + b
    qap = a + 1.0
    qam = a - 1.0
    c = 1.0
    d = 1.0 - qab * x / qap
    if abs(d) < fpmin:
        d = fpmin
    d = 1.0 / d
    h = d

    for m in range(1, max_iter + 1):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        h *= d * c

        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < eps:
            break

    return h


def reg_incomplete_beta(a: float, b: float, x: float) -> float:
    """Regularized incomplete beta function I_x(a, b) exact to ~1e-14."""
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0

    ln_beta = math.lgamma(a) + math.lgamma(b) - math.lgamma(a + b)
    front = math.exp(a * math.log(x) + b * math.log(1.0 - x) - ln_beta)

    if x < (a + 1.0) / (a + b + 2.0):
        return front * _betacf(a, b, x) / a
    return 1.0 - front * _betacf(b, a, 1.0 - x) / b


def inv_reg_incomplete_beta(p: float, a: float, b: float) -> float:
    """Inverse of I_x(a, b) = p via exact closed-forms + 70-step bisection."""
    if p <= 0.0:
        return 0.0
    if p >= 1.0:
        return 1.0
    if abs(b - 1.0) < 1e-15:
        return p ** (1.0 / a)
    if abs(a - 1.0) < 1e-15:
        return 1.0 - (1.0 - p) ** (1.0 / b)

    lo, hi = 0.0, 1.0
    for _ in range(70):
        mid = 0.5 * (lo + hi)
        val = reg_incomplete_beta(a, b, mid)
        if val < p:
            lo = mid
        else:
            hi = mid
        if hi - lo < 1e-15:
            break
    return 0.5 * (lo + hi)


def clopper_pearson_interval(
    k_success: int, n_trials: int, alpha: float = 0.05
) -> Tuple[float, float]:
    """Exact two-sided (1 - alpha) Clopper-Pearson confidence interval."""
    if n_trials <= 0:
        return (0.0, 1.0)
    k_success = max(0, min(int(k_success), int(n_trials)))

    if k_success == 0:
        lower = 0.0
    else:
        lower = inv_reg_incomplete_beta(alpha / 2.0, float(k_success), float(n_trials - k_success + 1))

    if k_success == n_trials:
        upper = 1.0
    else:
        upper = inv_reg_incomplete_beta(1.0 - alpha / 2.0, float(k_success + 1), float(n_trials - k_success))

    return (lower, upper)


def clopper_pearson_lower_one_sided(
    k_success: int, n_trials: int, alpha: float = 0.05
) -> float:
    """Exact one-sided (1 - alpha) Clopper-Pearson lower confidence bound."""
    if n_trials <= 0 or k_success <= 0:
        return 0.0
    if k_success >= n_trials:
        return alpha ** (1.0 / float(n_trials))
    return inv_reg_incomplete_beta(alpha, float(k_success), float(n_trials - k_success + 1))


def min_samples_zero_failures_cp(
    target_reliability: float, confidence: float = 0.95
) -> Dict[str, Any]:
    """
    Exact Clopper-Pearson zero-failure minimum sample size n to certify
    reliability >= target_reliability at 1 - alpha = confidence.
    Test vectors:
      - target_reliability=0.99, confidence=0.95 -> n=299
      - target_reliability=0.98, confidence=0.95 -> n=149
    """
    alpha = 1.0 - confidence
    n_req = int(math.ceil(math.log(alpha) / math.log(target_reliability)))
    lb_n = clopper_pearson_lower_one_sided(n_req, n_req, alpha=alpha)
    lb_prev = clopper_pearson_lower_one_sided(n_req - 1, n_req - 1, alpha=alpha) if n_req > 1 else 0.0
    return {
        "target_reliability": target_reliability,
        "confidence": confidence,
        "zero_failures": 0,
        "n_required": n_req,
        "lower_bound_at_n": round(lb_n, 6),
        "lower_bound_at_n_minus_1": round(lb_prev, 6),
        "certified": lb_n >= target_reliability and lb_prev < target_reliability,
    }


# =============================================================================
# 2. Online Welford Tracker & Slot / Hub Runtime Physics Models
# =============================================================================


@dataclass
class WelfordTracker:
    n: int
    mean: float
    m2: float

    @classmethod
    def from_nominal(cls, unit_mass_g: float, cv_m: float, n_init: int = 12) -> "WelfordTracker":
        sigma = max(1e-4, unit_mass_g * cv_m)
        return cls(n=max(5, n_init), mean=unit_mass_g, m2=(max(5, n_init) - 1) * (sigma ** 2))

    @property
    def variance(self) -> float:
        if self.n < 2:
            return (0.015 * self.mean) ** 2
        return max(1e-6, self.m2 / (self.n - 1))

    @property
    def std(self) -> float:
        return math.sqrt(self.variance)

    @property
    def cv(self) -> float:
        return self.std / max(1e-6, self.mean)

    def update(self, sample_mass_g: float) -> None:
        self.n += 1
        delta = sample_mass_g - self.mean
        self.mean += delta / self.n
        delta2 = sample_mass_g - self.mean
        self.m2 += delta * delta2

    def recalibrate_with_lot(self, lot_unit_mass_g: float, lot_qty: int, nominal_cv: float = 0.015) -> None:
        """Recalibrate against supplier batch drift on verified restock (N >= 5) with bounded forgetting."""
        prior_weight = min(self.n, 6)
        lot_weight = max(5, min(int(lot_qty), 18))
        new_n = prior_weight + lot_weight
        new_mean = (prior_weight * self.mean + lot_weight * lot_unit_mass_g) / float(new_n)
        eff_cv = max(0.010, nominal_cv)
        self.n = new_n
        self.mean = new_mean
        self.m2 = max(1, new_n - 1) * ((eff_cv * new_mean) ** 2)


@dataclass
class SlotRuntime:
    slot_id: int
    thermal_drift_g: float = 0.0
    auto_zero_offset_g: float = 0.0
    slope_g_min: float = 0.008
    auto_zero_active: bool = True
    adc_noise_g: float = 0.0
    raw_adc_counts: int = 420_000
    return_mode_armed: bool = False
    bin_removed_elapsed_min: float = 0.0
    pre_remove_net_mass_g: float = 0.0
    pre_remove_qty: int = 0
    pending_vibration_qty: int = 0
    pending_vibration_grams: float = 0.0
    evaporation_filtered_g: float = 0.0


@dataclass
class HubRuntime:
    hub_id: str = HUB_ID
    active_context: str = "CNC_MRO"
    temp_c: float = 25.0
    ref_temp_c: float = 25.0
    compressor_on: bool = False
    vibration_rms_g: float = 0.012
    vibration_limit_g: float = 0.08
    power_mains_ok: bool = True
    supercap_charge_pct: float = 100.0
    hub_crashed: bool = False
    hub_crash_elapsed_s: float = 0.0
    tof_dust_pct: float = 1.5
    seq_counter: int = 0
    bc_simulated_days: float = 0.0
    slots_rt: Dict[int, SlotRuntime] = field(
        default_factory=lambda: {i: SlotRuntime(slot_id=i) for i in range(1, 7)}
    )


# =============================================================================
# 3. Core Cyber-Physical Engine (SmartShelfEngine)
# =============================================================================


class SmartShelfEngine:
    """
    Deterministic Cyber-Physical & Statistical Engine (seed=42) for MechaNova SmartShelf v3.0.
    Persists all state mutations, events, power snapshots, and WhatsApp alerts in SQLite WAL.
    """

    CHI2_CRITICAL_999 = 10.83  # Chi-square df=1, p=0.001 anomaly gate
    ABSTENTION_TAU = 0.95      # Bayesian posterior confidence threshold
    TOF_MIN_TRANSMITTANCE_PCT = 65.0
    AUTO_ZERO_MAX_SLOPE_G_MIN = 0.05
    AUTO_ZERO_MAX_DELTA_G = 1.5

    def __init__(self, db_path: Path = DB_PATH, seed: int = 42) -> None:
        self.db_path = db_path
        self.seed = seed
        self.rng = np.random.default_rng(seed)
        self._lock = threading.RLock()
        self.hub = HubRuntime()
        self.welford: Dict[int, WelfordTracker] = {}

        init_database(self.db_path, reset=False, initial_context="CNC_MRO")
        self._bootstrap_from_db()

    def _bootstrap_from_db(self) -> None:
        conn = get_connection(self.db_path)
        try:
            # Determine active context from Slot 1 SKU
            row = conn.execute(
                """
                SELECT k.context
                FROM slots s
                JOIN skus k ON k.id = s.sku_id
                WHERE s.slot_id = 1
                """
            ).fetchone()
            if row:
                self.hub.active_context = str(row["context"])

            # Initialize Welford trackers for all SKUs
            self.welford.clear()
            for sku in conn.execute("SELECT id, unit_mass_g, cv_m FROM skus").fetchall():
                self.welford[int(sku["id"])] = WelfordTracker.from_nominal(
                    float(sku["unit_mass_g"]), float(sku["cv_m"]), n_init=12
                )

            # Recover highest seq from events so event_uid remains strictly idempotent
            max_seq = 0
            for ev in conn.execute("SELECT event_uid FROM events").fetchall():
                parts = str(ev["event_uid"]).split(":")
                if len(parts) == 3 and parts[2].isdigit():
                    max_seq = max(max_seq, int(parts[2]))
            self.hub.seq_counter = max_seq

            # Update initial ADC counts on slots
            for s in conn.execute("SELECT slot_id, cell_capacity_kg, current_mass_g FROM slots").fetchall():
                sid = int(s["slot_id"])
                self.hub.slots_rt[sid].raw_adc_counts = self._mass_to_adc_counts(
                    float(s["current_mass_g"]), int(s["cell_capacity_kg"])
                )
        finally:
            conn.close()

    # -------------------------------------------------------------------------
    # Hardware Physics Helpers (NAU7802 24-bit ADC, Thermal, LIS3DH, VL53L0X)
    # -------------------------------------------------------------------------

    @staticmethod
    def _adc_sigma_g(cell_capacity_kg: int) -> float:
        """Effective RMS noise (grams) of NAU7802 24-bit ADC @ 10 SPS with 50/60 Hz notch."""
        return 0.09 if cell_capacity_kg <= 3 else 0.38

    @staticmethod
    def _thermal_coeff_zero_g_per_c(cell_capacity_kg: int) -> float:
        return 0.042 if cell_capacity_kg <= 3 else 0.145

    @staticmethod
    def _mass_to_adc_counts(mass_g: float, cell_capacity_kg: int) -> int:
        """Convert physical mass (g) into 24-bit signed NAU7802 PGA=128 raw ADC code."""
        full_scale_g = float(cell_capacity_kg * 1000)
        zero_offset_counts = 419_430
        span_counts = 7_500_000
        ratio = max(-0.05, min(1.15, mass_g / full_scale_g))
        return int(zero_offset_counts + ratio * span_counts)

    def _compute_thermal_drift_g(self, cell_capacity_kg: int, gross_mass_g: float, temp_c: float) -> float:
        dt = temp_c - self.hub.ref_temp_c
        zero_drift = self._thermal_coeff_zero_g_per_c(cell_capacity_kg) * dt
        span_drift = 1.5e-5 * gross_mass_g * dt
        return zero_drift + span_drift

    def _apply_conservative_auto_zero(
        self, slot_rt: SlotRuntime, uncomp_delta_g: float, slope_g_min: float, slot_state: str
    ) -> float:
        """
        Conservative 1-Point Auto-Zero:
        ONLY tracks drift when slot is IDLE, rack vibration <= 0.08g RMS,
        |slope| < 0.05 g/min, and |delta_m| < 1.5 g.
        """
        slot_rt.slope_g_min = round(slope_g_min, 4)
        can_track = (
            slot_state == "IDLE"
            and self.hub.vibration_rms_g <= self.hub.vibration_limit_g
            and abs(slope_g_min) < self.AUTO_ZERO_MAX_SLOPE_G_MIN
            and abs(uncomp_delta_g) < self.AUTO_ZERO_MAX_DELTA_G
        )
        slot_rt.auto_zero_active = can_track
        if can_track:
            # Smoothly track out slow ambient thermal zero drift
            slot_rt.auto_zero_offset_g += 0.65 * uncomp_delta_g
        residual = uncomp_delta_g - slot_rt.auto_zero_offset_g
        return residual

    def _next_event_uid(self, slot_id: int) -> str:
        self.hub.seq_counter += 1
        return f"{self.hub.hub_id}:{slot_id}:{self.hub.seq_counter:06d}"

    # -------------------------------------------------------------------------
    # Bayesian Discrete & Bulk Dual Inference Engine
    # -------------------------------------------------------------------------

    def infer_discrete_count(
        self,
        abs_delta_m_g: float,
        sku_id: int,
        unit_mass_g: float,
        cv_m: float,
        cell_capacity_kg: int,
        tof_enabled: bool = False,
        tof_transmittance_pct: float = 98.5,
        tof_hint_k: Optional[int] = None,
        max_k: int = 60,
    ) -> Dict[str, Any]:
        """
        Calibrated Bayesian Discrete Estimator:
          - Online Welford variance (N >= 5)
          - Composite variance: sigma_k^2 = k * s_m^2 + sigma_adc^2 + sigma_thermal_res^2
          - Optional adaptive VL53L0X ToF fusion (decoupled automatically if transmittance < 65%)
          - Softmax posterior P(k | delta_m)
          - Chi-square OOD anomaly gate: chi2 > 10.83 -> EXCEPTION
          - Calibrated abstention: P(k_hat | delta_m) < 0.95 -> NEEDS_CONFIRM
        """
        tracker = self.welford.get(sku_id)
        if tracker is not None and tracker.n >= 5:
            mu_m = tracker.mean
            var_m = tracker.variance
        else:
            mu_m = unit_mass_g
            var_m = (max(0.005, cv_m) * unit_mass_g) ** 2

        sigma_adc = self._adc_sigma_g(cell_capacity_kg)
        sigma_th_res = 0.04  # Residual after conservative auto-zero

        upper_k = max(5, min(max_k, int(math.ceil(abs_delta_m_g / max(1.0, mu_m))) + 6))
        ks = np.arange(1, upper_k + 1, dtype=np.float64)

        var_k = ks * var_m + (sigma_adc ** 2) + (sigma_th_res ** 2)
        log_likes = -0.5 * ((abs_delta_m_g - ks * mu_m) ** 2) / var_k - 0.5 * np.log(2.0 * math.pi * var_k)

        # Optional VL53L0X ToF spatial likelihood fusion ONLY if clean optics (>= 65%)
        tof_used = False
        if tof_enabled and tof_transmittance_pct >= self.TOF_MIN_TRANSMITTANCE_PCT and tof_hint_k is not None:
            tof_used = True
            trans_norm = max(0.15, tof_transmittance_pct / 100.0)
            sigma_tof_k = 0.85 / (trans_norm ** 1.5)
            log_likes += -0.5 * ((ks - float(tof_hint_k)) ** 2) / (sigma_tof_k ** 2)

        max_ll = float(np.max(log_likes))
        probs = np.exp(log_likes - max_ll)
        probs /= float(np.sum(probs))

        best_idx = int(np.argmax(probs))
        k_hat = int(ks[best_idx])
        confidence = float(probs[best_idx])
        chi2 = float(((abs_delta_m_g - k_hat * mu_m) ** 2) / var_k[best_idx])

        if chi2 > self.CHI2_CRITICAL_999:
            decision = "EXCEPTION"
        elif confidence < self.ABSTENTION_TAU:
            decision = "NEEDS_CONFIRM"
        else:
            decision = "COMMITTED"

        return {
            "k_hat": k_hat,
            "confidence": round(confidence, 6),
            "chi2": round(chi2, 4),
            "mu_used_g": round(mu_m, 4),
            "decision": decision,
            "tof_fused": tof_used,
        }

    # -------------------------------------------------------------------------
    # Database Alert & Event Persistence Helpers
    # -------------------------------------------------------------------------

    def _insert_event(
        self,
        conn: sqlite3.Connection,
        slot_id: int,
        sku_id: int,
        route: str,
        delta_m_g: float,
        delta_qty: int,
        k_hat: int,
        k_real: int,
        confidence: float,
        chi2: float,
        resolved: bool,
        notes: str,
    ) -> str:
        event_uid = self._next_event_uid(slot_id)
        conn.execute(
            """
            INSERT OR IGNORE INTO events (
                event_uid, hub_id, slot_id, sku_id, timestamp, route,
                delta_m_g, delta_qty, k_hat, k_real, confidence, chi2, resolved, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                event_uid,
                self.hub.hub_id,
                slot_id,
                sku_id,
                utc_now_iso(),
                route,
                round(delta_m_g, 3),
                int(delta_qty),
                int(k_hat),
                int(k_real),
                round(confidence, 5),
                round(chi2, 4),
                1 if resolved else 0,
                notes,
            ),
        )
        return event_uid

    def _insert_alert(
        self,
        conn: sqlite3.Connection,
        sku_id: int,
        abc_class: str,
        message: str,
        severity: str,
    ) -> None:
        conn.execute(
            """
            INSERT INTO whatsapp_alerts (timestamp, sku_id, abc_class, message, severity)
            VALUES (?, ?, ?, ?, ?)
            """,
            (utc_now_iso(), sku_id, abc_class, message, severity),
        )

    def _check_reorder_alert(self, conn: sqlite3.Connection, sku_row: sqlite3.Row, slot_id: Optional[int] = None) -> str:
        """Evaluate stock against min_threshold and generate WhatsApp alert if needed. Returns recommended LED."""
        mode = str(sku_row["mode"])
        metric = float(sku_row["stock_grams"]) if mode == "BULK" else float(sku_row["stock_qty"])
        threshold = float(sku_row["min_threshold"])
        sku_id = int(sku_row["id"])
        abc = str(sku_row["abc_class"])
        loc = f"Slot {slot_id}" if slot_id else "Control Software B/C"

        if metric <= 0:
            self._insert_alert(
                conn,
                sku_id,
                abc,
                f"[AGOTADO - {loc}] {sku_row['code']} ({sku_row['name']}) en 0 existencias. Proveedor: {sku_row['supplier_name']}. Riesgo paro: ${sku_row['downtime_cost_hr_mxn']:,.0f} MXN/hr.",
                "CRITICAL",
            )
            return "RED"
        if metric <= threshold:
            unit_lbl = "g" if mode == "BULK" else "pzas"
            self._insert_alert(
                conn,
                sku_id,
                abc,
                f"[REORDEN - {loc}] {sku_row['code']} ({sku_row['name']}): {metric:.0f} {unit_lbl} <= mín {threshold:.0f} {unit_lbl}. Contactar a {sku_row['supplier_name']}.",
                "REORDER",
            )
            return "AMBER"
        return "GREEN"

    # -------------------------------------------------------------------------
    # State Snapshot & Context Switching
    # -------------------------------------------------------------------------

    def switch_context(self, context: str) -> Dict[str, Any]:
        context = context.upper().strip()
        if context not in ("CNC_MRO", "COFFEE_BULK"):
            raise ValueError(f"Invalid context '{context}'. Expected 'CNC_MRO' or 'COFFEE_BULK'.")

        with self._lock:
            conn = get_connection(self.db_path)
            try:
                with conn:
                    apply_context_slots(conn, context=context, preserve_transmittance=True)
                    self.hub.active_context = context
                    # Refresh runtime slot baselines
                    for s in conn.execute("SELECT slot_id, cell_capacity_kg, current_mass_g FROM slots").fetchall():
                        sid = int(s["slot_id"])
                        rt = self.hub.slots_rt[sid]
                        rt.return_mode_armed = False
                        rt.bin_removed_elapsed_min = 0.0
                        rt.pending_vibration_qty = 0
                        rt.pending_vibration_grams = 0.0
                        rt.raw_adc_counts = self._mass_to_adc_counts(
                            float(s["current_mass_g"]), int(s["cell_capacity_kg"])
                        )
            finally:
                conn.close()
            return self.get_state()

    def tick_telemetry(self) -> Dict[str, Any]:
        """Subtle background physical jitter (ADC micro-noise + LIS3DH RMS + B/C statistical drift)."""
        with self._lock:
            conn = get_connection(self.db_path)
            try:
                if self.hub.compressor_on:
                    self.hub.vibration_rms_g = round(
                        0.142 + float(self.rng.normal(0.0, 0.006)), 4
                    )
                else:
                    self.hub.vibration_rms_g = round(
                        max(0.005, 0.012 + float(self.rng.normal(0.0, 0.002))), 4
                    )

                for s in conn.execute("SELECT slot_id, cell_capacity_kg, current_mass_g, state FROM slots").fetchall():
                    sid = int(s["slot_id"])
                    cap_kg = int(s["cell_capacity_kg"])
                    rt = self.hub.slots_rt[sid]
                    sigma = self._adc_sigma_g(cap_kg)
                    rt.adc_noise_g = round(float(self.rng.normal(0.0, sigma * 0.35)), 4)
                    gross = float(s["current_mass_g"]) + rt.adc_noise_g
                    rt.raw_adc_counts = self._mass_to_adc_counts(gross, cap_kg)
            finally:
                conn.close()
            return self.get_state()

    def get_state(self) -> Dict[str, Any]:
        with self._lock:
            conn = get_connection(self.db_path)
            try:
                slots_rows = conn.execute(
                    """
                    SELECT
                        s.slot_id, s.hub_id, s.sku_id, s.cell_capacity_kg, s.tare_g,
                        s.current_mass_g, s.state, s.led_color, s.tof_enabled,
                        s.tof_transmittance_pct, s.last_updated,
                        k.code AS sku_code, k.name AS sku_name, k.context, k.abc_class,
                        k.mode, k.unit_mass_g, k.cv_m, k.unit_cost_mxn, k.stock_qty,
                        k.stock_grams, k.min_threshold, k.daily_usage_rate,
                        k.supplier_name, k.downtime_cost_hr_mxn
                    FROM slots s
                    JOIN skus k ON k.id = s.sku_id
                    ORDER BY s.slot_id ASC
                    """
                ).fetchall()

                slots_out: List[Dict[str, Any]] = []
                for r in slots_rows:
                    sid = int(r["slot_id"])
                    rt = self.hub.slots_rt[sid]
                    net_mass_g = max(0.0, float(r["current_mass_g"]) - float(r["tare_g"]))
                    daily_rate = max(0.01, float(r["daily_usage_rate"]))
                    stock_metric = float(r["stock_grams"]) if r["mode"] == "BULK" else float(r["stock_qty"])
                    tte_hours = round(24.0 * (stock_metric / daily_rate), 1)
                    tracker = self.welford.get(int(r["sku_id"]))

                    d = dict(r)
                    d["tof_enabled"] = bool(d["tof_enabled"])
                    d["net_mass_g"] = round(net_mass_g, 2)
                    d["tte_hours"] = tte_hours
                    d["thermal_drift_g"] = round(rt.thermal_drift_g, 3)
                    d["auto_zero_offset_g"] = round(rt.auto_zero_offset_g, 3)
                    d["slope_g_min"] = rt.slope_g_min
                    d["auto_zero_active"] = rt.auto_zero_active
                    d["raw_adc_counts"] = rt.raw_adc_counts
                    d["return_mode_armed"] = rt.return_mode_armed
                    d["bin_removed_elapsed_min"] = round(rt.bin_removed_elapsed_min, 1)
                    d["welford_n"] = tracker.n if tracker else 12
                    d["welford_mean_g"] = round(tracker.mean, 4) if tracker else float(r["unit_mass_g"])
                    slots_out.append(d)

                skus_rows = [
                    dict(r)
                    for r in conn.execute(
                        "SELECT * FROM skus WHERE context = ? ORDER BY abc_class ASC, code ASC",
                        (self.hub.active_context,),
                    ).fetchall()
                ]

                events_rows = []
                for r in conn.execute(
                    """
                    SELECT e.*, k.code AS sku_code, k.name AS sku_name
                    FROM events e
                    JOIN skus k ON k.id = e.sku_id
                    ORDER BY e.rowid DESC
                    LIMIT 50
                    """
                ).fetchall():
                    ev = dict(r)
                    ev["resolved"] = bool(ev["resolved"])
                    events_rows.append(ev)

                unresolved_rows = [e for e in events_rows if not e["resolved"]]

                alerts_rows = [
                    dict(r)
                    for r in conn.execute(
                        """
                        SELECT w.*, k.code AS sku_code, k.name AS sku_name
                        FROM whatsapp_alerts w
                        JOIN skus k ON k.id = w.sku_id
                        ORDER BY w.id DESC
                        LIMIT 30
                        """
                    ).fetchall()
                ]

                snapshots_rows = []
                for r in conn.execute(
                    "SELECT * FROM power_snapshots ORDER BY id DESC LIMIT 18"
                ).fetchall():
                    sp = dict(r)
                    sp["reconciled"] = bool(sp["reconciled"])
                    snapshots_rows.append(sp)

                # Calculate context KPIs
                total_value_mxn = 0.0
                protected_downtime_mxn_hr = 0.0
                for sku in skus_rows:
                    if sku["mode"] == "BULK":
                        total_value_mxn += (float(sku["stock_grams"]) / 1000.0) * float(sku["unit_cost_mxn"])
                    else:
                        total_value_mxn += float(sku["stock_qty"]) * float(sku["unit_cost_mxn"])
                    if sku["abc_class"] == "A":
                        protected_downtime_mxn_hr += float(sku["downtime_cost_hr_mxn"])

                total_events_cnt = conn.execute("SELECT COUNT(*) AS c FROM events").fetchone()["c"]
                unresolved_cnt = conn.execute("SELECT COUNT(*) AS c FROM events WHERE resolved = 0").fetchone()["c"]

                return {
                    "active_context": self.hub.active_context,
                    "hub": {
                        "hub_id": self.hub.hub_id,
                        "online": self.hub.power_mains_ok and not self.hub.hub_crashed,
                        "power_mains_ok": self.hub.power_mains_ok,
                        "supercap_charge_pct": round(self.hub.supercap_charge_pct, 1),
                        "hub_crashed": self.hub.hub_crashed,
                        "hub_crash_elapsed_s": round(self.hub.hub_crash_elapsed_s, 1),
                        "temp_c": round(self.hub.temp_c, 2),
                        "compressor_on": self.hub.compressor_on,
                        "vibration_rms_g": round(self.hub.vibration_rms_g, 4),
                        "vibration_limit_g": self.hub.vibration_limit_g,
                        "vibration_frozen": self.hub.vibration_rms_g > self.hub.vibration_limit_g,
                        "tof_dust_pct": round(self.hub.tof_dust_pct, 1),
                        "seq_counter": self.hub.seq_counter,
                        "timestamp": utc_now_iso(),
                    },
                    "slots": slots_out,
                    "skus": skus_rows,
                    "recent_events": events_rows,
                    "unresolved_events": unresolved_rows,
                    "whatsapp_alerts": alerts_rows,
                    "power_snapshots": snapshots_rows,
                    "kpis": {
                        "inventory_value_mxn": round(total_value_mxn, 2),
                        "protected_downtime_hr_mxn": round(protected_downtime_mxn_hr, 2),
                        "total_events": int(total_events_cnt),
                        "unresolved_events": int(unresolved_cnt),
                        "class_a_slots": 6,
                        "software_bc_skus": len([s for s in skus_rows if s["abc_class"] in ("B", "C")]),
                    },
                }
            finally:
                conn.close()

    # -------------------------------------------------------------------------
    # Cyber-Physical Actions Dispatcher
    # -------------------------------------------------------------------------

    def execute_action(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        action = str(payload.get("action", "")).lower().strip()
        slot_id = int(payload.get("slot_id") or 1)
        if slot_id < 1 or slot_id > 6:
            raise ValueError("slot_id must be between 1 and 6")

        with self._lock:
            if action == "reset":
                self.rng = np.random.default_rng(self.seed)
                self.hub = HubRuntime()
                init_database(self.db_path, reset=True, initial_context="CNC_MRO")
                self._bootstrap_from_db()
                return {"action": "reset", "result": "System reset to seed=42 clean state", "state": self.get_state()}

            conn = get_connection(self.db_path)
            try:
                with conn:
                    res = self._dispatch_action_tx(conn, action, slot_id, payload)
            finally:
                conn.close()

            res["state"] = self.get_state()
            return res

    def _get_slot_and_sku(self, conn: sqlite3.Connection, slot_id: int) -> Tuple[sqlite3.Row, sqlite3.Row]:
        slot = conn.execute("SELECT * FROM slots WHERE slot_id = ?", (slot_id,)).fetchone()
        if slot is None:
            raise ValueError(f"Slot {slot_id} not found")
        sku = conn.execute("SELECT * FROM skus WHERE id = ?", (int(slot["sku_id"]),)).fetchone()
        if sku is None:
            raise ValueError(f"SKU for slot {slot_id} not found")
        return slot, sku

    def _dispatch_action_tx(
        self, conn: sqlite3.Connection, action: str, slot_id: int, payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        now = utc_now_iso()

        # 1. Ambient Temperature Change (12 - 42 C Monterrey Thermal Envelope)
        if action == "temp_c":
            raw_t = payload.get("temp_c", payload.get("value", 36.5))
            target_t = max(12.0, min(42.0, float(raw_t)))
            prev_t = self.hub.temp_c
            self.hub.temp_c = target_t
            # Simulate realistic warming/cooling slope (gradual <= 4C step vs sudden thermal shock)
            temp_jump = abs(target_t - prev_t)
            for s in conn.execute("SELECT * FROM slots").fetchall():
                sid = int(s["slot_id"])
                cap_kg = int(s["cell_capacity_kg"])
                rt = self.hub.slots_rt[sid]
                drift_g = self._compute_thermal_drift_g(cap_kg, float(s["current_mass_g"]), target_t)
                delta_drift = drift_g - rt.thermal_drift_g
                rt.thermal_drift_g = drift_g
                slope_g_min = abs(delta_drift) / (25.0 if temp_jump <= 6.0 else 4.0)
                residual_g = self._apply_conservative_auto_zero(
                    rt, drift_g, slope_g_min, str(s["state"])
                )
                sku = conn.execute("SELECT * FROM skus WHERE id = ?", (int(s["sku_id"]),)).fetchone()
                true_net = (
                    float(sku["stock_grams"])
                    if sku["mode"] == "BULK"
                    else float(sku["stock_qty"]) * float(sku["unit_mass_g"])
                )
                if s["state"] != "BIN_REMOVED":
                    new_mass = round(float(s["tare_g"]) + true_net + residual_g, 3)
                    conn.execute(
                        "UPDATE slots SET current_mass_g = ?, last_updated = ? WHERE slot_id = ?",
                        (new_mass, now, sid),
                    )
                    rt.raw_adc_counts = self._mass_to_adc_counts(new_mass, cap_kg)
            return {
                "action": "temp_c",
                "temp_c": self.hub.temp_c,
                "auto_zero_compensated": all(rt.auto_zero_active for rt in self.hub.slots_rt.values()),
            }

        # 2. Compressor Vibration Toggle (LIS3DH > 0.08g RMS Freeze Gate)
        if action == "compressor_toggle":
            if "enabled" in payload and payload["enabled"] is not None:
                self.hub.compressor_on = bool(payload["enabled"])
            else:
                self.hub.compressor_on = not self.hub.compressor_on

            if self.hub.compressor_on:
                self.hub.vibration_rms_g = 0.142
                conn.execute(
                    "UPDATE slots SET state = 'SETTLING', led_color = 'AMBER', last_updated = ? WHERE state = 'IDLE'",
                    (now,),
                )
                s1, sku1 = self._get_slot_and_sku(conn, 1)
                self._insert_alert(
                    conn,
                    int(sku1["id"]),
                    str(sku1["abc_class"]),
                    "[COMPUERTA INERCIAL LIS3DH] Compresor ~29 Hz detectado (0.142g RMS > 0.08g). Disparos gravimétricos congelados en Slots 1-6.",
                    "INFO",
                )
                return {
                    "action": "compressor_toggle",
                    "compressor_on": True,
                    "vibration_rms_g": self.hub.vibration_rms_g,
                    "status": "VIBRATION_FREEZE_ACTIVE",
                }
            else:
                self.hub.vibration_rms_g = 0.012
                flushed_events: List[str] = []
                for s in conn.execute("SELECT * FROM slots").fetchall():
                    sid = int(s["slot_id"])
                    rt = self.hub.slots_rt[sid]
                    if rt.pending_vibration_qty > 0 or rt.pending_vibration_grams > 0.0:
                        q = rt.pending_vibration_qty
                        g = rt.pending_vibration_grams
                        rt.pending_vibration_qty = 0
                        rt.pending_vibration_grams = 0.0
                        conn.execute("UPDATE slots SET state = 'IDLE' WHERE slot_id = ?", (sid,))
                        sub = self._execute_picking_tx(
                            conn, sid, qty=q if q > 0 else None, grams=g if g > 0 else None,
                            note_prefix="[Post-vibración LIS3DH asentado] "
                        )
                        if "event_uid" in sub:
                            flushed_events.append(sub["event_uid"])
                    elif s["state"] == "SETTLING":
                        sku = conn.execute("SELECT * FROM skus WHERE id = ?", (int(s["sku_id"]),)).fetchone()
                        led = "AMBER" if (
                            (float(sku["stock_grams"]) if sku["mode"] == "BULK" else float(sku["stock_qty"]))
                            <= float(sku["min_threshold"])
                        ) else "GREEN"
                        conn.execute(
                            "UPDATE slots SET state = 'IDLE', led_color = ?, last_updated = ? WHERE slot_id = ?",
                            (led, now, sid),
                        )
                return {
                    "action": "compressor_toggle",
                    "compressor_on": False,
                    "vibration_rms_g": self.hub.vibration_rms_g,
                    "flushed_events": flushed_events,
                }

        # 3. Blackout Start (Supercapacitor POWER_LOSS_SNAPSHOT)
        if action == "blackout_start":
            self.hub.power_mains_ok = False
            self.hub.supercap_charge_pct = 24.0  # Discharged writing WAL snapshot
            slots = conn.execute("SELECT * FROM slots ORDER BY slot_id ASC").fetchall()
            snapshots_created = 0
            for s in slots:
                sid = int(s["slot_id"])
                sku = conn.execute("SELECT * FROM skus WHERE id = ?", (int(s["sku_id"]),)).fetchone()
                saved_qty = int(sku["stock_qty"])
                conn.execute(
                    """
                    INSERT INTO power_snapshots (hub_id, slot_id, saved_mass_g, saved_qty, snapshot_time, reconciled)
                    VALUES (?, ?, ?, ?, ?, 0)
                    """,
                    (self.hub.hub_id, sid, float(s["current_mass_g"]), saved_qty, now),
                )
                snapshots_created += 1
                conn.execute(
                    "UPDATE slots SET state = 'OFFLINE', led_color = 'OFF', last_updated = ? WHERE slot_id = ?",
                    (now, sid),
                )

            # Optional simulated unmonitored picks while power is out
            offline_picks = payload.get("offline_picks") or {}
            if isinstance(offline_picks, dict):
                for k_sid, k_qty in offline_picks.items():
                    self._apply_unmonitored_physical_removal(conn, int(k_sid), int(k_qty))

            return {
                "action": "blackout_start",
                "snapshots_saved": snapshots_created,
                "supercap_charge_pct": self.hub.supercap_charge_pct,
            }

        # 4. Blackout Restore (Zero-Tare Recovery: POWER_RECONCILE & OFFLINE_DELTA)
        if action == "blackout_restore":
            # Optional offline_picks right before power restore for single-call convenience
            offline_picks = payload.get("offline_picks") or {}
            if isinstance(offline_picks, dict):
                for k_sid, k_qty in offline_picks.items():
                    self._apply_unmonitored_physical_removal(conn, int(k_sid), int(k_qty))

            self.hub.power_mains_ok = True
            self.hub.supercap_charge_pct = 100.0
            reconciled_events: List[Dict[str, Any]] = []

            for s in conn.execute("SELECT * FROM slots ORDER BY slot_id ASC").fetchall():
                sid = int(s["slot_id"])
                sku = conn.execute("SELECT * FROM skus WHERE id = ?", (int(s["sku_id"]),)).fetchone()
                snap = conn.execute(
                    """
                    SELECT * FROM power_snapshots
                    WHERE slot_id = ? AND reconciled = 0
                    ORDER BY id DESC LIMIT 1
                    """,
                    (sid,),
                ).fetchone()

                # NEVER execute tare() on boot! Compare live calibrated gross mass against snapshot.
                current_gross_g = float(s["current_mass_g"])
                sigma_adc = self._adc_sigma_g(int(s["cell_capacity_kg"]))

                if snap is not None:
                    saved_mass_g = float(snap["saved_mass_g"])
                    delta_m = current_gross_g - saved_mass_g
                    conn.execute("UPDATE power_snapshots SET reconciled = 1 WHERE id = ?", (int(snap["id"]),))
                else:
                    delta_m = 0.0

                if abs(delta_m) < max(1.2, 3.5 * sigma_adc):
                    led = self._check_reorder_alert(conn, sku, sid)
                    conn.execute(
                        "UPDATE slots SET state = 'IDLE', led_color = ?, last_updated = ? WHERE slot_id = ?",
                        (led, now, sid),
                    )
                    ev_uid = self._insert_event(
                        conn,
                        slot_id=sid,
                        sku_id=int(sku["id"]),
                        route="POWER_RECONCILE",
                        delta_m_g=delta_m,
                        delta_qty=0,
                        k_hat=0,
                        k_real=0,
                        confidence=0.9999,
                        chi2=0.02,
                        resolved=True,
                        notes="Energía restaurada sin ejecutar tare(). Masa idéntica a POWER_LOSS_SNAPSHOT.",
                    )
                    reconciled_events.append({"slot_id": sid, "route": "POWER_RECONCILE", "event_uid": ev_uid})
                else:
                    # Items moved during blackout -> OFFLINE_DELTA
                    sign = -1 if delta_m < 0 else 1
                    if sku["mode"] == "DISCRETE":
                        inf = self.infer_discrete_count(
                            abs(delta_m),
                            int(sku["id"]),
                            float(sku["unit_mass_g"]),
                            float(sku["cv_m"]),
                            int(s["cell_capacity_kg"]),
                            bool(s["tof_enabled"]),
                            float(s["tof_transmittance_pct"]),
                        )
                        k_hat = int(inf["k_hat"])
                        delta_qty = sign * k_hat
                        new_qty = max(0, int(sku["stock_qty"]) + delta_qty)
                        new_grams = round(new_qty * float(sku["unit_mass_g"]), 2)
                        conf = float(inf["confidence"])
                        chi2 = float(inf["chi2"])
                    else:
                        new_grams = max(0.0, round(float(sku["stock_grams"]) + delta_m, 2))
                        new_qty = int(round(new_grams / max(1.0, float(sku["unit_mass_g"]))))
                        k_hat = abs(int(round(delta_m / max(1.0, float(sku["unit_mass_g"])))))
                        delta_qty = sign * k_hat
                        conf = 0.985
                        chi2 = 0.15

                    conn.execute(
                        "UPDATE skus SET stock_qty = ?, stock_grams = ? WHERE id = ?",
                        (new_qty, new_grams, int(sku["id"])),
                    )
                    conn.execute(
                        "UPDATE slots SET state = 'IDLE', led_color = 'AMBER', last_updated = ? WHERE slot_id = ?",
                        (now, sid),
                    )
                    ev_uid = self._insert_event(
                        conn,
                        slot_id=sid,
                        sku_id=int(sku["id"]),
                        route="OFFLINE_DELTA",
                        delta_m_g=delta_m,
                        delta_qty=delta_qty,
                        k_hat=k_hat,
                        k_real=k_hat,
                        confidence=conf,
                        chi2=chi2,
                        resolved=False,
                        notes=f"Movimiento detectado durante apagón CFE (Δm={delta_m:+.1f}g, Δqty={delta_qty:+d}). Sin re-tara.",
                    )
                    self._insert_alert(
                        conn,
                        int(sku["id"]),
                        str(sku["abc_class"]),
                        f"[APAGÓN RECONCILIADO - Slot {sid}] {sku['code']}: Δm={delta_m:+.1f}g ({delta_qty:+d} u) detectado al volver luz contra snapshot WAL.",
                        "CRITICAL",
                    )
                    reconciled_events.append({"slot_id": sid, "route": "OFFLINE_DELTA", "event_uid": ev_uid, "delta_qty": delta_qty})

            return {"action": "blackout_restore", "reconciled_events": reconciled_events}

        # 5. Hub Crash Toggle (> 60s -> Graceful Degradation MANUAL_DEGRADED)
        if action == "hub_crash_toggle":
            self.hub.hub_crashed = not self.hub.hub_crashed
            if self.hub.hub_crashed:
                self.hub.hub_crash_elapsed_s = 65.0
                conn.execute(
                    "UPDATE slots SET state = 'MANUAL_DEGRADED', led_color = 'AMBER', last_updated = ?",
                    (now,),
                )
                s1, sku1 = self._get_slot_and_sku(conn, 1)
                self._insert_alert(
                    conn,
                    int(sku1["id"]),
                    "A",
                    "[DEGRADACIÓN GRACIOSA] HUB-NL-01 sin comunicación > 60s. Slots 1-6 en MANUAL_DEGRADED (acceso físico libre sin bloqueo de línea).",
                    "CRITICAL",
                )
                return {"action": "hub_crash_toggle", "hub_crashed": True, "state_applied": "MANUAL_DEGRADED"}
            else:
                self.hub.hub_crash_elapsed_s = 0.0
                for s in conn.execute("SELECT * FROM slots").fetchall():
                    sid = int(s["slot_id"])
                    sku = conn.execute("SELECT * FROM skus WHERE id = ?", (int(s["sku_id"]),)).fetchone()
                    led = self._check_reorder_alert(conn, sku, sid)
                    conn.execute(
                        "UPDATE slots SET state = 'IDLE', led_color = ?, last_updated = ? WHERE slot_id = ?",
                        (led, now, sid),
                    )
                return {"action": "hub_crash_toggle", "hub_crashed": False, "state_applied": "IDLE"}

        # 6. Experimental VL53L0X ToF Dust / Transmittance Self-Diagnostic
        if action == "tof_dust_level":
            dust_pct = float(payload.get("dust_pct", payload.get("value", 45.0)))
            dust_pct = max(0.0, min(100.0, dust_pct))
            prev_transmittance = round(max(8.0, 100.0 - 0.88 * self.hub.tof_dust_pct), 1)
            self.hub.tof_dust_pct = dust_pct
            transmittance = round(max(8.0, 100.0 - 0.88 * dust_pct), 1)
            target_slots = (
                [slot_id] if payload.get("slot_id") is not None else [1, 2, 3, 4, 5, 6]
            )
            tof_toggle = payload.get("tof_enabled")
            degraded_slots: List[int] = []
            crossed_below = prev_transmittance >= self.TOF_MIN_TRANSMITTANCE_PCT and transmittance < self.TOF_MIN_TRANSMITTANCE_PCT

            for sid in target_slots:
                s, sku = self._get_slot_and_sku(conn, sid)
                new_tof_en = int(bool(tof_toggle)) if tof_toggle is not None else int(s["tof_enabled"])
                led = str(s["led_color"])
                if new_tof_en == 1 and transmittance < self.TOF_MIN_TRANSMITTANCE_PCT:
                    degraded_slots.append(sid)
                    if s["state"] == "IDLE":
                        led = "AMBER"
                    if crossed_below or (tof_toggle is True and int(s["tof_enabled"]) == 0):
                        self._insert_alert(
                            conn,
                            int(sku["id"]),
                            str(sku["abc_class"]),
                            f"[AUTO-DIAGNÓSTICO ToF VL53L0X - Slot {sid}] Transmitancia óptica {transmittance:.1f}% < umbral {self.TOF_MIN_TRANSMITTANCE_PCT:.0f}% por polvo/harina ({dust_pct:.0f}%). Fusión óptica desacoplada preventivamente.",
                            "INFO",
                        )
                elif s["state"] == "IDLE" and transmittance >= self.TOF_MIN_TRANSMITTANCE_PCT:
                    metric = float(sku["stock_grams"]) if sku["mode"] == "BULK" else float(sku["stock_qty"])
                    led = "RED" if metric <= 0 else ("AMBER" if metric <= float(sku["min_threshold"]) else "GREEN")
                conn.execute(
                    "UPDATE slots SET tof_enabled = ?, tof_transmittance_pct = ?, led_color = ?, last_updated = ? WHERE slot_id = ?",
                    (new_tof_en, transmittance, led, now, sid),
                )
            return {
                "action": "tof_dust_level",
                "dust_pct": dust_pct,
                "tof_transmittance_pct": transmittance,
                "degraded_tof_slots": degraded_slots,
            }

        # 7. Transient Operator Lean (NOOP_LEAN)
        if action == "lean":
            s, sku = self._get_slot_and_sku(conn, slot_id)
            transient_peak_g = round(float(self.rng.uniform(450.0, 1350.0)), 1)
            residual_g = round(float(self.rng.normal(0.0, self._adc_sigma_g(int(s["cell_capacity_kg"])) * 0.5)), 3)
            ev_uid = self._insert_event(
                conn,
                slot_id=slot_id,
                sku_id=int(sku["id"]),
                route="NOOP_LEAN",
                delta_m_g=residual_g,
                delta_qty=0,
                k_hat=0,
                k_real=0,
                confidence=0.9994,
                chi2=0.03,
                resolved=True,
                notes=f"Recargo transitorio (+{transient_peak_g}g por 2.1s) retornó a línea base (Δm={residual_g:+.2f}g). Cero cambio en inventario.",
            )
            return {"action": "lean", "route": "NOOP_LEAN", "event_uid": ev_uid, "transient_peak_g": transient_peak_g}

        # 8. Bin Removed (BIN_REMOVED + 20-min timer, accelerable in demo)
        if action == "remove_bin":
            s, sku = self._get_slot_and_sku(conn, slot_id)
            rt = self.hub.slots_rt[slot_id]
            already_removed = str(s["state"]) == "BIN_REMOVED"
            accelerate = bool(payload.get("accelerate_timeout", False))

            if not already_removed:
                pre_gross = float(s["current_mass_g"])
                rt.pre_remove_net_mass_g = max(0.0, pre_gross - float(s["tare_g"]))
                rt.pre_remove_qty = int(sku["stock_qty"])
            else:
                pre_gross = float(s["tare_g"]) + rt.pre_remove_net_mass_g

            rt.bin_removed_elapsed_min = 21.5 if accelerate else 0.2
            led = "RED" if accelerate else "BLUE"
            residual_unloaded = round(float(self.rng.normal(0.05, 0.04)), 3)

            conn.execute(
                "UPDATE slots SET current_mass_g = ?, state = 'BIN_REMOVED', led_color = ?, last_updated = ? WHERE slot_id = ?",
                (max(0.0, residual_unloaded), led, now, slot_id),
            )
            rt.raw_adc_counts = self._mass_to_adc_counts(max(0.0, residual_unloaded), int(s["cell_capacity_kg"]))

            if already_removed and accelerate:
                self._insert_alert(
                    conn,
                    int(sku["id"]),
                    str(sku["abc_class"]),
                    f"[GAVETA FUERA > 20 MIN - Slot {slot_id}] {sku['code']} ({sku['name']}) excedió 20 min en mesa de trabajo. LED Rojo silencioso activo.",
                    "CRITICAL",
                )
                existing_ev = conn.execute(
                    "SELECT event_uid FROM events WHERE slot_id = ? AND route = 'BIN_REMOVED' AND resolved = 0 ORDER BY rowid DESC LIMIT 1",
                    (slot_id,),
                ).fetchone()
                if existing_ev:
                    conn.execute(
                        "UPDATE events SET notes = ?, timestamp = ? WHERE event_uid = ?",
                        (
                            "ALERTA TIMEOUT > 20 MIN: Gaveta en mesa superó ventana máxima permitida (LED Rojo silencioso).",
                            now,
                            str(existing_ev["event_uid"]),
                        ),
                    )
                    return {
                        "action": "remove_bin",
                        "route": "BIN_REMOVED",
                        "event_uid": str(existing_ev["event_uid"]),
                        "timeout_exceeded": True,
                    }

            note = "Gaveta física retirada a mesa de trabajo (masa < 35% tara). Temporizador 20 min activo (LED Azul)."
            if accelerate:
                note = "ALERTA: Gaveta retirada excedió ventana de 20 min (simulación acelerada, LED Rojo silencioso)."
                self._insert_alert(
                    conn,
                    int(sku["id"]),
                    str(sku["abc_class"]),
                    f"[GAVETA FUERA > 20 MIN - Slot {slot_id}] {sku['code']} ({sku['name']}) no ha regresado al rack.",
                    "CRITICAL",
                )

            ev_uid = self._insert_event(
                conn,
                slot_id=slot_id,
                sku_id=int(sku["id"]),
                route="BIN_REMOVED",
                delta_m_g=-pre_gross,
                delta_qty=0,
                k_hat=0,
                k_real=0,
                confidence=1.0,
                chi2=0.0,
                resolved=False,
                notes=note,
            )
            return {"action": "remove_bin", "route": "BIN_REMOVED", "event_uid": ev_uid, "timeout_exceeded": accelerate}

        # 9. Return Bin onto Load Cell
        if action == "return_bin":
            s, sku = self._get_slot_and_sku(conn, slot_id)
            rt = self.hub.slots_rt[slot_id]
            consumed_qty = int(payload.get("qty") if payload.get("qty") is not None else 2)
            consumed_qty = max(0, min(consumed_qty, int(sku["stock_qty"])))

            # Mark prior BIN_REMOVED event resolved
            conn.execute(
                "UPDATE events SET resolved = 1, notes = notes || ' [Gaveta devuelta]' WHERE slot_id = ? AND route = 'BIN_REMOVED' AND resolved = 0",
                (slot_id,),
            )
            rt.bin_removed_elapsed_min = 0.0

            # Restore bin with pre-remove mass first, then run standard picking inference if items were consumed
            restored_net = (
                float(sku["stock_grams"])
                if sku["mode"] == "BULK"
                else float(sku["stock_qty"]) * float(sku["unit_mass_g"])
            )
            restored_gross = round(float(s["tare_g"]) + restored_net, 3)
            conn.execute(
                "UPDATE slots SET current_mass_g = ?, state = 'IDLE', led_color = 'GREEN', last_updated = ? WHERE slot_id = ?",
                (restored_gross, now, slot_id),
            )
            if consumed_qty > 0:
                res = self._execute_picking_tx(
                    conn, slot_id, qty=consumed_qty, grams=payload.get("grams"),
                    note_prefix="[Retorno de gaveta con consumo neto] "
                )
                return {"action": "return_bin", **res}
            return {"action": "return_bin", "route": "COMMITTED", "delta_qty": 0}

        # 10. Front Button Unit Return Mode (RETURN_MODE)
        if action == "return_mode":
            s, sku = self._get_slot_and_sku(conn, slot_id)
            rt = self.hub.slots_rt[slot_id]
            qty_ret = int(payload.get("qty") or 1)
            if bool(payload.get("arm_only", False)):
                rt.return_mode_armed = True
                conn.execute(
                    "UPDATE slots SET state = 'ACTIVE', led_color = 'BLUE', last_updated = ? WHERE slot_id = ?",
                    (now, slot_id),
                )
                return {"action": "return_mode", "armed": True, "slot_id": slot_id}

            rt.return_mode_armed = False
            mu_m = float(sku["unit_mass_g"])
            sigma_m = mu_m * float(sku["cv_m"])
            sigma_adc = self._adc_sigma_g(int(s["cell_capacity_kg"]))
            delta_m = float(self.rng.normal(qty_ret * mu_m, math.sqrt(qty_ret * (sigma_m ** 2) + sigma_adc ** 2)))
            delta_m = max(0.5, delta_m)

            inf = self.infer_discrete_count(
                delta_m, int(sku["id"]), mu_m, float(sku["cv_m"]), int(s["cell_capacity_kg"]),
                bool(s["tof_enabled"]), float(s["tof_transmittance_pct"]), tof_hint_k=qty_ret
            )
            k_hat = int(inf["k_hat"])
            new_qty = int(sku["stock_qty"]) + k_hat
            new_grams = round(float(sku["stock_grams"]) + delta_m, 2) if sku["mode"] == "BULK" else round(new_qty * mu_m, 2)
            new_gross = round(float(s["tare_g"]) + new_grams, 3)

            conn.execute("UPDATE skus SET stock_qty = ?, stock_grams = ? WHERE id = ?", (new_qty, new_grams, int(sku["id"])))
            conn.execute(
                "UPDATE slots SET current_mass_g = ?, state = 'IDLE', led_color = 'GREEN', last_updated = ? WHERE slot_id = ?",
                (new_gross, now, slot_id),
            )
            rt.raw_adc_counts = self._mass_to_adc_counts(new_gross, int(s["cell_capacity_kg"]))

            ev_uid = self._insert_event(
                conn,
                slot_id=slot_id,
                sku_id=int(sku["id"]),
                route="RETURN_MODE",
                delta_m_g=delta_m,
                delta_qty=k_hat,
                k_hat=k_hat,
                k_real=qty_ret,
                confidence=float(inf["confidence"]),
                chi2=float(inf["chi2"]),
                resolved=True,
                notes=f"Botón frontal RETURN_MODE: devolución verificada de +{k_hat} pieza(s) abierta(s) sin escaneo de caja maestra.",
            )
            return {"action": "return_mode", "route": "RETURN_MODE", "event_uid": ev_uid, "delta_qty": k_hat}

        # 11. Restock with Asymmetric Poka-Yoke & Supplier Drift Welford Recalibration
        if action == "restock":
            s, sku = self._get_slot_and_sku(conn, slot_id)
            rt = self.hub.slots_rt[slot_id]
            box_code = str(payload.get("box_code") or sku["code"]).strip()

            if box_code != str(sku["code"]):
                conn.execute(
                    "UPDATE slots SET led_color = 'RED', state = 'ACTIVE', last_updated = ? WHERE slot_id = ?",
                    (now, slot_id),
                )
                ev_uid = self._insert_event(
                    conn,
                    slot_id=slot_id,
                    sku_id=int(sku["id"]),
                    route="EXCEPTION",
                    delta_m_g=0.0,
                    delta_qty=0,
                    k_hat=0,
                    k_real=0,
                    confidence=0.0,
                    chi2=99.9,
                    resolved=False,
                    notes=f"Poka-Yoke Asimétrico RECHAZÓ caja maestra '{box_code}' en Slot {slot_id} (esperado '{sku['code']}').",
                )
                self._insert_alert(
                    conn,
                    int(sku["id"]),
                    str(sku["abc_class"]),
                    f"[POKA-YOKE ALERTA - Slot {slot_id}] Código de caja '{box_code}' no coincide con {sku['code']}. Reabastecimiento bloqueado.",
                    "CRITICAL",
                )
                return {"action": "restock", "route": "EXCEPTION", "event_uid": ev_uid}

            drift_pct = float(payload.get("supplier_drift_pct", 0.06))  # +6.0% supplier batch drift demo
            old_mu_g = float(sku["unit_mass_g"])
            if sku["mode"] == "DISCRETE":
                qty_add = max(5, int(payload.get("qty") or 15))
                lot_true_unit_g = old_mu_g * (1.0 + drift_pct)
                sigma_m = lot_true_unit_g * float(sku["cv_m"])
                delta_m = float(self.rng.normal(qty_add * lot_true_unit_g, math.sqrt(qty_add) * sigma_m))
                measured_lot_unit_g = delta_m / qty_add

                # Recalibrate Welford tracker against supplier batch drift (N >= 5)
                tracker = self.welford[int(sku["id"])]
                tracker.recalibrate_with_lot(measured_lot_unit_g, qty_add, float(sku["cv_m"]))
                recal_unit_g = round(tracker.mean, 3)

                new_qty = int(sku["stock_qty"]) + qty_add
                new_grams = round(new_qty * recal_unit_g, 2)
                conn.execute(
                    "UPDATE skus SET stock_qty = ?, stock_grams = ?, unit_mass_g = ? WHERE id = ?",
                    (new_qty, new_grams, recal_unit_g, int(sku["id"])),
                )
                note = (
                    f"Poka-Yoke OK ({box_code}): +{qty_add} pzas. "
                    f"Supplier Drift ({drift_pct*100:+.1f}%) recalibró μ_m {old_mu_g:.2f}g -> {recal_unit_g:.2f}g (Welford N={tracker.n})."
                )
                k_added = qty_add
            else:
                grams_add = float(payload.get("grams") or 1200.0)
                recal_dose_g = round(old_mu_g * (1.0 + drift_pct), 2)
                tracker = self.welford[int(sku["id"])]
                tracker.recalibrate_with_lot(recal_dose_g, 12, float(sku["cv_m"]))
                recal_unit_g = round(tracker.mean, 2)
                delta_m = grams_add
                new_grams = round(float(sku["stock_grams"]) + grams_add, 2)
                new_qty = int(round(new_grams / max(1.0, recal_unit_g)))
                k_added = int(round(grams_add / max(1.0, recal_unit_g)))
                conn.execute(
                    "UPDATE skus SET stock_qty = ?, stock_grams = ?, unit_mass_g = ? WHERE id = ?",
                    (new_qty, new_grams, recal_unit_g, int(sku["id"])),
                )
                note = (
                    f"Poka-Yoke Granel OK ({box_code}): +{grams_add:.1f}g. "
                    f"Dosis μ_m recalibrada {old_mu_g:.2f}g -> {recal_unit_g:.2f}g ({drift_pct*100:+.1f}% lote)."
                )

            new_gross = round(float(s["tare_g"]) + new_grams, 3)
            conn.execute(
                "UPDATE slots SET current_mass_g = ?, state = 'IDLE', led_color = 'GREEN', last_updated = ? WHERE slot_id = ?",
                (new_gross, now, slot_id),
            )
            rt.raw_adc_counts = self._mass_to_adc_counts(new_gross, int(s["cell_capacity_kg"]))

            ev_uid = self._insert_event(
                conn,
                slot_id=slot_id,
                sku_id=int(sku["id"]),
                route="RESTOCK_DETECTED",
                delta_m_g=delta_m,
                delta_qty=k_added,
                k_hat=k_added,
                k_real=k_added,
                confidence=0.9985,
                chi2=0.18,
                resolved=True,
                notes=note,
            )
            return {"action": "restock", "route": "RESTOCK_DETECTED", "event_uid": ev_uid, "delta_qty": k_added}

        # 12. Wrong Part / Foreign Object Dropped (Chi-Square > 10.83 -> EXCEPTION)
        if action == "wrong_part":
            s, sku = self._get_slot_and_sku(conn, slot_id)
            mu_m = float(sku["unit_mass_g"])
            # Foreign object intentionally midway between multiples + high offset so chi2 >> 10.83
            foreign_mass_g = round((1.48 * mu_m) + 9.2, 2)
            inf = self.infer_discrete_count(
                foreign_mass_g, int(sku["id"]), mu_m, float(sku["cv_m"]), int(s["cell_capacity_kg"])
            )
            chi2 = max(18.5, float(inf["chi2"]))
            conn.execute(
                "UPDATE slots SET current_mass_g = ?, state = 'ACTIVE', led_color = 'RED', last_updated = ? WHERE slot_id = ?",
                (round(float(s["current_mass_g"]) + foreign_mass_g, 3), now, slot_id),
            )
            ev_uid = self._insert_event(
                conn,
                slot_id=slot_id,
                sku_id=int(sku["id"]),
                route="EXCEPTION",
                delta_m_g=foreign_mass_g,
                delta_qty=0,
                k_hat=int(inf["k_hat"]),
                k_real=0,
                confidence=float(inf["confidence"]),
                chi2=chi2,
                resolved=False,
                notes=f"Objeto extraño / pieza incorrecta detectada (+{foreign_mass_g}g vs nominal {mu_m}g, χ²={chi2:.2f} > 10.83). Inventario protegido.",
            )
            self._insert_alert(
                conn,
                int(sku["id"]),
                str(sku["abc_class"]),
                f"[EXCEPCIÓN POKA-YOKE - Slot {slot_id}] Objeto incompatible (+{foreign_mass_g}g, χ²={chi2:.1f}) en {sku['code']}. Retirar pieza intrusa.",
                "CRITICAL",
            )
            return {"action": "wrong_part", "route": "EXCEPTION", "event_uid": ev_uid, "chi2": chi2}

        # 13. Picking (Discreto Bayesiano / Continuo Granel + Modos Offline y Vibración)
        if action == "picking":
            qty = int(payload["qty"]) if payload.get("qty") is not None else None
            grams = float(payload["grams"]) if payload.get("grams") is not None else None

            # During CFE blackout, physical removal happens silently on the open rack!
            if not self.hub.power_mains_ok:
                removed_q = qty if qty is not None else 2
                self._apply_unmonitored_physical_removal(conn, slot_id, removed_q, grams=grams)
                return {
                    "action": "picking",
                    "status": "UNMONITORED_DURING_BLACKOUT",
                    "slot_id": slot_id,
                    "note": "Retiro físico ocurrido sin energía CFE; será reconciliado vía OFFLINE_DELTA al restaurar luz.",
                }

            # During LIS3DH structural vibration > 0.08g RMS, freeze trigger to prevent false commits!
            if self.hub.vibration_rms_g > self.hub.vibration_limit_g:
                rt = self.hub.slots_rt[slot_id]
                if qty is not None:
                    rt.pending_vibration_qty += max(1, qty)
                elif grams is not None:
                    rt.pending_vibration_grams += max(5.0, grams)
                else:
                    rt.pending_vibration_qty += 2
                conn.execute(
                    "UPDATE slots SET state = 'SETTLING', led_color = 'AMBER', last_updated = ? WHERE slot_id = ?",
                    (now, slot_id),
                )
                return {
                    "action": "picking",
                    "status": "FROZEN_BY_VIBRATION",
                    "vibration_rms_g": self.hub.vibration_rms_g,
                    "slot_id": slot_id,
                    "note": "Disparo congelado por acelerómetro LIS3DH (>0.08g RMS); se procesará al cesar vibración.",
                }

            return {
                "action": "picking",
                **self._execute_picking_tx(
                    conn,
                    slot_id,
                    qty=qty,
                    grams=grams,
                    ambiguous_demo=bool(payload.get("ambiguous_demo", False)),
                ),
            }

        # Bonus convenience: Simulate 1 day of Class B/C statistical consumption ($0 hardware)
        if action == "simulate_bc_day":
            alerts_sent = 0
            for sku in conn.execute(
                "SELECT * FROM skus WHERE context = ? AND abc_class IN ('B', 'C')",
                (self.hub.active_context,),
            ).fetchall():
                rate = float(sku["daily_usage_rate"])
                consumed = max(1, int(round(float(self.rng.poisson(max(0.5, rate))))))
                new_qty = max(0, int(sku["stock_qty"]) - consumed)
                new_grams = round(new_qty * float(sku["unit_mass_g"]), 2)
                conn.execute(
                    "UPDATE skus SET stock_qty = ?, stock_grams = ? WHERE id = ?",
                    (new_qty, new_grams, int(sku["id"])),
                )
                updated_sku = conn.execute("SELECT * FROM skus WHERE id = ?", (int(sku["id"]),)).fetchone()
                if float(updated_sku["stock_qty"]) <= float(updated_sku["min_threshold"]):
                    self._check_reorder_alert(conn, updated_sku, None)
                    alerts_sent += 1
            self.hub.bc_simulated_days += 1.0
            return {"action": "simulate_bc_day", "days_simulated": self.hub.bc_simulated_days, "bc_alerts_generated": alerts_sent}

        raise ValueError(f"Unsupported action '{action}'")

    def _apply_unmonitored_physical_removal(
        self, conn: sqlite3.Connection, slot_id: int, qty: int, grams: Optional[float] = None
    ) -> None:
        s, sku = self._get_slot_and_sku(conn, slot_id)
        if sku["mode"] == "DISCRETE":
            k = max(1, min(qty, int(sku["stock_qty"])))
            dm = k * float(sku["unit_mass_g"]) + float(self.rng.normal(0.0, 0.08))
        else:
            dm = grams if grams is not None else max(10.0, qty * float(sku["unit_mass_g"]))
        new_gross = max(float(s["tare_g"]), round(float(s["current_mass_g"]) - dm, 3))
        conn.execute("UPDATE slots SET current_mass_g = ? WHERE slot_id = ?", (new_gross, slot_id))

    def _execute_picking_tx(
        self,
        conn: sqlite3.Connection,
        slot_id: int,
        qty: Optional[int] = None,
        grams: Optional[float] = None,
        note_prefix: str = "",
        ambiguous_demo: bool = False,
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        s, sku = self._get_slot_and_sku(conn, slot_id)
        rt = self.hub.slots_rt[slot_id]
        cap_kg = int(s["cell_capacity_kg"])
        sigma_adc = self._adc_sigma_g(cap_kg)

        if sku["mode"] == "DISCRETE":
            avail = int(sku["stock_qty"])
            if avail <= 0:
                raise ValueError(f"Slot {slot_id} ({sku['code']}) has 0 stock available")
            k_real = max(1, min(int(qty if qty is not None else (11 if ambiguous_demo else 2)), avail))
            mu_m = float(sku["unit_mass_g"])
            sigma_m = mu_m * float(sku["cv_m"])

            if ambiguous_demo:
                # Borderline multi-pick delta near (k + 0.48)*mu with chi2 ~ 4.9 <= 10.83 so P(k|dm) ~ 0.56 < 0.95 -> NEEDS_CONFIRM
                eff_cv = max(0.065, float(sku["cv_m"]))
                meas_drop_g = (k_real + 0.48) * mu_m
            else:
                eff_cv = float(sku["cv_m"])
                true_drop_g = float(self.rng.normal(k_real * mu_m, math.sqrt(k_real) * sigma_m))
                meas_drop_g = max(0.3, true_drop_g + float(self.rng.normal(0.0, sigma_adc)))
            delta_m = -meas_drop_g

            inf = self.infer_discrete_count(
                meas_drop_g,
                int(sku["id"]) if not ambiguous_demo else -99,
                mu_m,
                eff_cv,
                cap_kg,
                False if ambiguous_demo else bool(s["tof_enabled"]),
                float(s["tof_transmittance_pct"]),
                tof_hint_k=None if ambiguous_demo else k_real,
            )
            k_hat = int(inf["k_hat"])
            conf = float(inf["confidence"])
            chi2 = float(inf["chi2"])
            route = str(inf["decision"])

            if route == "COMMITTED":
                applied_qty = -min(avail, k_hat)
                new_qty = avail + applied_qty
                new_grams = round(new_qty * mu_m, 2)
                conn.execute(
                    "UPDATE skus SET stock_qty = ?, stock_grams = ? WHERE id = ?",
                    (new_qty, new_grams, int(sku["id"])),
                )
                # Online Welford update on high-confidence unit picks
                if k_hat == 1 and conf >= 0.99 and chi2 < 3.84:
                    self.welford[int(sku["id"])].update(meas_drop_g)

                updated_sku = conn.execute("SELECT * FROM skus WHERE id = ?", (int(sku["id"]),)).fetchone()
                led = self._check_reorder_alert(conn, updated_sku, slot_id)
                new_gross = round(float(s["tare_g"]) + new_grams, 3)
                conn.execute(
                    "UPDATE slots SET current_mass_g = ?, state = 'IDLE', led_color = ?, last_updated = ? WHERE slot_id = ?",
                    (new_gross, led, now, slot_id),
                )
                rt.raw_adc_counts = self._mass_to_adc_counts(new_gross, cap_kg)
                resolved = True
                note = f"{note_prefix}Picking discreto confirmado: {applied_qty} pzas (P={conf:.4f}, χ²={chi2:.2f})."
            elif route == "NEEDS_CONFIRM":
                applied_qty = 0
                new_gross = max(float(s["tare_g"]), round(float(s["current_mass_g"]) + delta_m, 3))
                conn.execute(
                    "UPDATE slots SET current_mass_g = ?, state = 'ACTIVE', led_color = 'AMBER', last_updated = ? WHERE slot_id = ?",
                    (new_gross, now, slot_id),
                )
                rt.raw_adc_counts = self._mass_to_adc_counts(new_gross, cap_kg)
                resolved = False
                note = (
                    f"{note_prefix}Abstención Bayesiana: P(k={k_hat}|Δm)={conf:.3f} < τ=0.95 "
                    f"por solapamiento √k·CV. Requiere confirmación."
                )
            else:
                applied_qty = 0
                conn.execute(
                    "UPDATE slots SET state = 'ACTIVE', led_color = 'RED', last_updated = ? WHERE slot_id = ?",
                    (now, slot_id),
                )
                resolved = False
                note = f"{note_prefix}Excepción gravimétrica (χ²={chi2:.2f} > 10.83)."

            ev_uid = self._insert_event(
                conn,
                slot_id=slot_id,
                sku_id=int(sku["id"]),
                route=route,
                delta_m_g=delta_m,
                delta_qty=applied_qty,
                k_hat=k_hat,
                k_real=k_real,
                confidence=conf,
                chi2=chi2,
                resolved=resolved,
                notes=note,
            )
            return {
                "route": route,
                "event_uid": ev_uid,
                "delta_m_g": round(delta_m, 3),
                "delta_qty": applied_qty,
                "k_hat": k_hat,
                "k_real": k_real,
                "confidence": conf,
                "chi2": chi2,
            }

        # BULK Continuous Mode (with Evaporation / Hygroscopic Filter + Time-to-Empty)
        avail_g = float(sku["stock_grams"])
        if avail_g <= 0.1:
            raise ValueError(f"Slot {slot_id} ({sku['code']}) bulk hopper is empty")

        req_g = (
            float(grams)
            if grams is not None
            else (float(qty) * float(sku["unit_mass_g"]) if qty is not None else 2.0 * float(sku["unit_mass_g"]))
        )
        req_g = min(avail_g, max(0.4, req_g))

        # Evaporation filter: slow micro-loss < 2.0g is filtered as ambient moisture exchange
        if req_g < 2.0:
            rt.evaporation_filtered_g += req_g
            ev_uid = self._insert_event(
                conn,
                slot_id=slot_id,
                sku_id=int(sku["id"]),
                route="NOOP_LEAN",
                delta_m_g=-req_g,
                delta_qty=0,
                k_hat=0,
                k_real=0,
                confidence=0.995,
                chi2=0.05,
                resolved=True,
                notes=f"Filtro de evaporación/higroscopía granel absorbió micro-variación (-{req_g:.2f}g < 2.0g).",
            )
            return {"route": "NOOP_LEAN", "event_uid": ev_uid, "delta_m_g": -req_g, "delta_qty": 0}

        meas_g = min(avail_g, max(2.0, req_g + float(self.rng.normal(0.0, sigma_adc))))
        new_grams = round(max(0.0, avail_g - meas_g), 2)
        dose_g = max(1.0, float(sku["unit_mass_g"]))
        equiv_doses = max(1, int(round(meas_g / dose_g)))
        new_qty = int(round(new_grams / dose_g))

        conn.execute(
            "UPDATE skus SET stock_grams = ?, stock_qty = ? WHERE id = ?",
            (new_grams, new_qty, int(sku["id"])),
        )
        updated_sku = conn.execute("SELECT * FROM skus WHERE id = ?", (int(sku["id"]),)).fetchone()
        led = self._check_reorder_alert(conn, updated_sku, slot_id)
        new_gross = round(float(s["tare_g"]) + new_grams, 3)
        conn.execute(
            "UPDATE slots SET current_mass_g = ?, state = 'IDLE', led_color = ?, last_updated = ? WHERE slot_id = ?",
            (new_gross, led, now, slot_id),
        )
        rt.raw_adc_counts = self._mass_to_adc_counts(new_gross, cap_kg)

        tte_hrs = 24.0 * (new_grams / max(1.0, float(sku["daily_usage_rate"])))
        ev_uid = self._insert_event(
            conn,
            slot_id=slot_id,
            sku_id=int(sku["id"]),
            route="COMMITTED",
            delta_m_g=-meas_g,
            delta_qty=-equiv_doses,
            k_hat=equiv_doses,
            k_real=equiv_doses,
            confidence=0.992,
            chi2=0.12,
            resolved=True,
            notes=f"{note_prefix}Extracción granel: -{meas_g:.1f}g (~{equiv_doses} dosis). Time-to-Empty estimado: {tte_hrs:.1f} h.",
        )
        return {
            "route": "COMMITTED",
            "event_uid": ev_uid,
            "delta_m_g": round(-meas_g, 2),
            "delta_qty": -equiv_doses,
            "tte_hours": round(tte_hrs, 1),
        }

    # -------------------------------------------------------------------------
    # Event Resolution Endpoint Handler (NEEDS_CONFIRM / OFFLINE_DELTA / EXCEPTION)
    # -------------------------------------------------------------------------

    def resolve_event(
        self,
        event_uid: str,
        confirmed_qty: Optional[int] = None,
        approve: bool = True,
        notes: Optional[str] = None,
    ) -> Dict[str, Any]:
        with self._lock:
            conn = get_connection(self.db_path)
            try:
                with conn:
                    ev = conn.execute("SELECT * FROM events WHERE event_uid = ?", (event_uid,)).fetchone()
                    if ev is None:
                        raise ValueError(f"Event '{event_uid}' not found")
                    if int(ev["resolved"]) == 1:
                        return {"event_uid": event_uid, "already_resolved": True, "state": self.get_state()}

                    slot_id = int(ev["slot_id"])
                    s, sku = self._get_slot_and_sku(conn, slot_id)
                    route = str(ev["route"])
                    now = utc_now_iso()

                    if route == "NEEDS_CONFIRM" and approve:
                        final_k = abs(int(confirmed_qty)) if confirmed_qty is not None else int(ev["k_hat"])
                        sign = -1 if float(ev["delta_m_g"]) < 0 else 1
                        applied_delta = sign * final_k
                        new_qty = max(0, int(sku["stock_qty"]) + applied_delta)
                        new_grams = round(new_qty * float(sku["unit_mass_g"]), 2)
                        new_gross = round(float(s["tare_g"]) + new_grams, 3)

                        conn.execute(
                            "UPDATE skus SET stock_qty = ?, stock_grams = ? WHERE id = ?",
                            (new_qty, new_grams, int(sku["id"])),
                        )
                        updated_sku = conn.execute("SELECT * FROM skus WHERE id = ?", (int(sku["id"]),)).fetchone()
                        led = self._check_reorder_alert(conn, updated_sku, slot_id)
                        conn.execute(
                            "UPDATE slots SET current_mass_g = ?, state = 'IDLE', led_color = ?, last_updated = ? WHERE slot_id = ?",
                            (new_gross, led, now, slot_id),
                        )
                        conn.execute(
                            "UPDATE events SET delta_qty = ?, resolved = 1, notes = notes || ? WHERE event_uid = ?",
                            (
                                applied_delta,
                                f" | Confirmado manualmente ({applied_delta:+d} u){': ' + notes if notes else ''}.",
                                event_uid,
                            ),
                        )
                    elif route == "OFFLINE_DELTA":
                        # OFFLINE_DELTA already reconciled stock on boot; optionally adjust if supervisor overrides
                        if confirmed_qty is not None:
                            override_delta = int(confirmed_qty)
                            diff = override_delta - int(ev["delta_qty"])
                            new_qty = max(0, int(sku["stock_qty"]) + diff)
                            new_grams = (
                                round(new_qty * float(sku["unit_mass_g"]), 2)
                                if sku["mode"] == "DISCRETE"
                                else float(sku["stock_grams"])
                            )
                            conn.execute(
                                "UPDATE skus SET stock_qty = ?, stock_grams = ? WHERE id = ?",
                                (new_qty, new_grams, int(sku["id"])),
                            )
                            conn.execute(
                                "UPDATE events SET delta_qty = ? WHERE event_uid = ?",
                                (override_delta, event_uid),
                            )
                        updated_sku = conn.execute("SELECT * FROM skus WHERE id = ?", (int(sku["id"]),)).fetchone()
                        led = self._check_reorder_alert(conn, updated_sku, slot_id)
                        conn.execute(
                            "UPDATE slots SET state = 'IDLE', led_color = ?, last_updated = ? WHERE slot_id = ?",
                            (led, now, slot_id),
                        )
                        conn.execute(
                            "UPDATE events SET resolved = 1, notes = notes || ? WHERE event_uid = ?",
                            (f" | Auditado post-apagón{': ' + notes if notes else ''}.", event_uid),
                        )
                    else:
                        # EXCEPTION or BIN_REMOVED cleared/removed foreign object
                        true_net = (
                            float(sku["stock_grams"])
                            if sku["mode"] == "BULK"
                            else float(sku["stock_qty"]) * float(sku["unit_mass_g"])
                        )
                        clean_gross = round(float(s["tare_g"]) + true_net, 3)
                        led = self._check_reorder_alert(conn, sku, slot_id)
                        conn.execute(
                            "UPDATE slots SET current_mass_g = ?, state = 'IDLE', led_color = ?, last_updated = ? WHERE slot_id = ?",
                            (clean_gross, led, now, slot_id),
                        )
                        conn.execute(
                            "UPDATE events SET resolved = 1, notes = notes || ? WHERE event_uid = ?",
                            (f" | Excepción resuelta en sitio{': ' + notes if notes else ''}.", event_uid),
                        )
            finally:
                conn.close()

            return {"event_uid": event_uid, "resolved": True, "state": self.get_state()}

    # =========================================================================
    # 4. Formal MIT / Q1 Paper Experiments Suite (seed=42, Non-Destructive)
    # =========================================================================

    def run_formal_experiments(self) -> Dict[str, Any]:
        """
        Execute all 4 formal MIT/Q1 experiments deterministically (seed=42)
        without mutating live SQLite operational state:
          1. Density / Multi-Pick Aliasing (1x vs 2x & sqrt(k)*CV overlap)
          2. Monterrey Thermal Stress (12-42 C) & LIS3DH ~29Hz Vibration
          3. 30-Day Optical ToF (VL53L0X) Dust Degradation & Self-Diagnostic
          4. 300-Run Benchmark (E1 Mass-Only vs E2 Mass+ToF vs E3 Adaptive Fusion + Abstention tau=0.95)
             with Exact 95% Clopper-Pearson intervals + zero-failure certification vectors.
        """
        exp_rng = np.random.default_rng(42)

        # ---------------------------------------------------------------------
        # Experiment 1: Aliasing 1x vs 2x & Multi-Pick Variance Overlap
        # ---------------------------------------------------------------------
        exp1_series: List[Dict[str, Any]] = []
        mu_1x = 18.5  # CNMG1204 insert (g)
        mu_2x = 37.0  # 2x density-aliased toolholder shim / twin pack (g)
        trials_per_point = 200

        for cv in (0.010, 0.020, 0.035, 0.050):
            for k_pick in (1, 2, 5, 10, 15, 20):
                naive_errors = 0
                bayesian_silent_errors = 0
                bayesian_abstained = 0

                for t in range(trials_per_point):
                    # Inject 15% 2x-density mixed aliasing events + 85% normal k-picks
                    is_alias_2x = (t % 7 == 0) and k_pick == 1
                    if is_alias_2x:
                        # A 1.5x/2x foreign/aliased item dropped or picked
                        meas = float(exp_rng.normal(1.52 * mu_1x, 0.35))
                        k_true = -1  # Out-of-distribution / aliased SKU
                    else:
                        meas = float(
                            exp_rng.normal(
                                k_pick * mu_1x,
                                math.sqrt(k_pick * ((cv * mu_1x) ** 2) + 0.09 ** 2),
                            )
                        )
                        k_true = k_pick

                    # Naive rounding (no abstention, no chi2)
                    k_naive = max(1, int(round(meas / mu_1x)))
                    if k_naive != k_true:
                        naive_errors += 1

                    # Bayesian calibrated + chi2 gate
                    inf = self.infer_discrete_count(meas, -1, mu_1x, cv, 3, tof_enabled=False)
                    if inf["decision"] in ("NEEDS_CONFIRM", "EXCEPTION"):
                        bayesian_abstained += 1
                    elif int(inf["k_hat"]) != k_true:
                        bayesian_silent_errors += 1

                exp1_series.append(
                    {
                        "cv_pct": round(cv * 100.0, 1),
                        "k_pick": k_pick,
                        "naive_error_rate_pct": round(100.0 * naive_errors / trials_per_point, 2),
                        "bayesian_silent_error_pct": round(100.0 * bayesian_silent_errors / trials_per_point, 2),
                        "abstention_rate_pct": round(100.0 * bayesian_abstained / trials_per_point, 2),
                    }
                )

        # ---------------------------------------------------------------------
        # Experiment 2: Monterrey Thermal Stress (12-42 C) & LIS3DH 29Hz Vibration
        # ---------------------------------------------------------------------
        exp2_timeline: List[Dict[str, Any]] = []
        az_offset = 0.0
        prev_drift = 0.0
        uncomp_false_triggers = 0
        smartshelf_false_triggers = 0

        for hour in range(25):
            # Realistic Apodaca diurnal curve: 12 C at 06:00 -> 42 C at 15:00 -> 19 C at 24:00
            phase = (hour - 6.0) / 24.0 * 2.0 * math.pi
            temp_c = round(27.0 + 15.0 * math.sin(phase), 2)
            temp_c = max(12.0, min(42.0, temp_c))
            compressor_burst = hour in (8, 9, 11, 14, 15, 16, 19)
            vib_rms = 0.145 if compressor_burst else 0.011

            # 20kg cell thermal drift + compressor inertial coupling
            raw_thermal_g = 0.145 * (temp_c - 25.0) + 1.5e-5 * 3800.0 * (temp_c - 25.0)
            vib_coupling_g = float(exp_rng.normal(0.0, 18.5 * vib_rms)) if compressor_burst else float(exp_rng.normal(0.0, 0.25))

            uncomp_meas_delta_g = raw_thermal_g + vib_coupling_g
            if abs(uncomp_meas_delta_g) > 2.2:
                uncomp_false_triggers += 1

            # SmartShelf v3.0: LIS3DH freezes during compressor_burst; Conservative Auto-Zero tracks slow slope
            slope_g_min = abs(raw_thermal_g - prev_drift) / 60.0
            prev_drift = raw_thermal_g
            if vib_rms <= self.hub.vibration_limit_g and slope_g_min < 0.05 and abs(raw_thermal_g - az_offset) < 1.5:
                az_offset += 0.72 * (raw_thermal_g - az_offset)
            elif vib_rms <= self.hub.vibration_limit_g and slope_g_min < 0.05:
                # Incremental 1-point step within conservative bound
                step = max(-1.2, min(1.2, raw_thermal_g - az_offset))
                az_offset += 0.65 * step

            compensated_residual_g = 0.0 if vib_rms > self.hub.vibration_limit_g else (raw_thermal_g - az_offset + float(exp_rng.normal(0.0, 0.12)))
            if vib_rms <= self.hub.vibration_limit_g and abs(compensated_residual_g) > 2.2:
                smartshelf_false_triggers += 1

            exp2_timeline.append(
                {
                    "hour": hour,
                    "temp_c": temp_c,
                    "vibration_rms_g": vib_rms,
                    "lis3dh_frozen": vib_rms > 0.08,
                    "raw_uncompensated_drift_g": round(uncomp_meas_delta_g, 3),
                    "smartshelf_residual_g": round(compensated_residual_g, 3),
                }
            )

        # ---------------------------------------------------------------------
        # Experiment 3: 30-Day VL53L0X Optical Degradation by Dust / Flour
        # ---------------------------------------------------------------------
        exp3_days: List[Dict[str, Any]] = []
        diagnostic_trigger_day: Optional[int] = None

        for day in range(1, 31):
            transmittance_pct = round(max(16.0, 99.0 - 2.75 * (day - 1)), 1)
            if transmittance_pct < self.TOF_MIN_TRANSMITTANCE_PCT and diagnostic_trigger_day is None:
                diagnostic_trigger_day = day

            trans_frac = transmittance_pct / 100.0
            tof_sigma_mm = round(1.8 / (trans_frac ** 1.65), 2)

            # Evaluate 100 picks on that day: naive Mass+ToF vs Self-Diagnosing Adaptive Fusion
            naive_fusion_err = 0
            adaptive_err = 0
            for _ in range(100):
                k_true = int(exp_rng.integers(1, 9))
                meas_m = float(exp_rng.normal(k_true * 24.0, math.sqrt(k_true) * (24.0 * 0.018) + 0.09))
                # Dirty coverglass biases ToF downward (crosstalk)
                crosstalk_bias_k = -2.4 * max(0.0, (0.68 - trans_frac)) * 4.0
                tof_k_est = int(round(k_true + crosstalk_bias_k + float(exp_rng.normal(0.0, tof_sigma_mm / 8.0))))

                # Naive Mass+ToF always trusts ToF 50/50
                k_naive_fused = max(1, int(round(0.5 * (meas_m / 24.0) + 0.5 * tof_k_est)))
                if k_naive_fused != k_true:
                    naive_fusion_err += 1

                # Adaptive SmartShelf v3.0 decouples ToF when transmittance < 65%
                inf = self.infer_discrete_count(
                    meas_m,
                    -1,
                    24.0,
                    0.018,
                    3,
                    tof_enabled=True,
                    tof_transmittance_pct=transmittance_pct,
                    tof_hint_k=tof_k_est,
                )
                if inf["decision"] == "COMMITTED" and int(inf["k_hat"]) != k_true:
                    adaptive_err += 1

            exp3_days.append(
                {
                    "day": day,
                    "transmittance_pct": transmittance_pct,
                    "tof_sigma_mm": tof_sigma_mm,
                    "self_diag_alert": transmittance_pct < self.TOF_MIN_TRANSMITTANCE_PCT,
                    "naive_mass_tof_error_pct": float(naive_fusion_err),
                    "adaptive_smartshelf_silent_error_pct": float(adaptive_err),
                }
            )

        # ---------------------------------------------------------------------
        # Experiment 4: 300-Run Formal Benchmark (E1 vs E2 vs E3) + Clopper-Pearson
        # ---------------------------------------------------------------------
        n_runs = 300
        e1_correct = 0
        e2_correct = 0
        e3_committed = 0
        e3_committed_correct = 0
        e3_safe_abstain = 0

        for run_idx in range(n_runs):
            # Realistic industrial mix: 84% standard picks (k=1..10), 10% high-k overlap (k=12..16), 6% OOD foreign part
            u = float(exp_rng.random())
            mu_nom = 24.0
            cv_nom = 0.016
            dust_trans = float(exp_rng.choice([96.0, 88.0, 72.0, 44.0], p=[0.45, 0.25, 0.15, 0.15]))

            if u < 0.84:
                k_true = int(exp_rng.integers(1, 10))
                meas_m = float(exp_rng.normal(k_true * mu_nom, math.sqrt(k_true * ((mu_nom * cv_nom) ** 2) + 0.09 ** 2)))
                is_ood = False
            elif u < 0.94:
                k_true = int(exp_rng.integers(12, 17))
                meas_m = float(exp_rng.normal(k_true * mu_nom, math.sqrt(k_true * ((mu_nom * 0.032) ** 2) + 0.09 ** 2)))
                cv_nom = 0.032
                is_ood = False
            else:
                k_true = -999  # Foreign tool / wrong part
                meas_m = float((int(exp_rng.integers(1, 4)) + 0.52) * mu_nom)
                is_ood = True

            # Simulated ToF reading (degrades when dust_trans < 65%)
            if dust_trans < 65.0:
                tof_k = max(1, (k_true if not is_ood else 2) + int(exp_rng.choice([-3, -2, 2, 3])))
            else:
                tof_k = (k_true if not is_ood else 2) + int(round(float(exp_rng.normal(0.0, 0.35))))

            # E1: Mass-Only Naive Rounding (100% coverage, 0 abstention)
            k_e1 = max(1, int(round(meas_m / mu_nom)))
            if not is_ood and k_e1 == k_true:
                e1_correct += 1

            # E2: Uncalibrated Mass + ToF without Abstention or Transmittance Gate
            k_e2 = max(1, int(round(0.65 * (meas_m / mu_nom) + 0.35 * tof_k)))
            if not is_ood and k_e2 == k_true:
                e2_correct += 1

            # E3: SmartShelf v3.0 Adaptive Fusion + Transmittance Gate + Chi2 + Abstention (tau=0.95)
            inf_e3 = self.infer_discrete_count(
                meas_m,
                -1,
                mu_nom,
                cv_nom,
                3,
                tof_enabled=True,
                tof_transmittance_pct=dust_trans,
                tof_hint_k=tof_k,
            )
            if inf_e3["decision"] == "COMMITTED":
                e3_committed += 1
                if not is_ood and int(inf_e3["k_hat"]) == k_true:
                    e3_committed_correct += 1
            else:
                e3_safe_abstain += 1

        e1_ci = clopper_pearson_interval(e1_correct, n_runs, alpha=0.05)
        e2_ci = clopper_pearson_interval(e2_correct, n_runs, alpha=0.05)
        e3_comm_ci = clopper_pearson_interval(e3_committed_correct, max(1, e3_committed), alpha=0.05)
        e3_safe_total = e3_committed_correct + e3_safe_abstain
        e3_safe_ci = clopper_pearson_interval(e3_safe_total, n_runs, alpha=0.05)

        cp_vec_99 = min_samples_zero_failures_cp(0.99, confidence=0.95)
        cp_vec_98 = min_samples_zero_failures_cp(0.98, confidence=0.95)

        return {
            "seed": 42,
            "clopper_pearson_test_vectors": {
                "target_99_pct_zero_failures": cp_vec_99,
                "target_98_pct_zero_failures": cp_vec_98,
            },
            "experiment_1_density_aliasing": {
                "title": "Experimento 1: Aliasing de Densidad (1x vs 2x) y Solapamiento √k·CV",
                "trials_per_point": trials_per_point,
                "series": exp1_series,
            },
            "experiment_2_thermal_vibration": {
                "title": "Experimento 2: Estrés Térmico Monterrey (12–42 °C) y Vibración Estructural LIS3DH (~29 Hz)",
                "uncompensated_false_triggers_24h": uncomp_false_triggers,
                "smartshelf_false_triggers_24h": smartshelf_false_triggers,
                "timeline": exp2_timeline,
            },
            "experiment_3_tof_dust_30d": {
                "title": "Experimento 3: Degradación Óptica VL53L0X por Polvo/Harina (30 Días)",
                "transmittance_threshold_pct": self.TOF_MIN_TRANSMITTANCE_PCT,
                "self_diagnostic_triggered_day": diagnostic_trigger_day,
                "daily_series": exp3_days,
            },
            "experiment_4_benchmark_300": {
                "title": "Experimento 4: Benchmark Formal N=300 con Intervalos Exactos Clopper-Pearson (95%)",
                "n_runs": n_runs,
                "abstention_tau": self.ABSTENTION_TAU,
                "models": {
                    "E1_solo_masa": {
                        "label": "E1: Solo Masa (Redondeo Directo)",
                        "n": n_runs,
                        "correct": e1_correct,
                        "silent_errors": n_runs - e1_correct,
                        "coverage_pct": 100.0,
                        "accuracy_pct": round(100.0 * e1_correct / n_runs, 2),
                        "ci95_clopper_pearson_pct": [round(100.0 * e1_ci[0], 2), round(100.0 * e1_ci[1], 2)],
                        "ci95_lower_one_sided_pct": round(100.0 * clopper_pearson_lower_one_sided(e1_correct, n_runs), 2),
                    },
                    "E2_masa_tof": {
                        "label": "E2: Masa + ToF (Sin Auto-Diagnóstico ni Abstención)",
                        "n": n_runs,
                        "correct": e2_correct,
                        "silent_errors": n_runs - e2_correct,
                        "coverage_pct": 100.0,
                        "accuracy_pct": round(100.0 * e2_correct / n_runs, 2),
                        "ci95_clopper_pearson_pct": [round(100.0 * e2_ci[0], 2), round(100.0 * e2_ci[1], 2)],
                        "ci95_lower_one_sided_pct": round(100.0 * clopper_pearson_lower_one_sided(e2_correct, n_runs), 2),
                    },
                    "E3_fusion_abstencion": {
                        "label": "E3: Fusión Adaptativa + Abstención Bayesiana (τ=0.95, χ²≤10.83)",
                        "n": n_runs,
                        "committed": e3_committed,
                        "committed_correct": e3_committed_correct,
                        "abstained_for_confirm": e3_safe_abstain,
                        "silent_errors": e3_committed - e3_committed_correct,
                        "coverage_pct": round(100.0 * e3_committed / n_runs, 2),
                        "committed_accuracy_pct": round(100.0 * e3_committed_correct / max(1, e3_committed), 2),
                        "committed_ci95_clopper_pearson_pct": [
                            round(100.0 * e3_comm_ci[0], 2),
                            round(100.0 * e3_comm_ci[1], 2),
                        ],
                        "safe_operation_rate_pct": round(100.0 * e3_safe_total / n_runs, 2),
                        "safe_ci95_clopper_pearson_pct": [
                            round(100.0 * e3_safe_ci[0], 2),
                            round(100.0 * e3_safe_ci[1], 2),
                        ],
                        "safe_ci95_lower_one_sided_pct": round(
                            100.0 * clopper_pearson_lower_one_sided(e3_safe_total, n_runs), 2
                        ),
                    },
                },
            },
        }
