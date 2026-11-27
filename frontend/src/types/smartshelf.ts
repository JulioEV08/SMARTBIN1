export type ShelfContext = 'CNC_MRO' | 'COFFEE_BULK';
export type AbcClass = 'A' | 'B' | 'C';
export type InventoryMode = 'DISCRETE' | 'BULK';

export type SlotMachineState =
  | 'IDLE'
  | 'ACTIVE'
  | 'SETTLING'
  | 'BIN_REMOVED'
  | 'MANUAL_DEGRADED'
  | 'OFFLINE';

export type LedColor = 'OFF' | 'BLUE' | 'GREEN' | 'AMBER' | 'RED';

export type EventRoute =
  | 'COMMITTED'
  | 'NOOP_LEAN'
  | 'BIN_REMOVED'
  | 'RESTOCK_DETECTED'
  | 'RETURN_MODE'
  | 'POWER_RECONCILE'
  | 'OFFLINE_DELTA'
  | 'NEEDS_CONFIRM'
  | 'EXCEPTION';

export type RightTabId =
  | 'OPERACION'
  | 'SQLITE'
  | 'SENALES'
  | 'MIT_LAB'
  | 'BOM_FRONTERAS';

export interface SlotState {
  slot_id: number;
  hub_id: string;
  sku_id: number;
  cell_capacity_kg: 3 | 20;
  tare_g: number;
  current_mass_g: number;
  state: SlotMachineState;
  led_color: LedColor;
  tof_enabled: boolean;
  tof_transmittance_pct: number;
  last_updated: string;
  sku_code: string;
  sku_name: string;
  context: ShelfContext;
  abc_class: AbcClass;
  mode: InventoryMode;
  unit_mass_g: number;
  cv_m: number;
  unit_cost_mxn: number;
  stock_qty: number;
  stock_grams: number;
  min_threshold: number;
  daily_usage_rate: number;
  supplier_name: string;
  downtime_cost_hr_mxn: number;
  net_mass_g: number;
  tte_hours: number;
  thermal_drift_g: number;
  auto_zero_offset_g: number;
  slope_g_min: number;
  auto_zero_active: boolean;
  raw_adc_counts: number;
  return_mode_armed: boolean;
  bin_removed_elapsed_min: number;
  welford_n: number;
  welford_mean_g: number;
}

export interface SkuItem {
  id: number;
  code: string;
  name: string;
  context: ShelfContext;
  abc_class: AbcClass;
  mode: InventoryMode;
  unit_mass_g: number;
  cv_m: number;
  unit_cost_mxn: number;
  stock_qty: number;
  stock_grams: number;
  min_threshold: number;
  daily_usage_rate: number;
  supplier_name: string;
  downtime_cost_hr_mxn: number;
}

export interface HubTelemetry {
  hub_id: string;
  online: boolean;
  power_mains_ok: boolean;
  supercap_charge_pct: number;
  hub_crashed: boolean;
  hub_crash_elapsed_s: number;
  temp_c: number;
  compressor_on: boolean;
  vibration_rms_g: number;
  vibration_limit_g: number;
  vibration_frozen: boolean;
  tof_dust_pct: number;
  seq_counter: number;
  timestamp: string;
}

export interface ShelfEvent {
  event_uid: string;
  hub_id: string;
  slot_id: number;
  sku_id: number;
  sku_code?: string;
  sku_name?: string;
  timestamp: string;
  route: EventRoute;
  delta_m_g: number;
  delta_qty: number;
  k_hat: number;
  k_real: number;
  confidence: number;
  chi2: number;
  resolved: boolean;
  notes: string;
}

export interface WhatsAppAlert {
  id: number;
  timestamp: string;
  sku_id: number;
  sku_code?: string;
  sku_name?: string;
  abc_class: AbcClass;
  message: string;
  severity: 'INFO' | 'REORDER' | 'CRITICAL';
}

export interface PowerSnapshot {
  id: number;
  hub_id: string;
  slot_id: number;
  saved_mass_g: number;
  saved_qty: number;
  snapshot_time: string;
  reconciled: boolean;
}

export interface SystemKpis {
  inventory_value_mxn: number;
  protected_downtime_hr_mxn: number;
  total_events: number;
  unresolved_events: number;
  class_a_slots: number;
  software_bc_skus: number;
}

