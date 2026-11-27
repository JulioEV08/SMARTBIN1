import { create } from 'zustand';
import {
  ActionPayload,
  CameraPreset,
  ExperimentsResponse,
  HandActionKind,
  HandAnimationTrigger,
  RightTabId,
  ShelfContext,
  SkuItem,
  SlotState,
  SmartShelfState,
  SqlQueryResult,
} from '../types/smartshelf';

const FALLBACK_CNC_SLOTS: SlotState[] = [
  {
    slot_id: 1,
    hub_id: 'HUB-NL-01',
    sku_id: 1,
    cell_capacity_kg: 3,
    tare_g: 260,
    current_mass_g: 944.5,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: true,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'CNC-A01',
    sku_name: 'Inserto Carburo CNMG1204',
    context: 'CNC_MRO',
    abc_class: 'A',
    mode: 'DISCRETE',
    unit_mass_g: 18.5,
    cv_m: 0.012,
    unit_cost_mxn: 185,
    stock_qty: 37,
    stock_grams: 684.5,
    min_threshold: 12,
    daily_usage_rate: 6.5,
    supplier_name: 'Herramientas Regiomontanas Apodaca',
    downtime_cost_hr_mxn: 5500,
    net_mass_g: 684.5,
    tte_hours: 136.6,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.006,
    auto_zero_active: true,
    raw_adc_counts: 2780680,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 15,
    welford_mean_g: 18.5,
  },
  {
    slot_id: 2,
    hub_id: 'HUB-NL-01',
    sku_id: 2,
    cell_capacity_kg: 3,
    tare_g: 285,
    current_mass_g: 1757.0,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: false,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'CNC-A02',
    sku_name: 'Broca Carburo 1/2"',
    context: 'CNC_MRO',
    abc_class: 'A',
    mode: 'DISCRETE',
    unit_mass_g: 92.0,
    cv_m: 0.015,
    unit_cost_mxn: 420,
    stock_qty: 16,
    stock_grams: 1472.0,
    min_threshold: 5,
    daily_usage_rate: 2.2,
    supplier_name: 'Kennametal Distribuidora Monterrey',
    downtime_cost_hr_mxn: 4800,
    net_mass_g: 1472.0,
    tte_hours: 174.5,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.005,
    auto_zero_active: true,
    raw_adc_counts: 4811930,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 12,
    welford_mean_g: 92.0,
  },
  {
    slot_id: 3,
    hub_id: 'HUB-NL-01',
    sku_id: 3,
    cell_capacity_kg: 20,
    tare_g: 620,
    current_mass_g: 4100.0,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: false,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'CNC-A03',
    sku_name: 'Válvula Neumática 1/4"',
    context: 'CNC_MRO',
    abc_class: 'A',
    mode: 'DISCRETE',
    unit_mass_g: 145.0,
    cv_m: 0.018,
    unit_cost_mxn: 310,
    stock_qty: 24,
    stock_grams: 3480.0,
    min_threshold: 6,
    daily_usage_rate: 1.8,
    supplier_name: 'Neumática Industrial San Nicolás',
    downtime_cost_hr_mxn: 6200,
    net_mass_g: 3480.0,
    tte_hours: 320.0,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.008,
    auto_zero_active: true,
    raw_adc_counts: 1956930,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 12,
    welford_mean_g: 145.0,
  },
  {
    slot_id: 4,
    hub_id: 'HUB-NL-01',
    sku_id: 4,
    cell_capacity_kg: 20,
    tare_g: 640,
    current_mass_g: 4032.0,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: true,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'CNC-A04',
    sku_name: 'Balero 6204-2RS',
    context: 'CNC_MRO',
    abc_class: 'A',
    mode: 'DISCRETE',
    unit_mass_g: 106.0,
    cv_m: 0.01,
    unit_cost_mxn: 145,
    stock_qty: 32,
    stock_grams: 3392.0,
    min_threshold: 8,
    daily_usage_rate: 3.0,
    supplier_name: 'Baleros y Bandas de Monterrey',
    downtime_cost_hr_mxn: 5200,
    net_mass_g: 3392.0,
    tte_hours: 256.0,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.007,
    auto_zero_active: true,
    raw_adc_counts: 1931430,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 12,
    welford_mean_g: 106.0,
  },
  {
    slot_id: 5,
    hub_id: 'HUB-NL-01',
    sku_id: 5,
    cell_capacity_kg: 3,
    tare_g: 270,
    current_mass_g: 1230.0,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: false,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'CNC-A05',
    sku_name: 'Sensor Inductivo M12',
    context: 'CNC_MRO',
    abc_class: 'A',
    mode: 'DISCRETE',
    unit_mass_g: 64.0,
    cv_m: 0.02,
    unit_cost_mxn: 390,
    stock_qty: 15,
    stock_grams: 960.0,
    min_threshold: 4,
    daily_usage_rate: 1.2,
    supplier_name: 'Automatización Regia Guadalupe',
    downtime_cost_hr_mxn: 7000,
    net_mass_g: 960.0,
    tte_hours: 300.0,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.006,
    auto_zero_active: true,
    raw_adc_counts: 3494430,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 12,
    welford_mean_g: 64.0,
  },
  {
    slot_id: 6,
    hub_id: 'HUB-NL-01',
    sku_id: 6,
    cell_capacity_kg: 3,
    tare_g: 250,
    current_mass_g: 1090.0,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: true,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'CNC-A06',
    sku_name: 'Sello Hidráulico Viton',
    context: 'CNC_MRO',
    abc_class: 'A',
    mode: 'DISCRETE',
    unit_mass_g: 24.0,
    cv_m: 0.016,
    unit_cost_mxn: 110,
    stock_qty: 35,
    stock_grams: 840.0,
    min_threshold: 10,
    daily_usage_rate: 4.0,
    supplier_name: 'Sellos y Empaques Parque Stiva',
    downtime_cost_hr_mxn: 4500,
    net_mass_g: 840.0,
    tte_hours: 210.0,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.005,
    auto_zero_active: true,
    raw_adc_counts: 3144430,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 12,
    welford_mean_g: 24.0,
  },
];

const FALLBACK_COFFEE_SLOTS: SlotState[] = [
  {
    slot_id: 1,
    hub_id: 'HUB-NL-01',
    sku_id: 19,
    cell_capacity_kg: 20,
    tare_g: 780,
    current_mass_g: 4980,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: true,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'COF-A01',
    sku_name: 'Grano Etiopía Lavado',
    context: 'COFFEE_BULK',
    abc_class: 'A',
    mode: 'BULK',
    unit_mass_g: 18.5,
    cv_m: 0.025,
    unit_cost_mxn: 780,
    stock_qty: 227,
    stock_grams: 4200,
    min_threshold: 900,
    daily_usage_rate: 1350,
    supplier_name: 'Tostadores Especialidad San Pedro',
    downtime_cost_hr_mxn: 3200,
    net_mass_g: 4200,
    tte_hours: 74.7,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.008,
    auto_zero_active: true,
    raw_adc_counts: 2286930,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 12,
    welford_mean_g: 18.5,
  },
  {
    slot_id: 2,
    hub_id: 'HUB-NL-01',
    sku_id: 20,
    cell_capacity_kg: 3,
    tare_g: 310,
    current_mass_g: 990,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: true,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'COF-A02',
    sku_name: 'Matcha Ceremonial',
    context: 'COFFEE_BULK',
    abc_class: 'A',
    mode: 'BULK',
    unit_mass_g: 4.0,
    cv_m: 0.02,
    unit_cost_mxn: 1200,
    stock_qty: 170,
    stock_grams: 680,
    min_threshold: 150,
    daily_usage_rate: 110,
    supplier_name: 'Importadora Uji Monterrey',
    downtime_cost_hr_mxn: 1800,
    net_mass_g: 680,
    tte_hours: 148.4,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.006,
    auto_zero_active: true,
    raw_adc_counts: 2894430,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 12,
    welford_mean_g: 4.0,
  },
  {
    slot_id: 3,
    hub_id: 'HUB-NL-01',
    sku_id: 21,
    cell_capacity_kg: 20,
    tare_g: 690,
    current_mass_g: 3840,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: false,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'COF-A03',
    sku_name: 'Proteína Aislada',
    context: 'COFFEE_BULK',
    abc_class: 'A',
    mode: 'BULK',
    unit_mass_g: 30.0,
    cv_m: 0.022,
    unit_cost_mxn: 680,
    stock_qty: 105,
    stock_grams: 3150,
    min_threshold: 600,
    daily_usage_rate: 540,
    supplier_name: 'Nutrición Funcional Valle Oriente',
    downtime_cost_hr_mxn: 1400,
    net_mass_g: 3150,
    tte_hours: 140.0,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.007,
    auto_zero_active: true,
    raw_adc_counts: 1859430,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 12,
    welford_mean_g: 30.0,
  },
  {
    slot_id: 4,
    hub_id: 'HUB-NL-01',
    sku_id: 22,
    cell_capacity_kg: 20,
    tare_g: 650,
    current_mass_g: 3450,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: false,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'COF-A04',
    sku_name: 'Cacao Orgánico',
    context: 'COFFEE_BULK',
    abc_class: 'A',
    mode: 'BULK',
    unit_mass_g: 20.0,
    cv_m: 0.024,
    unit_cost_mxn: 450,
    stock_qty: 140,
    stock_grams: 2800,
    min_threshold: 500,
    daily_usage_rate: 420,
    supplier_name: 'Cacaoteros del Sur Distribución NL',
    downtime_cost_hr_mxn: 1100,
    net_mass_g: 2800,
    tte_hours: 160.0,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.006,
    auto_zero_active: true,
    raw_adc_counts: 1713180,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 12,
    welford_mean_g: 20.0,
  },
  {
    slot_id: 5,
    hub_id: 'HUB-NL-01',
    sku_id: 23,
    cell_capacity_kg: 3,
    tare_g: 290,
    current_mass_g: 1440,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: false,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'COF-A05',
    sku_name: 'Almendra Fileteada',
    context: 'COFFEE_BULK',
    abc_class: 'A',
    mode: 'BULK',
    unit_mass_g: 25.0,
    cv_m: 0.03,
    unit_cost_mxn: 390,
    stock_qty: 46,
    stock_grams: 1150,
    min_threshold: 250,
    daily_usage_rate: 220,
    supplier_name: 'Selectos Central de Abastos Guadalupe',
    downtime_cost_hr_mxn: 950,
    net_mass_g: 1150,
    tte_hours: 125.5,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.006,
    auto_zero_active: true,
    raw_adc_counts: 4019430,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 12,
    welford_mean_g: 25.0,
  },
  {
    slot_id: 6,
    hub_id: 'HUB-NL-01',
    sku_id: 24,
    cell_capacity_kg: 3,
    tare_g: 240,
    current_mass_g: 1570,
    state: 'IDLE',
    led_color: 'GREEN',
    tof_enabled: true,
    tof_transmittance_pct: 98.5,
    last_updated: new Date().toISOString(),
    sku_code: 'COF-A06',
    sku_name: 'Vasos Compostables 12oz',
    context: 'COFFEE_BULK',
    abc_class: 'A',
    mode: 'DISCRETE',
    unit_mass_g: 14.0,
    cv_m: 0.018,
    unit_cost_mxn: 3.8,
    stock_qty: 95,
    stock_grams: 1330,
    min_threshold: 25,
    daily_usage_rate: 75,
    supplier_name: 'EcoEmpaques Regiomontanos',
    downtime_cost_hr_mxn: 2800,
    net_mass_g: 1330,
    tte_hours: 30.4,
    thermal_drift_g: 0,
    auto_zero_offset_g: 0,
    slope_g_min: 0.005,
    auto_zero_active: true,
    raw_adc_counts: 4344430,
    return_mode_armed: false,
    bin_removed_elapsed_min: 0,
    welford_n: 12,
    welford_mean_g: 14.0,
  },
];