export interface SmartShelfState {
  active_context: ShelfContext;
  hub: HubTelemetry;
  slots: SlotState[];
  skus: SkuItem[];
  recent_events: ShelfEvent[];
  unresolved_events: ShelfEvent[];
  whatsapp_alerts: WhatsAppAlert[];
  power_snapshots: PowerSnapshot[];
  kpis: SystemKpis;
}

export type CameraPreset = 'WORKSHOP' | 'RAIL_FRONT' | 'CUTAWAY_ADC' | 'HUB_DETAIL';
export type HandActionKind = 'PICKING' | 'RESTOCK' | 'LEAN' | 'RETURN_MODE' | 'WRONG_PART';

export interface HandAnimationTrigger {
  id: number;
  slotId: number;
  kind: HandActionKind;
  startedAt: number;
  durationMs: number;
}

export interface ActionPayload {
  action:
    | 'picking'
    | 'restock'
    | 'lean'
    | 'remove_bin'
    | 'return_bin'
    | 'return_mode'
    | 'wrong_part'
    | 'compressor_toggle'
    | 'blackout_start'
    | 'blackout_restore'
    | 'hub_crash_toggle'
    | 'tof_dust_level'
    | 'temp_c'
    | 'reset'
    | 'simulate_bc_day';
  slot_id?: number;
  qty?: number;
  grams?: number;
  value?: number;
  temp_c?: number;
  dust_pct?: number;
  tof_enabled?: boolean;
  enabled?: boolean;
  box_code?: string;
  supplier_drift_pct?: number;
  accelerate_timeout?: boolean;
  arm_only?: boolean;
  ambiguous_demo?: boolean;
  offline_picks?: Record<number, number>;
}

export interface SqlQueryResult {
  query: string;
  columns: string[];
  rows: Record<string, unknown>[];
  row_count: number;
  elapsed_ms: number;
  readonly_enforced: boolean;
}

export interface ClopperPearsonVector {
  target_reliability: number;
  confidence: number;
  zero_failures: number;
  n_required: number;
  lower_bound_at_n: number;
  lower_bound_at_n_minus_1: number;
  certified: boolean;
}

export interface ExperimentsResponse {
  seed: number;
  clopper_pearson_test_vectors: {
    target_99_pct_zero_failures: ClopperPearsonVector;
    target_98_pct_zero_failures: ClopperPearsonVector;
  };
  experiment_1_density_aliasing: {
    title: string;
    trials_per_point: number;
    series: {
      cv_pct: number;
      k_pick: number;
      naive_error_rate_pct: number;
      bayesian_silent_error_pct: number;
      abstention_rate_pct: number;
    }[];
  };
  experiment_2_thermal_vibration: {
    title: string;
    uncompensated_false_triggers_24h: number;
    smartshelf_false_triggers_24h: number;
    timeline: {
      hour: number;
      temp_c: number;
      vibration_rms_g: number;
      lis3dh_frozen: boolean;
      raw_uncompensated_drift_g: number;
      smartshelf_residual_g: number;
    }[];
  };
  experiment_3_tof_dust_30d: {
    title: string;
    transmittance_threshold_pct: number;
    self_diagnostic_triggered_day: number | null;
    daily_series: {
      day: number;
      transmittance_pct: number;
      tof_sigma_mm: number;
      self_diag_alert: boolean;
      naive_mass_tof_error_pct: number;
      adaptive_smartshelf_silent_error_pct: number;
    }[];
  };
  experiment_4_benchmark_300: {
    title: string;
    n_runs: number;
    abstention_tau: number;
    models: {
      E1_solo_masa: {
        label: string;
        n: number;
        correct: number;
        silent_errors: number;
        coverage_pct: number;
        accuracy_pct: number;
        ci95_clopper_pearson_pct: [number, number];
        ci95_lower_one_sided_pct: number;
      };
      E2_masa_tof: {
        label: string;
        n: number;
        correct: number;
        silent_errors: number;
        coverage_pct: number;
        accuracy_pct: number;
        ci95_clopper_pearson_pct: [number, number];
        ci95_lower_one_sided_pct: number;
      };
      E3_fusion_abstencion: {
        label: string;
        n: number;
        committed: number;
        committed_correct: number;
        abstained_for_confirm: number;
        silent_errors: number;
        coverage_pct: number;
        committed_accuracy_pct: number;
        committed_ci95_clopper_pearson_pct: [number, number];
        safe_operation_rate_pct: number;
        safe_ci95_clopper_pearson_pct: [number, number];
        safe_ci95_lower_one_sided_pct: number;
      };
    };
  };
}