const FALLBACK_BC_SKUS: SkuItem[] = [
  {
    id: 7,
    code: 'CNC-B01',
    name: 'Machuelo HSS M8x1.25',
    context: 'CNC_MRO',
    abc_class: 'B',
    mode: 'DISCRETE',
    unit_mass_g: 28,
    cv_m: 0.02,
    unit_cost_mxn: 95,
    stock_qty: 14,
    stock_grams: 392,
    min_threshold: 6,
    daily_usage_rate: 1.5,
    supplier_name: 'Herramientas Regiomontanas Apodaca',
    downtime_cost_hr_mxn: 1200,
  },
  {
    id: 13,
    code: 'CNC-C01',
    name: 'Tornillo Allen M4x16 Pavonado',
    context: 'CNC_MRO',
    abc_class: 'C',
    mode: 'DISCRETE',
    unit_mass_g: 2.1,
    cv_m: 0.035,
    unit_cost_mxn: 0.6,
    stock_qty: 320,
    stock_grams: 672,
    min_threshold: 100,
    daily_usage_rate: 28,
    supplier_name: 'Tornillos y Tuercas Colón MTY',
    downtime_cost_hr_mxn: 250,
  },
  {
    id: 15,
    code: 'CNC-C03',
    name: 'Cinta Teflón Industrial 1/2"',
    context: 'CNC_MRO',
    abc_class: 'C',
    mode: 'DISCRETE',
    unit_mass_g: 11,
    cv_m: 0.04,
    unit_cost_mxn: 12.5,
    stock_qty: 18,
    stock_grams: 198,
    min_threshold: 8,
    daily_usage_rate: 2.5,
    supplier_name: 'Ferretería Industrial Churubusco',
    downtime_cost_hr_mxn: 200,
  },
];

const INITIAL_FALLBACK_STATE: SmartShelfState = {
  active_context: 'CNC_MRO',
  hub: {
    hub_id: 'HUB-NL-01',
    online: true,
    power_mains_ok: true,
    supercap_charge_pct: 100,
    hub_crashed: false,
    hub_crash_elapsed_s: 0,
    temp_c: 25.0,
    compressor_on: false,
    vibration_rms_g: 0.012,
    vibration_limit_g: 0.08,
    vibration_frozen: false,
    tof_dust_pct: 1.5,
    seq_counter: 1,
    timestamp: new Date().toISOString(),
  },
  slots: FALLBACK_CNC_SLOTS,
  skus: FALLBACK_BC_SKUS,
  recent_events: [],
  unresolved_events: [],
  whatsapp_alerts: [
    {
      id: 1,
      timestamp: new Date().toISOString(),
      sku_id: 1,
      sku_code: 'CNC-A01',
      sku_name: 'Inserto Carburo CNMG1204',
      abc_class: 'A',
      message:
        '[MechaNova HUB-NL-01] Sistema inicializado en modo WAL (Apodaca CNC_MRO). 6 celdas NAU7802 24-bit en línea, sin re-tara en arranque.',
      severity: 'INFO',
    },
  ],
  power_snapshots: [],
  kpis: {
    inventory_value_mxn: 35850.0,
    protected_downtime_hr_mxn: 33200.0,
    total_events: 0,
    unresolved_events: 0,
    class_a_slots: 6,
    software_bc_skus: 12,
  },
};

interface SmartShelfStore {
  shelf: SmartShelfState;
  backendConnected: boolean;
  wsConnected: boolean;
  isBusy: boolean;
  lastActionNote: string | null;
  stateVersion: number;

  // Track pre/post mass steps per slot for 60 FPS NAU7802 waveform markers
  mPreBySlot: Record<number, number>;

  // Right-panel tab & 3D controls
  activeTab: RightTabId;
  selectedSlotId: number;
  cameraPreset: CameraPreset;
  explodeFactor: number;
  xrayMode: boolean;
  showBomLabels: boolean;
  showTofModule: boolean;
  handAnim: HandAnimationTrigger | null;
  supercapFlashUntil: number;

  // MIT Lab Cached Results
  experimentsData: ExperimentsResponse | null;
  experimentsLoading: boolean;

  setActiveTab: (tab: RightTabId) => void;
  setSelectedSlotId: (slotId: number) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  setExplodeFactor: (val: number) => void;
  setXrayMode: (enabled: boolean) => void;
  setShowBomLabels: (enabled: boolean) => void;
  setShowTofModule: (enabled: boolean) => void;

  fetchInitialState: () => Promise<void>;
  connectWebSocket: () => () => void;
  switchContext: (ctx: ShelfContext) => Promise<void>;
  dispatchAction: (payload: ActionPayload) => Promise<void>;
  resolveEvent: (eventUid: string, confirmedQty?: number, notes?: string) => Promise<void>;
  runSqlQuery: (query: string, limit?: number) => Promise<SqlQueryResult>;
  runExperiments: () => Promise<ExperimentsResponse | null>;
}

let handAnimSeq = 1;

function computeUpdatedMPre(
  prevSlots: SlotState[],
  nextSlots: SlotState[],
  prevMap: Record<number, number>
): Record<number, number> {
  const updated = { ...prevMap };
  for (const ns of nextSlots) {
    const ps = prevSlots.find((s) => s.slot_id === ns.slot_id);
    if (!ps) {
      if (updated[ns.slot_id] === undefined) updated[ns.slot_id] = ns.current_mass_g;
    } else if (Math.abs(ns.current_mass_g - ps.current_mass_g) > 1.8) {
      updated[ns.slot_id] = ps.current_mass_g;
    } else if (updated[ns.slot_id] === undefined) {
      updated[ns.slot_id] = ns.current_mass_g;
    }
  }
  return updated;
}

export const useSmartShelfStore = create<SmartShelfStore>((set, get) => ({
  shelf: INITIAL_FALLBACK_STATE,
  backendConnected: false,
  wsConnected: false,
  isBusy: false,
  lastActionNote: null,
  stateVersion: 1,
  mPreBySlot: { 1: 1000, 2: 1941, 3: 4100, 4: 4032, 5: 1230, 6: 1090 },

  activeTab: 'OPERACION',
  selectedSlotId: 1,
  cameraPreset: 'WORKSHOP',
  explodeFactor: 0,
  xrayMode: false,
  showBomLabels: false,
  showTofModule: false,
  handAnim: null,
  supercapFlashUntil: 0,

  experimentsData: null,
  experimentsLoading: false,

  setActiveTab: (tab) => set({ activeTab: tab }),
  setSelectedSlotId: (slotId) => set({ selectedSlotId: slotId }),
  setCameraPreset: (preset) => set({ cameraPreset: preset }),
  setExplodeFactor: (val) => set({ explodeFactor: Math.max(0, Math.min(1, val)) }),
  setXrayMode: (enabled) => set({ xrayMode: enabled }),
  setShowBomLabels: (enabled) => set({ showBomLabels: enabled }),
  setShowTofModule: (enabled) => set({ showTofModule: enabled }),

  fetchInitialState: async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: SmartShelfState = await res.json();
      set((prev) => ({
        shelf: data,
        backendConnected: true,
        stateVersion: prev.stateVersion + 1,
        mPreBySlot: computeUpdatedMPre(prev.shelf.slots, data.slots, prev.mPreBySlot),
      }));
    } catch {
      set({ backendConnected: false });
    }
  },

  connectWebSocket: () => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/live`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (!disposed) set({ wsConnected: true, backendConnected: true });
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg && Array.isArray(msg.slots) && msg.hub) {
            const nextState = msg as SmartShelfState;
            const isTelemetryOnly = msg.type === 'TELEMETRY_TICK';
            set((prev) => ({
              shelf: nextState,
              backendConnected: true,
              stateVersion: isTelemetryOnly ? prev.stateVersion : prev.stateVersion + 1,
              mPreBySlot: computeUpdatedMPre(prev.shelf.slots, nextState.slots, prev.mPreBySlot),
            }));
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!disposed) {
          set({ wsConnected: false });
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const initTimer = window.setTimeout(connect, 25);

    return () => {
      disposed = true;
      window.clearTimeout(initTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (ws) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.close();
        } else if (ws.readyState === WebSocket.CONNECTING) {
          const pendingWs = ws;
          pendingWs.onopen = () => pendingWs.close();
        }
      }
    };
  },

  switchContext: async (ctx) => {
    set({ isBusy: true });
    try {
      const res = await fetch(`/api/context/${ctx}`, { method: 'POST' });
      if (!res.ok) throw new Error('Context switch failed');
      const data: SmartShelfState = await res.json();
      set((prev) => ({
        shelf: data,
        backendConnected: true,
        isBusy: false,
        stateVersion: prev.stateVersion + 1,
        mPreBySlot: Object.fromEntries(data.slots.map((s) => [s.slot_id, s.current_mass_g])),
        lastActionNote: `Contexto activo: ${ctx === 'CNC_MRO' ? 'Taller CNC / MRO' : 'Barra de Café Granel'}`,
      }));
    } catch {
      const prev = get().shelf;
      const fallbackSlots = ctx === 'CNC_MRO' ? FALLBACK_CNC_SLOTS : FALLBACK_COFFEE_SLOTS;
      set((st) => ({
        shelf: {
          ...prev,
          active_context: ctx,
          slots: structuredClone(fallbackSlots),
        },
        isBusy: false,
        stateVersion: st.stateVersion + 1,
        lastActionNote: `Vista local cambiada a ${ctx} (sin conexión backend)`,
      }));
    }
  },

  dispatchAction: async (payload) => {
    const slotId = payload.slot_id ?? get().selectedSlotId;
    const action = payload.action;

    const handMap: Partial<Record<ActionPayload['action'], HandActionKind>> = {
      picking: 'PICKING',
      restock: 'RESTOCK',
      lean: 'LEAN',
      return_mode: 'RETURN_MODE',
      wrong_part: 'WRONG_PART',
    };
    const handKind = handMap[action];
    if (handKind) {
      set({
        handAnim: {
          id: ++handAnimSeq,
          slotId,
          kind: handKind,
          startedAt: performance.now(),
          durationMs: handKind === 'LEAN' ? 2200 : 1750,
        },
      });
    }

    if (action === 'blackout_start') {
      set({ supercapFlashUntil: performance.now() + 4500 });
    }

    set({ isBusy: true });
    const globalHubActions = new Set<ActionPayload['action']>([
      'compressor_toggle',
      'blackout_start',
      'blackout_restore',
      'hub_crash_toggle',
      'tof_dust_level',
      'temp_c',
      'reset',
      'simulate_bc_day',
    ]);
    const requestBody = globalHubActions.has(action) && payload.slot_id === undefined
      ? payload
      : { ...payload, slot_id: slotId };

    try {
      const res = await fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || `HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data.state) {
        const nextState = data.state as SmartShelfState;
        let summaryNote = `Acción aplicada: ${action}`;
        if (data.route) {
          summaryNote = `[Slot ${slotId}] ${action.toUpperCase()} → ${data.route}`;
        } else if (data.status === 'UNMONITORED_DURING_BLACKOUT') {
          summaryNote = `[Slot ${slotId}] Extracción en apagón registrada en físico → generará OFFLINE_DELTA al restaurar luz`;
        } else if (data.status) {
          summaryNote = `[Slot ${slotId}] ${action.toUpperCase()} → ${data.status}`;
        } else if (action === 'blackout_start') {
          summaryNote = `APAGÓN CFE: Supercapacitor guardó ${data.snapshots_saved ?? 6} POWER_LOSS_SNAPSHOT en SQLite WAL`;
        } else if (action === 'blackout_restore' && Array.isArray(data.reconciled_events)) {
          const deltas = data.reconciled_events.filter((e: { route: string }) => e.route === 'OFFLINE_DELTA').length;
          summaryNote = deltas > 0
            ? `LUZ RESTAURADA (0 tare): ${deltas} OFFLINE_DELTA + ${6 - deltas} POWER_RECONCILE en SQLite`
            : `LUZ RESTAURADA (0 tare): 6/6 slots verificados con POWER_RECONCILE`;
        } else if (action === 'tof_dust_level') {
          summaryNote = `Polvo ToF ${Math.round(data.dust_pct ?? 0)}% → Transmitancia ${data.tof_transmittance_pct}%${
            (data.degraded_tof_slots?.length ?? 0) > 0 ? ' (Auto-Diagnóstico <65% ACTIVO)' : ''
          }`;
        } else if (action === 'hub_crash_toggle') {
          summaryNote = data.hub_crashed
            ? 'FALLO DE HUB (>60s): 6 slots en MANUAL_DEGRADED (contingencia sin bloqueo)'
            : 'HUB-NL-01 restaurado: 6 slots en monitoreo nominal IDLE';
        }
        set((prev) => ({
          shelf: nextState,
          backendConnected: true,
          isBusy: false,
          stateVersion: prev.stateVersion + 1,
          mPreBySlot:
            action === 'reset'
              ? Object.fromEntries(nextState.slots.map((s) => [s.slot_id, s.current_mass_g]))
              : computeUpdatedMPre(prev.shelf.slots, nextState.slots, prev.mPreBySlot),
          lastActionNote: summaryNote,
        }));
      } else {
        set({ isBusy: false });
      }
    } catch {
      // Offline preview fallback
      const cur = structuredClone(get().shelf);
      const prevSlots = structuredClone(cur.slots);
      const target = cur.slots.find((s) => s.slot_id === slotId);

      if (action === 'compressor_toggle') {
        cur.hub.compressor_on = !cur.hub.compressor_on;
        cur.hub.vibration_rms_g = cur.hub.compressor_on ? 0.142 : 0.012;
        cur.hub.vibration_frozen = cur.hub.compressor_on;
      } else if (action === 'hub_crash_toggle') {
        cur.hub.hub_crashed = !cur.hub.hub_crashed;
        cur.hub.online = !cur.hub.hub_crashed && cur.hub.power_mains_ok;
        cur.slots.forEach((s) => {
          s.state = cur.hub.hub_crashed ? 'MANUAL_DEGRADED' : 'IDLE';
          s.led_color = cur.hub.hub_crashed ? 'AMBER' : 'GREEN';
        });
      } else if (action === 'blackout_start') {
        cur.hub.power_mains_ok = false;
        cur.hub.online = false;
        cur.hub.supercap_charge_pct = 24;
        cur.slots.forEach((s) => {
          s.state = 'OFFLINE';
          s.led_color = 'OFF';
        });
      } else if (action === 'blackout_restore') {
        cur.hub.power_mains_ok = true;
        cur.hub.online = !cur.hub.hub_crashed;
        cur.hub.supercap_charge_pct = 100;
        cur.slots.forEach((s) => {
          s.state = 'IDLE';
          s.led_color = 'GREEN';
        });
      } else if (action === 'remove_bin' && target) {
        target.state = 'BIN_REMOVED';
        target.led_color = payload.accelerate_timeout ? 'RED' : 'BLUE';
        target.current_mass_g = 0;
        target.net_mass_g = 0;
      } else if (action === 'return_bin' && target) {
        target.state = 'IDLE';
        target.led_color = 'GREEN';
        target.stock_qty = Math.max(0, target.stock_qty - (payload.qty ?? 2));
        target.stock_grams =
          target.mode === 'BULK' ? Math.max(0, target.stock_grams - 60) : target.stock_qty * target.unit_mass_g;
        target.net_mass_g = target.stock_grams;
        target.current_mass_g = target.tare_g + target.stock_grams;
      } else if (action === 'picking' && target) {
        const q = payload.qty ?? 2;
        if (target.mode === 'BULK') {
          const g = payload.grams ?? q * target.unit_mass_g;
          target.stock_grams = Math.max(0, target.stock_grams - g);
          target.stock_qty = Math.round(target.stock_grams / target.unit_mass_g);
        } else {
          target.stock_qty = Math.max(0, target.stock_qty - q);
          target.stock_grams = target.stock_qty * target.unit_mass_g;
        }
        target.net_mass_g = target.stock_grams;
        target.current_mass_g = target.tare_g + target.stock_grams;
      } else if (action === 'restock' && target) {
        if (target.mode === 'BULK') {
          target.stock_grams += payload.grams ?? 1000;
          target.stock_qty = Math.round(target.stock_grams / target.unit_mass_g);
        } else {
          target.stock_qty += payload.qty ?? 15;
          target.stock_grams = target.stock_qty * target.unit_mass_g;
        }
        target.net_mass_g = target.stock_grams;
        target.current_mass_g = target.tare_g + target.stock_grams;
        target.led_color = 'GREEN';
      } else if (action === 'temp_c') {
        cur.hub.temp_c = payload.temp_c ?? payload.value ?? 25;
      } else if (action === 'tof_dust_level') {
        const dust = payload.dust_pct ?? payload.value ?? 50;
        cur.hub.tof_dust_pct = dust;
        const trans = Math.max(8, Math.round((100 - 0.88 * dust) * 10) / 10);
        cur.slots.forEach((s) => {
          s.tof_transmittance_pct = trans;
        });
      } else if (action === 'reset') {
        cur.slots = structuredClone(
          cur.active_context === 'CNC_MRO' ? FALLBACK_CNC_SLOTS : FALLBACK_COFFEE_SLOTS
        );
        cur.hub.power_mains_ok = true;
        cur.hub.hub_crashed = false;
        cur.hub.online = true;
        cur.hub.compressor_on = false;
        cur.hub.vibration_rms_g = 0.012;
        cur.hub.vibration_frozen = false;
      }

      set((prev) => ({
        shelf: cur,
        isBusy: false,
        stateVersion: prev.stateVersion + 1,
        mPreBySlot: computeUpdatedMPre(prevSlots, cur.slots, prev.mPreBySlot),
        lastActionNote: `Simulación autónoma: ${action}`,
      }));
    }
  },

  resolveEvent: async (eventUid, confirmedQty, notes) => {
    set({ isBusy: true });
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(eventUid)}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed_qty: confirmedQty, approve: true, notes }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.state) {
          set((prev) => ({
            shelf: data.state as SmartShelfState,
            stateVersion: prev.stateVersion + 1,
            lastActionNote: `Evento ${eventUid} resuelto`,
          }));
        }
      }
    } finally {
      set({ isBusy: false });
    }
  },

  runSqlQuery: async (query, limit = 200) => {
    const res = await fetch('/api/sql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, limit }),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.detail || `Error HTTP ${res.status}`);
    }
    return body as SqlQueryResult;
  },

  runExperiments: async () => {
    set({ experimentsLoading: true });
    try {
      const res = await fetch('/api/experiments/run', { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: ExperimentsResponse = await res.json();
      set({
        experimentsData: data,
        experimentsLoading: false,
        backendConnected: true,
        lastActionNote: 'Suite de 4 Experimentos MIT/Q1 completada (seed=42)',
      });
      return data;
    } catch {
      set({ experimentsLoading: false });
      return null;
    }
  },
}));
