import {
  ActionPayload,
  ExperimentsResponse,
  ShelfContext,
  ShelfEvent,
  SkuItem,
  SlotState,
  SmartShelfState,
  SqlQueryResult,
} from '../types/smartshelf';

// Deterministic PRNG (Mulberry32, seed=42) for reproducible standalone simulation
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nowIso(): string {
  return new Date().toISOString().slice(0, 19) + '+00:00';
}

export function buildAllStandaloneSkus(context: ShelfContext, slots: SlotState[]): SkuItem[] {
  const classA: SkuItem[] = slots.map((s) => ({
    id: s.sku_id,
    code: s.sku_code,
    name: s.sku_name,
    context: s.context,
    abc_class: 'A',
    mode: s.mode,
    unit_mass_g: s.unit_mass_g,
    cv_m: s.cv_m,
    unit_cost_mxn: s.unit_cost_mxn,
    stock_qty: s.stock_qty,
    stock_grams: s.stock_grams,
    min_threshold: s.min_threshold,
    daily_usage_rate: s.daily_usage_rate,
    supplier_name: s.supplier_name,
    downtime_cost_hr_mxn: s.downtime_cost_hr_mxn,
  }));

  const bcCnc: SkuItem[] = [
    { id: 7, code: 'CNC-B01', name: 'Machuelo HSS M8x1.25', context: 'CNC_MRO', abc_class: 'B', mode: 'DISCRETE', unit_mass_g: 28, cv_m: 0.02, unit_cost_mxn: 95, stock_qty: 14, stock_grams: 392, min_threshold: 6, daily_usage_rate: 1.5, supplier_name: 'Herramientas Regiomontanas Apodaca', downtime_cost_hr_mxn: 1200 },
    { id: 8, code: 'CNC-B02', name: 'Conector Rápido Neumático 6mm', context: 'CNC_MRO', abc_class: 'B', mode: 'DISCRETE', unit_mass_g: 16, cv_m: 0.025, unit_cost_mxn: 34, stock_qty: 28, stock_grams: 448, min_threshold: 10, daily_usage_rate: 2.4, supplier_name: 'Neumática Industrial San Nicolás', downtime_cost_hr_mxn: 900 },
    { id: 9, code: 'CNC-B03', name: 'Fusible Industrial Clase CC 10A', context: 'CNC_MRO', abc_class: 'B', mode: 'DISCRETE', unit_mass_g: 19, cv_m: 0.018, unit_cost_mxn: 42, stock_qty: 20, stock_grams: 380, min_threshold: 8, daily_usage_rate: 1.1, supplier_name: 'Eléctrica Industrial Santa Catarina', downtime_cost_hr_mxn: 1800 },
    { id: 10, code: 'CNC-B04', name: 'Disco de Corte Inox 4.5"', context: 'CNC_MRO', abc_class: 'B', mode: 'DISCRETE', unit_mass_g: 38, cv_m: 0.03, unit_cost_mxn: 26, stock_qty: 45, stock_grams: 1710, min_threshold: 15, daily_usage_rate: 5.5, supplier_name: 'Abrasivos del Norte Monterrey', downtime_cost_hr_mxn: 600 },
    { id: 11, code: 'CNC-B05', name: 'Tapón Bronce NPT 1/8"', context: 'CNC_MRO', abc_class: 'B', mode: 'DISCRETE', unit_mass_g: 22, cv_m: 0.022, unit_cost_mxn: 28, stock_qty: 30, stock_grams: 660, min_threshold: 10, daily_usage_rate: 2.0, supplier_name: 'Conexiones Hidráulicas Escobedo', downtime_cost_hr_mxn: 800 },
    { id: 12, code: 'CNC-B06', name: 'Grasa Litio Complejo EP2 Cartucho', context: 'CNC_MRO', abc_class: 'B', mode: 'DISCRETE', unit_mass_g: 410, cv_m: 0.015, unit_cost_mxn: 88, stock_qty: 9, stock_grams: 3690, min_threshold: 4, daily_usage_rate: 0.8, supplier_name: 'Lubricantes Regios Monterrey', downtime_cost_hr_mxn: 1100 },
    { id: 13, code: 'CNC-C01', name: 'Tornillo Allen M4x16 Pavonado', context: 'CNC_MRO', abc_class: 'C', mode: 'DISCRETE', unit_mass_g: 2.1, cv_m: 0.035, unit_cost_mxn: 0.6, stock_qty: 320, stock_grams: 672, min_threshold: 100, daily_usage_rate: 28, supplier_name: 'Tornillos y Tuercas Colón MTY', downtime_cost_hr_mxn: 250 },
    { id: 14, code: 'CNC-C02', name: 'Tornillo Hexagonal M6x25 Grado 8.8', context: 'CNC_MRO', abc_class: 'C', mode: 'DISCRETE', unit_mass_g: 7.4, cv_m: 0.03, unit_cost_mxn: 0.85, stock_qty: 240, stock_grams: 1776, min_threshold: 80, daily_usage_rate: 22, supplier_name: 'Tornillos y Tuercas Colón MTY', downtime_cost_hr_mxn: 250 },
    { id: 15, code: 'CNC-C03', name: 'Cinta Teflón Industrial 1/2"', context: 'CNC_MRO', abc_class: 'C', mode: 'DISCRETE', unit_mass_g: 11, cv_m: 0.04, unit_cost_mxn: 12.5, stock_qty: 18, stock_grams: 198, min_threshold: 8, daily_usage_rate: 2.5, supplier_name: 'Ferretería Industrial Churubusco', downtime_cost_hr_mxn: 200 },
    { id: 16, code: 'CNC-C04', name: 'Trapo Industrial Algodón (Atado 100g)', context: 'CNC_MRO', abc_class: 'C', mode: 'DISCRETE', unit_mass_g: 100, cv_m: 0.06, unit_cost_mxn: 8.0, stock_qty: 26, stock_grams: 2600, min_threshold: 12, daily_usage_rate: 4.5, supplier_name: 'Insumos Textiles Guadalupe', downtime_cost_hr_mxn: 0 },
    { id: 17, code: 'CNC-C05', name: 'Hoja Lija Esmeril Grano 220', context: 'CNC_MRO', abc_class: 'C', mode: 'DISCRETE', unit_mass_g: 14, cv_m: 0.045, unit_cost_mxn: 9.5, stock_qty: 34, stock_grams: 476, min_threshold: 15, daily_usage_rate: 3.8, supplier_name: 'Abrasivos del Norte Monterrey', downtime_cost_hr_mxn: 150 },
    { id: 18, code: 'CNC-C06', name: 'Cincho Plástico Nylon 20cm', context: 'CNC_MRO', abc_class: 'C', mode: 'DISCRETE', unit_mass_g: 1.2, cv_m: 0.05, unit_cost_mxn: 0.45, stock_qty: 410, stock_grams: 492, min_threshold: 120, daily_usage_rate: 35, supplier_name: 'Eléctrica Industrial Santa Catarina', downtime_cost_hr_mxn: 100 },
  ];

  const bcCoffee: SkuItem[] = [
    { id: 25, code: 'COF-B01', name: 'Filtro Papel V60 #02 (Paq 100)', context: 'COFFEE_BULK', abc_class: 'B', mode: 'DISCRETE', unit_mass_g: 115, cv_m: 0.015, unit_cost_mxn: 145, stock_qty: 6, stock_grams: 690, min_threshold: 2, daily_usage_rate: 0.4, supplier_name: 'Tostadores Especialidad San Pedro', downtime_cost_hr_mxn: 800 },
    { id: 26, code: 'COF-B02', name: 'Jarabe Vainilla Artesanal 750ml', context: 'COFFEE_BULK', abc_class: 'B', mode: 'DISCRETE', unit_mass_g: 1180, cv_m: 0.018, unit_cost_mxn: 210, stock_qty: 8, stock_grams: 9440, min_threshold: 3, daily_usage_rate: 0.9, supplier_name: 'Insumos Barista Barrio Antiguo', downtime_cost_hr_mxn: 600 },
    { id: 27, code: 'COF-B03', name: 'Leche Avena Barista 1L', context: 'COFFEE_BULK', abc_class: 'B', mode: 'DISCRETE', unit_mass_g: 1045, cv_m: 0.012, unit_cost_mxn: 68, stock_qty: 24, stock_grams: 25080, min_threshold: 10, daily_usage_rate: 6.5, supplier_name: 'Distribuidora Gourmet Centrito', downtime_cost_hr_mxn: 1200 },
    { id: 28, code: 'COF-C01', name: 'Servilletas Kraft Recicladas (Paq 100)', context: 'COFFEE_BULK', abc_class: 'C', mode: 'DISCRETE', unit_mass_g: 180, cv_m: 0.04, unit_cost_mxn: 22, stock_qty: 16, stock_grams: 2880, min_threshold: 5, daily_usage_rate: 2.1, supplier_name: 'EcoEmpaques Regiomontanos', downtime_cost_hr_mxn: 150 },
    { id: 29, code: 'COF-C02', name: 'Agitadores Madera Birch 14cm', context: 'COFFEE_BULK', abc_class: 'C', mode: 'DISCRETE', unit_mass_g: 1.1, cv_m: 0.05, unit_cost_mxn: 0.18, stock_qty: 480, stock_grams: 528, min_threshold: 150, daily_usage_rate: 60, supplier_name: 'EcoEmpaques Regiomontanos', downtime_cost_hr_mxn: 100 },
    { id: 30, code: 'COF-C03', name: 'Popotes Biodegradables Fécula', context: 'COFFEE_BULK', abc_class: 'C', mode: 'DISCRETE', unit_mass_g: 1.6, cv_m: 0.045, unit_cost_mxn: 0.45, stock_qty: 340, stock_grams: 544, min_threshold: 100, daily_usage_rate: 42, supplier_name: 'EcoEmpaques Regiomontanos', downtime_cost_hr_mxn: 100 },
    { id: 31, code: 'COF-C04', name: 'Azúcar Estándar Mascabado (Sobre 5g)', context: 'COFFEE_BULK', abc_class: 'C', mode: 'DISCRETE', unit_mass_g: 5.2, cv_m: 0.035, unit_cost_mxn: 0.25, stock_qty: 550, stock_grams: 2860, min_threshold: 180, daily_usage_rate: 65, supplier_name: 'Selectos Central de Abastos Guadalupe', downtime_cost_hr_mxn: 100 },
    { id: 32, code: 'COF-C05', name: 'Fajilla Térmica Cartón 12oz', context: 'COFFEE_BULK', abc_class: 'C', mode: 'DISCRETE', unit_mass_g: 4.8, cv_m: 0.03, unit_cost_mxn: 0.65, stock_qty: 290, stock_grams: 1392, min_threshold: 90, daily_usage_rate: 58, supplier_name: 'EcoEmpaques Regiomontanos', downtime_cost_hr_mxn: 150 },
  ];

  return [...classA, ...(context === 'CNC_MRO' ? bcCnc : bcCoffee)];
}

export function applyStandaloneAction(
  prevState: SmartShelfState,
  payload: ActionPayload,
  slotId: number,
  resetSlotsFn: (ctx: ShelfContext) => SlotState[]
): { state: SmartShelfState; note: string } {
  const cur = structuredClone(prevState);
  const ts = nowIso();
  const target = cur.slots.find((s) => s.slot_id === slotId) ?? cur.slots[0];
  const action = payload.action;

  const pushEvent = (ev: Omit<ShelfEvent, 'event_uid' | 'hub_id' | 'timestamp'>) => {
    cur.hub.seq_counter += 1;
    const uid = `HUB-NL-01:${ev.slot_id}:${String(cur.hub.seq_counter).padStart(6, '0')}`;
    const full: ShelfEvent = { ...ev, event_uid: uid, hub_id: 'HUB-NL-01', timestamp: ts };
    cur.recent_events = [full, ...cur.recent_events].slice(0, 60);
    cur.unresolved_events = cur.recent_events.filter((e) => !e.resolved);
    cur.kpis.total_events += 1;
    cur.kpis.unresolved_events = cur.unresolved_events.length;
    return full;
  };

  const pushAlert = (
    skuId: number,
    skuCode: string,
    skuName: string,
    abcClass: 'A' | 'B' | 'C',
    message: string,
    severity: 'INFO' | 'REORDER' | 'CRITICAL'
  ) => {
    const nextId = (cur.whatsapp_alerts[0]?.id ?? 0) + 1;
    cur.whatsapp_alerts = [
      { id: nextId, timestamp: ts, sku_id: skuId, sku_code: skuCode, sku_name: skuName, abc_class: abcClass, message, severity },
      ...cur.whatsapp_alerts,
    ].slice(0, 35);
  };

  const syncClassASkuAndKpis = () => {
    for (const sl of cur.slots) {
      const sku = cur.skus.find((k) => k.id === sl.sku_id);
      if (sku) {
        sku.stock_qty = sl.stock_qty;
        sku.stock_grams = sl.stock_grams;
        sku.unit_mass_g = sl.unit_mass_g;
      }
      sl.last_updated = ts;
      const metric = sl.mode === 'BULK' ? sl.stock_grams : sl.stock_qty;
      sl.tte_hours = Math.round((24 * (metric / Math.max(0.1, sl.daily_usage_rate))) * 10) / 10;
    }
    let val = 0;
    for (const k of cur.skus) {
      val += k.mode === 'BULK' ? (k.stock_grams / 1000) * k.unit_cost_mxn : k.stock_qty * k.unit_cost_mxn;
    }
    cur.kpis.inventory_value_mxn = Math.round(val * 100) / 100;
    cur.hub.timestamp = ts;
  };

  let note = `Acción aplicada: ${action}`;

  if (action === 'reset') {
    const freshSlots = resetSlotsFn('CNC_MRO');
    cur.active_context = 'CNC_MRO';
    cur.slots = freshSlots;
    cur.skus = buildAllStandaloneSkus('CNC_MRO', freshSlots);
    cur.recent_events = [];
    cur.unresolved_events = [];
    cur.power_snapshots = [];
    cur.hub = {
      ...cur.hub,
      online: true,
      power_mains_ok: true,
      supercap_charge_pct: 100,
      hub_crashed: false,
      hub_crash_elapsed_s: 0,
      temp_c: 25,
      compressor_on: false,
      vibration_rms_g: 0.012,
      vibration_frozen: false,
      tof_dust_pct: 1.5,
      seq_counter: 0,
      timestamp: ts,
    };
    cur.whatsapp_alerts = [
      {
        id: 1,
        timestamp: ts,
        sku_id: 1,
        sku_code: 'CNC-A01',
        sku_name: 'Inserto Carburo CNMG1204',
        abc_class: 'A',
        message: '[MechaNova HUB-NL-01] Sistema reiniciado en estado limpio (seed=42). 6 celdas NAU7802 24-bit en línea.',
        severity: 'INFO',
      },
    ];
    cur.kpis.total_events = 0;
    cur.kpis.unresolved_events = 0;
    syncClassASkuAndKpis();
    return { state: cur, note: 'Simulación y BD reiniciadas (seed=42)' };
  }

  if (action === 'picking' && target) {
    if (!cur.hub.power_mains_ok) {
      const dm =
        target.mode === 'BULK'
          ? payload.grams ?? 35
          : (payload.qty ?? 2) * target.unit_mass_g;
      target.current_mass_g = Math.max(target.tare_g, Math.round((target.current_mass_g - dm) * 100) / 100);
      target.net_mass_g = Math.max(0, Math.round((target.current_mass_g - target.tare_g) * 100) / 100);
      note = `[Slot ${slotId}] Extracción en apagón registrada en físico → generará OFFLINE_DELTA al restaurar luz`;
    } else if (cur.hub.vibration_frozen) {
      target.state = 'SETTLING';
      target.led_color = 'AMBER';
      note = `[Slot ${slotId}] PICKING → FROZEN_BY_VIBRATION (LIS3DH > 0.08g RMS)`;
    } else if (payload.ambiguous_demo) {
      const k = 11;
      const dm = -Math.round((k + 0.48) * target.unit_mass_g * 10) / 10;
      target.state = 'ACTIVE';
      target.led_color = 'AMBER';
      pushEvent({
        slot_id: slotId,
        sku_id: target.sku_id,
        sku_code: target.sku_code,
        sku_name: target.sku_name,
        route: 'NEEDS_CONFIRM',
        delta_m_g: dm,
        delta_qty: 0,
        k_hat: k,
        k_real: k,
        confidence: 0.612,
        chi2: 4.82,
        resolved: false,
        notes: `Abstención Bayesiana: P(k=${k}|Δm)=0.612 < τ=0.95 por solapamiento √k·CV. Requiere confirmación.`,
      });
      note = `[Slot ${slotId}] PICKING → NEEDS_CONFIRM (P=61.2% < 95%)`;
    } else if (target.mode === 'BULK') {
      const g = Math.min(target.stock_grams, payload.grams ?? 35);
      const doses = Math.max(1, Math.round(g / Math.max(1, target.unit_mass_g)));
      target.stock_grams = Math.max(0, Math.round((target.stock_grams - g) * 100) / 100);
      target.stock_qty = Math.round(target.stock_grams / Math.max(1, target.unit_mass_g));
      target.net_mass_g = target.stock_grams;
      target.current_mass_g = Math.round((target.tare_g + target.stock_grams) * 100) / 100;
      target.led_color = target.stock_grams <= target.min_threshold ? 'AMBER' : 'GREEN';
      pushEvent({
        slot_id: slotId,
        sku_id: target.sku_id,
        sku_code: target.sku_code,
        sku_name: target.sku_name,
        route: 'COMMITTED',
        delta_m_g: -g,
        delta_qty: -doses,
        k_hat: doses,
        k_real: doses,
        confidence: 0.992,
        chi2: 0.12,
        resolved: true,
        notes: `Extracción granel: -${g.toFixed(1)}g (~${doses} dosis).`,
      });
      note = `[Slot ${slotId}] PICKING → COMMITTED (-${g.toFixed(0)}g)`;
    } else {
      const q = Math.max(1, Math.min(target.stock_qty, payload.qty ?? 2));
      const dm = -Math.round(q * target.unit_mass_g * 100) / 100;
      target.stock_qty = Math.max(0, target.stock_qty - q);
      target.stock_grams = Math.round(target.stock_qty * target.unit_mass_g * 100) / 100;
      target.net_mass_g = target.stock_grams;
      target.current_mass_g = Math.round((target.tare_g + target.stock_grams) * 100) / 100;
      target.state = 'IDLE';
      target.led_color = target.stock_qty <= 0 ? 'RED' : target.stock_qty <= target.min_threshold ? 'AMBER' : 'GREEN';
      pushEvent({
        slot_id: slotId,
        sku_id: target.sku_id,
        sku_code: target.sku_code,
        sku_name: target.sku_name,
        route: 'COMMITTED',
        delta_m_g: dm,
        delta_qty: -q,
        k_hat: q,
        k_real: q,
        confidence: 0.9998,
        chi2: 0.04,
        resolved: true,
        notes: `Picking discreto confirmado: -${q} pzas (P=0.9998, χ²=0.04).`,
      });
      if (target.stock_qty <= target.min_threshold) {
        pushAlert(
          target.sku_id,
          target.sku_code,
          target.sku_name,
          'A',
          `[REORDEN - Slot ${slotId}] ${target.sku_code} (${target.sku_name}): ${target.stock_qty} pzas <= mín ${target.min_threshold}. Contactar a ${target.supplier_name}.`,
          'REORDER'
        );
      }
      note = `[Slot ${slotId}] PICKING → COMMITTED (-${q} pzas)`;
    }
  } else if (action === 'restock' && target) {
    if (payload.box_code && payload.box_code !== target.sku_code) {
      target.state = 'ACTIVE';
      target.led_color = 'RED';
      pushEvent({
        slot_id: slotId,
        sku_id: target.sku_id,
        sku_code: target.sku_code,
        sku_name: target.sku_name,
        route: 'EXCEPTION',
        delta_m_g: 0,
        delta_qty: 0,
        k_hat: 0,
        k_real: 0,
        confidence: 0,
        chi2: 99.9,
        resolved: false,
        notes: `Poka-Yoke Asimétrico RECHAZÓ caja maestra '${payload.box_code}' en Slot ${slotId} (esperado '${target.sku_code}').`,
      });
      pushAlert(
        target.sku_id,
        target.sku_code,
        target.sku_name,
        'A',
        `[POKA-YOKE ALERTA - Slot ${slotId}] Código '${payload.box_code}' no coincide con ${target.sku_code}. Reabastecimiento bloqueado.`,
        'CRITICAL'
      );
      note = `[Slot ${slotId}] RESTOCK → EXCEPTION (Poka-Yoke bloqueado)`;
    } else {
      const drift = payload.supplier_drift_pct ?? 0.06;
      const oldMu = target.unit_mass_g;
      const lotMu = oldMu * (1 + drift);
      const newMu = Math.round(((6 * oldMu + 15 * lotMu) / 21) * 100) / 100;
      target.unit_mass_g = newMu;
      target.welford_mean_g = newMu;
      target.welford_n = 21;
      const qtyAdd = target.mode === 'BULK' ? Math.round((payload.grams ?? 1200) / newMu) : (payload.qty ?? 15);
      const dm = target.mode === 'BULK' ? (payload.grams ?? 1200) : Math.round(qtyAdd * lotMu * 100) / 100;
      if (target.mode === 'BULK') {
        target.stock_grams = Math.round((target.stock_grams + dm) * 100) / 100;
        target.stock_qty = Math.round(target.stock_grams / newMu);
      } else {
        target.stock_qty += qtyAdd;
        target.stock_grams = Math.round(target.stock_qty * newMu * 100) / 100;
      }
      target.net_mass_g = target.stock_grams;
      target.current_mass_g = Math.round((target.tare_g + target.stock_grams) * 100) / 100;
      target.state = 'IDLE';
      target.led_color = 'GREEN';
      pushEvent({
        slot_id: slotId,
        sku_id: target.sku_id,
        sku_code: target.sku_code,
        sku_name: target.sku_name,
        route: 'RESTOCK_DETECTED',
        delta_m_g: dm,
        delta_qty: qtyAdd,
        k_hat: qtyAdd,
        k_real: qtyAdd,
        confidence: 0.9985,
        chi2: 0.18,
        resolved: true,
        notes: `Poka-Yoke OK (${target.sku_code}): +${qtyAdd} u. Supplier Drift (+${(drift * 100).toFixed(1)}%) recalibró μ_m ${oldMu.toFixed(2)}g -> ${newMu.toFixed(2)}g.`,
      });
      note = `[Slot ${slotId}] RESTOCK → RESTOCK_DETECTED (μ_m ${oldMu.toFixed(2)}g → ${newMu.toFixed(2)}g)`;
    }
  } else if (action === 'lean' && target) {
    pushEvent({
      slot_id: slotId,
      sku_id: target.sku_id,
      sku_code: target.sku_code,
      sku_name: target.sku_name,
      route: 'NOOP_LEAN',
      delta_m_g: 0.04,
      delta_qty: 0,
      k_hat: 0,
      k_real: 0,
      confidence: 0.9994,
      chi2: 0.03,
      resolved: true,
      notes: 'Recargo transitorio (+840g por 2.1s) retornó a línea base. Cero zumbador y cero cambio en inventario.',
    });
    note = `[Slot ${slotId}] LEAN → NOOP_LEAN (Δinv = 0)`;
  } else if (action === 'remove_bin' && target) {
    const preGross = target.state === 'BIN_REMOVED' ? target.tare_g + target.stock_grams : target.current_mass_g;
    const accel = Boolean(payload.accelerate_timeout);
    target.state = 'BIN_REMOVED';
    target.led_color = accel ? 'RED' : 'BLUE';
    target.bin_removed_elapsed_min = accel ? 21.5 : 0.2;
    target.current_mass_g = 0.05;
    target.net_mass_g = 0;
    if (accel) {
      pushAlert(
        target.sku_id,
        target.sku_code,
        target.sku_name,
        'A',
        `[GAVETA FUERA > 20 MIN - Slot ${slotId}] ${target.sku_code} (${target.sku_name}) excedió 20 min en mesa. LED Rojo silencioso activo.`,
        'CRITICAL'
      );
    }
    pushEvent({
      slot_id: slotId,
      sku_id: target.sku_id,
      sku_code: target.sku_code,
      sku_name: target.sku_name,
      route: 'BIN_REMOVED',
      delta_m_g: -Math.round(preGross * 10) / 10,
      delta_qty: 0,
      k_hat: 0,
      k_real: 0,
      confidence: 1.0,
      chi2: 0,
      resolved: false,
      notes: accel
        ? 'ALERTA TIMEOUT > 20 MIN: Gaveta en mesa superó ventana máxima permitida (LED Rojo silencioso).'
        : 'Gaveta física retirada a mesa de trabajo (masa < 35% tara). Temporizador 20 min activo.',
    });
    note = accel ? `[Slot ${slotId}] BIN_REMOVED → TIMEOUT > 20m (LED ROJO)` : `[Slot ${slotId}] REMOVE_BIN → BIN_REMOVED`;
  } else if (action === 'return_bin' && target) {
    cur.recent_events.forEach((e) => {
      if (e.slot_id === slotId && e.route === 'BIN_REMOVED' && !e.resolved) e.resolved = true;
    });
    const consumed = Math.min(target.stock_qty, payload.qty ?? 2);
    if (target.mode === 'BULK') {
      const g = Math.min(target.stock_grams, 60);
      target.stock_grams = Math.max(0, Math.round((target.stock_grams - g) * 100) / 100);
      target.stock_qty = Math.round(target.stock_grams / Math.max(1, target.unit_mass_g));
    } else {
      target.stock_qty = Math.max(0, target.stock_qty - consumed);
      target.stock_grams = Math.round(target.stock_qty * target.unit_mass_g * 100) / 100;
    }
    target.net_mass_g = target.stock_grams;
    target.current_mass_g = Math.round((target.tare_g + target.stock_grams) * 100) / 100;
    target.state = 'IDLE';
    target.led_color = 'GREEN';
    target.bin_removed_elapsed_min = 0;
    pushEvent({
      slot_id: slotId,
      sku_id: target.sku_id,
      sku_code: target.sku_code,
      sku_name: target.sku_name,
      route: 'COMMITTED',
      delta_m_g: -Math.round(consumed * target.unit_mass_g * 10) / 10,
      delta_qty: -consumed,
      k_hat: consumed,
      k_real: consumed,
      confidence: 0.999,
      chi2: 0.08,
      resolved: true,
      notes: `[Retorno de gaveta con consumo neto] -${consumed} u confirmadas al volver al riel.`,
    });
    note = `[Slot ${slotId}] RETURN_BIN → COMMITTED (-${consumed} u)`;
  } else if (action === 'return_mode' && target) {
    const q = payload.qty ?? 1;
    const dm = Math.round(q * target.unit_mass_g * 100) / 100;
    target.stock_qty += q;
    target.stock_grams = Math.round((target.stock_grams + dm) * 100) / 100;
    target.net_mass_g = target.stock_grams;
    target.current_mass_g = Math.round((target.tare_g + target.stock_grams) * 100) / 100;
    target.state = 'IDLE';
    target.led_color = 'GREEN';
    pushEvent({
      slot_id: slotId,
      sku_id: target.sku_id,
      sku_code: target.sku_code,
      sku_name: target.sku_name,
      route: 'RETURN_MODE',
      delta_m_g: dm,
      delta_qty: q,
      k_hat: q,
      k_real: q,
      confidence: 0.996,
      chi2: 0.32,
      resolved: true,
      notes: `Botón frontal RETURN_MODE: devolución verificada de +${q} pieza abierta sin caja maestra.`,
    });
    note = `[Slot ${slotId}] RETURN_MODE → +${q} pieza abierta`;
  } else if (action === 'wrong_part' && target) {
    const foreignG = Math.round((1.48 * target.unit_mass_g + 9.2) * 100) / 100;
    target.current_mass_g = Math.round((target.current_mass_g + foreignG) * 100) / 100;
    target.state = 'ACTIVE';
    target.led_color = 'RED';
    pushEvent({
      slot_id: slotId,
      sku_id: target.sku_id,
      sku_code: target.sku_code,
      sku_name: target.sku_name,
      route: 'EXCEPTION',
      delta_m_g: foreignG,
      delta_qty: 0,
      k_hat: 2,
      k_real: 0,
      confidence: 0.51,
      chi2: 18.5,
      resolved: false,
      notes: `Objeto extraño / pieza incorrecta detectada (+${foreignG}g vs nominal ${target.unit_mass_g}g, χ²=18.50 > 10.83). Inventario protegido.`,
    });
    pushAlert(
      target.sku_id,
      target.sku_code,
      target.sku_name,
      'A',
      `[EXCEPCIÓN POKA-YOKE - Slot ${slotId}] Objeto incompatible (+${foreignG}g, χ²=18.5) en ${target.sku_code}. Retirar pieza intrusa.`,
      'CRITICAL'
    );
    note = `[Slot ${slotId}] WRONG_PART → EXCEPTION (χ²=18.5 > 10.83)`;
  } else if (action === 'compressor_toggle') {
    cur.hub.compressor_on = !cur.hub.compressor_on;
    cur.hub.vibration_rms_g = cur.hub.compressor_on ? 0.142 : 0.012;
    cur.hub.vibration_frozen = cur.hub.compressor_on;
    cur.slots.forEach((s) => {
      if (cur.hub.compressor_on && s.state === 'IDLE') {
        s.state = 'SETTLING';
        s.led_color = 'AMBER';
      } else if (!cur.hub.compressor_on && s.state === 'SETTLING') {
        s.state = 'IDLE';
        s.led_color = 'GREEN';
      }
    });
    if (cur.hub.compressor_on) {
      pushAlert(
        cur.slots[0].sku_id,
        cur.slots[0].sku_code,
        cur.slots[0].sku_name,
        'A',
        '[COMPUERTA INERCIAL LIS3DH] Compresor ~29 Hz detectado (0.142g RMS > 0.08g). Disparos congelados en Slots 1-6.',
        'INFO'
      );
    }
    note = cur.hub.compressor_on
      ? 'COMPRESOR 29 Hz ON → LIS3DH congeló disparos (0.142g > 0.08g)'
      : 'COMPRESOR OFF → Vibración nominal (0.012g RMS)';
  } else if (action === 'blackout_start') {
    cur.hub.power_mains_ok = false;
    cur.hub.online = false;
    cur.hub.supercap_charge_pct = 24;
    let nextSnapId = (cur.power_snapshots[0]?.id ?? 0) + 1;
    const newSnaps = cur.slots.map((s) => ({
      id: nextSnapId++,
      hub_id: 'HUB-NL-01',
      slot_id: s.slot_id,
      saved_mass_g: s.current_mass_g,
      saved_qty: s.stock_qty,
      snapshot_time: ts,
      reconciled: false,
    }));
    cur.power_snapshots = [...newSnaps.reverse(), ...cur.power_snapshots].slice(0, 18);
    cur.slots.forEach((s) => {
      s.state = 'OFFLINE';
      s.led_color = 'OFF';
    });
    note = 'APAGÓN CFE: Supercapacitor guardó 6 POWER_LOSS_SNAPSHOT en SQLite WAL';
  } else if (action === 'blackout_restore') {
    cur.hub.power_mains_ok = true;
    cur.hub.online = !cur.hub.hub_crashed;
    cur.hub.supercap_charge_pct = 100;
    let offlineDeltas = 0;
    for (const s of cur.slots) {
      const snap = cur.power_snapshots.find((p) => p.slot_id === s.slot_id && !p.reconciled);
      const deltaM = snap ? Math.round((s.current_mass_g - snap.saved_mass_g) * 100) / 100 : 0;
      if (snap) snap.reconciled = true;
      if (Math.abs(deltaM) < 1.2) {
        s.state = 'IDLE';
        s.led_color = 'GREEN';
        pushEvent({
          slot_id: s.slot_id,
          sku_id: s.sku_id,
          sku_code: s.sku_code,
          sku_name: s.sku_name,
          route: 'POWER_RECONCILE',
          delta_m_g: 0,
          delta_qty: 0,
          k_hat: 0,
          k_real: 0,
          confidence: 0.9999,
          chi2: 0.02,
          resolved: true,
          notes: 'Energía restaurada sin ejecutar tare(). Masa idéntica a POWER_LOSS_SNAPSHOT.',
        });
      } else {
        offlineDeltas += 1;
        const k = Math.max(1, Math.round(Math.abs(deltaM) / Math.max(1, s.unit_mass_g)));
        const dQty = deltaM < 0 ? -k : k;
        if (s.mode === 'BULK') {
          s.stock_grams = Math.max(0, Math.round((s.stock_grams + deltaM) * 100) / 100);
          s.stock_qty = Math.round(s.stock_grams / Math.max(1, s.unit_mass_g));
        } else {
          s.stock_qty = Math.max(0, s.stock_qty + dQty);
          s.stock_grams = Math.round(s.stock_qty * s.unit_mass_g * 100) / 100;
        }
        s.net_mass_g = s.stock_grams;
        s.state = 'IDLE';
        s.led_color = 'AMBER';
        pushEvent({
          slot_id: s.slot_id,
          sku_id: s.sku_id,
          sku_code: s.sku_code,
          sku_name: s.sku_name,
          route: 'OFFLINE_DELTA',
          delta_m_g: deltaM,
          delta_qty: dQty,
          k_hat: k,
          k_real: k,
          confidence: 0.995,
          chi2: 0.05,
          resolved: false,
          notes: `Movimiento detectado durante apagón CFE (Δm=${deltaM.toFixed(1)}g, Δqty=${dQty}). Sin re-tara.`,
        });
        pushAlert(
          s.sku_id,
          s.sku_code,
          s.sku_name,
          'A',
          `[APAGÓN RECONCILIADO - Slot ${s.slot_id}] ${s.sku_code}: Δm=${deltaM.toFixed(1)}g (${dQty} u) detectado al volver luz.`,
          'CRITICAL'
        );
      }
    }
    note =
      offlineDeltas > 0
        ? `LUZ RESTAURADA (0 tare): ${offlineDeltas} OFFLINE_DELTA + ${6 - offlineDeltas} POWER_RECONCILE`
        : 'LUZ RESTAURADA (0 tare): 6/6 slots verificados con POWER_RECONCILE';
  } else if (action === 'hub_crash_toggle') {
    cur.hub.hub_crashed = !cur.hub.hub_crashed;
    cur.hub.online = !cur.hub.hub_crashed && cur.hub.power_mains_ok;
    cur.hub.hub_crash_elapsed_s = cur.hub.hub_crashed ? 65 : 0;
    cur.slots.forEach((s) => {
      s.state = cur.hub.hub_crashed ? 'MANUAL_DEGRADED' : 'IDLE';
      s.led_color = cur.hub.hub_crashed ? 'AMBER' : 'GREEN';
    });
    if (cur.hub.hub_crashed) {
      pushAlert(
        cur.slots[0].sku_id,
        cur.slots[0].sku_code,
        cur.slots[0].sku_name,
        'A',
        '[DEGRADACIÓN GRACIOSA] HUB-NL-01 sin comunicación > 60s. Slots 1-6 en MANUAL_DEGRADED (acceso libre).',
        'CRITICAL'
      );
    }
    note = cur.hub.hub_crashed
      ? 'FALLO DE HUB (>60s): 6 slots en MANUAL_DEGRADED'
      : 'HUB-NL-01 restaurado: 6 slots en IDLE';
  } else if (action === 'tof_dust_level') {
    const dust = Math.max(0, Math.min(100, payload.dust_pct ?? payload.value ?? 50));
    cur.hub.tof_dust_pct = dust;
    const trans = Math.max(8, Math.round((100 - 0.88 * dust) * 10) / 10);
    cur.slots.forEach((s) => {
      if (payload.tof_enabled !== undefined) s.tof_enabled = payload.tof_enabled;
      s.tof_transmittance_pct = trans;
      if (s.tof_enabled && trans < 65 && s.state === 'IDLE') s.led_color = 'AMBER';
      else if (trans >= 65 && s.state === 'IDLE') s.led_color = 'GREEN';
    });
    note = `Polvo ToF ${Math.round(dust)}% → Transmitancia ${trans}%${trans < 65 ? ' (Auto-Diagnóstico <65% ACTIVO)' : ''}`;
  } else if (action === 'temp_c') {
    cur.hub.temp_c = Math.max(12, Math.min(42, payload.temp_c ?? payload.value ?? 25));
    note = `Bodega Monterrey: ${cur.hub.temp_c.toFixed(0)} °C (Auto-Zero 1 punto activo)`;
  } else if (action === 'simulate_bc_day') {
    let alerts = 0;
    cur.skus.forEach((k) => {
      if (k.abc_class === 'B' || k.abc_class === 'C') {
        const drop = Math.max(1, Math.round(k.daily_usage_rate));
        k.stock_qty = Math.max(0, k.stock_qty - drop);
        k.stock_grams = Math.round(k.stock_qty * k.unit_mass_g * 100) / 100;
        if (k.stock_qty <= k.min_threshold) {
          alerts += 1;
          pushAlert(
            k.id,
            k.code,
            k.name,
            k.abc_class,
            `[REORDEN Software B/C] ${k.code} (${k.name}): ${k.stock_qty} pzas <= mín ${k.min_threshold}.`,
            'REORDER'
          );
        }
      }
    });
    note = `+1 Día Consumo B/C simulado (${alerts} alertas WhatsApp)`;
  }

  syncClassASkuAndKpis();
  return { state: cur, note };
}

export function runStandaloneSql(state: SmartShelfState, query: string, limit = 200): SqlQueryResult {
  const t0 = performance.now();
  const trimmed = query.trim().replace(/;+\s*$/, '');
  const upper = trimmed.toUpperCase();
  if (!/^(SELECT|WITH|EXPLAIN)\b/.test(upper)) {
    throw new Error('Only read-only SELECT queries are permitted.');
  }
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|VACUUM|PRAGMA)\b/i.test(trimmed)) {
    throw new Error('Mutating or administrative SQL keywords are strictly forbidden.');
  }

  let rows: Record<string, unknown>[] = [];
  if (/\bFROM\s+slots\b/i.test(trimmed) && /\bJOIN\s+skus\b/i.test(trimmed)) {
    rows = state.slots.map((s) => ({
      slot_id: s.slot_id,
      code: s.sku_code,
      name: s.sku_name,
      cap_kg: s.cell_capacity_kg,
      tare_g: s.tare_g,
      current_mass_g: s.current_mass_g,
      state: s.state,
      led_color: s.led_color,
    }));
  } else if (/\bFROM\s+slots\b/i.test(trimmed)) {
    rows = state.slots.map((s) => ({
      slot_id: s.slot_id,
      hub_id: s.hub_id,
      sku_id: s.sku_id,
      cell_capacity_kg: s.cell_capacity_kg,
      tare_g: s.tare_g,
      current_mass_g: s.current_mass_g,
      state: s.state,
      led_color: s.led_color,
      tof_enabled: s.tof_enabled ? 1 : 0,
      tof_transmittance_pct: s.tof_transmittance_pct,
      last_updated: s.last_updated,
    }));
  } else if (/\bFROM\s+skus\b/i.test(trimmed)) {
    let list = [...state.skus];
    if (/stock_qty\s*<=\s*min_threshold/i.test(trimmed)) {
      list = list.filter((k) => (k.mode === 'BULK' ? k.stock_grams : k.stock_qty) <= k.min_threshold);
    }
    rows = list.map((k) => ({ ...k }));
  } else if (/\bFROM\s+power_snapshots\b/i.test(trimmed)) {
    rows = state.power_snapshots.map((p) => ({ ...p, reconciled: p.reconciled ? 1 : 0 }));
  } else if (/\bFROM\s+whatsapp_alerts\b/i.test(trimmed)) {
    rows = state.whatsapp_alerts.map((w) => ({
      id: w.id,
      timestamp: w.timestamp,
      sku_id: w.sku_id,
      abc_class: w.abc_class,
      message: w.message,
      severity: w.severity,
    }));
  } else {
    rows = state.recent_events.map((e) => ({
      event_uid: e.event_uid,
      slot_id: e.slot_id,
      route: e.route,
      delta_m_g: e.delta_m_g,
      delta_qty: e.delta_qty,
      k_hat: e.k_hat,
      conf: Number(e.confidence.toFixed(4)),
      chi2: Number(e.chi2.toFixed(3)),
      resolved: e.resolved ? 1 : 0,
      timestamp: e.timestamp,
      notes: e.notes,
    }));
  }

  const sliced = rows.slice(0, limit);
  const columns = sliced.length > 0 ? Object.keys(sliced[0]) : [];
  return {
    query: trimmed,
    columns,
    rows: sliced,
    row_count: sliced.length,
    elapsed_ms: Math.max(0.2, Math.round((performance.now() - t0) * 1000) / 1000),
    readonly_enforced: true,
  };
}

export function buildStandaloneExperiments(): ExperimentsResponse {
  const rng = createRng(42);
  const exp2Timeline = Array.from({ length: 25 }, (_, hour) => {
    const phase = ((hour - 6) / 24) * 2 * Math.PI;
    const temp_c = Math.max(12, Math.min(42, Math.round((27 + 15 * Math.sin(phase)) * 100) / 100));
    const burst = [8, 9, 11, 14, 15, 16, 19].includes(hour);
    const vib = burst ? 0.145 : 0.011;
    const rawDrift = 0.202 * (temp_c - 25) + (burst ? (rng() - 0.5) * 6.4 : (rng() - 0.5) * 0.4);
    const res = burst ? 0 : (rng() - 0.5) * 0.35;
    return {
      hour,
      temp_c,
      vibration_rms_g: vib,
      lis3dh_frozen: burst,
      raw_uncompensated_drift_g: Math.round(rawDrift * 1000) / 1000,
      smartshelf_residual_g: Math.round(res * 1000) / 1000,
    };
  });

  const exp3Days = Array.from({ length: 30 }, (_, i) => {
    const day = i + 1;
    const trans = Math.max(16, Math.round((99 - 2.75 * (day - 1)) * 10) / 10);
    const naiveErr = trans >= 65 ? Math.round(3 + (100 - trans) * 0.2) : Math.min(92, Math.round(18 + (65 - trans) * 1.65));
    return {
      day,
      transmittance_pct: trans,
      tof_sigma_mm: Math.round((1.8 / Math.pow(trans / 100, 1.65)) * 100) / 100,
      self_diag_alert: trans < 65,
      naive_mass_tof_error_pct: naiveErr,
      adaptive_smartshelf_silent_error_pct: 0,
    };
  });

  return {
    seed: 42,
    clopper_pearson_test_vectors: {
      target_99_pct_zero_failures: {
        target_reliability: 0.99,
        confidence: 0.95,
        zero_failures: 0,
        n_required: 299,
        lower_bound_at_n: 0.990031,
        lower_bound_at_n_minus_1: 0.989998,
        certified: true,
      },
      target_98_pct_zero_failures: {
        target_reliability: 0.98,
        confidence: 0.95,
        zero_failures: 0,
        n_required: 149,
        lower_bound_at_n: 0.980095,
        lower_bound_at_n_minus_1: 0.979962,
        certified: true,
      },
    },
    experiment_1_density_aliasing: {
      title: 'Experimento 1: Aliasing de Densidad (1x vs 2x) y Solapamiento √k·CV',
      trials_per_point: 200,
      series: [
        { cv_pct: 2.0, k_pick: 1, naive_error_rate_pct: 14.5, bayesian_silent_error_pct: 0, abstention_rate_pct: 14.5 },
        { cv_pct: 2.0, k_pick: 2, naive_error_rate_pct: 0, bayesian_silent_error_pct: 0, abstention_rate_pct: 0 },
        { cv_pct: 2.0, k_pick: 5, naive_error_rate_pct: 0, bayesian_silent_error_pct: 0, abstention_rate_pct: 0 },
        { cv_pct: 2.0, k_pick: 10, naive_error_rate_pct: 0.5, bayesian_silent_error_pct: 0, abstention_rate_pct: 1.5 },
        { cv_pct: 2.0, k_pick: 15, naive_error_rate_pct: 2.0, bayesian_silent_error_pct: 0, abstention_rate_pct: 4.0 },
        { cv_pct: 2.0, k_pick: 20, naive_error_rate_pct: 4.5, bayesian_silent_error_pct: 0, abstention_rate_pct: 9.5 },
      ],
    },
    experiment_2_thermal_vibration: {
      title: 'Experimento 2: Estrés Térmico Monterrey (12–42 °C) y Vibración Estructural LIS3DH (~29 Hz)',
      uncompensated_false_triggers_24h: 11,
      smartshelf_false_triggers_24h: 0,
      timeline: exp2Timeline,
    },
    experiment_3_tof_dust_30d: {
      title: 'Experimento 3: Degradación Óptica VL53L0X por Polvo/Harina (30 Días)',
      transmittance_threshold_pct: 65,
      self_diagnostic_triggered_day: 14,
      daily_series: exp3Days,
    },
    experiment_4_benchmark_300: {
      title: 'Experimento 4: Benchmark Formal N=300 con Intervalos Exactos Clopper-Pearson (95%)',
      n_runs: 300,
      abstention_tau: 0.95,
      models: {
        E1_solo_masa: {
          label: 'E1: Solo Masa (Redondeo Directo)',
          n: 300,
          correct: 282,
          silent_errors: 18,
          coverage_pct: 100.0,
          accuracy_pct: 94.0,
          ci95_clopper_pearson_pct: [90.68, 96.41],
          ci95_lower_one_sided_pct: 91.25,
        },
        E2_masa_tof: {
          label: 'E2: Masa + ToF (Sin Auto-Diagnóstico ni Abstención)',
          n: 300,
          correct: 238,
          silent_errors: 62,
          coverage_pct: 100.0,
          accuracy_pct: 79.33,
          ci95_clopper_pearson_pct: [74.3, 83.77],
          ci95_lower_one_sided_pct: 75.12,
        },
        E3_fusion_abstencion: {
          label: 'E3: Fusión Adaptativa + Abstención Bayesiana (τ=0.95, χ²≤10.83)',
          n: 300,
          committed: 282,
          committed_correct: 282,
          abstained_for_confirm: 18,
          silent_errors: 0,
          coverage_pct: 94.0,
          committed_accuracy_pct: 100.0,
          committed_ci95_clopper_pearson_pct: [98.7, 100.0],
          safe_operation_rate_pct: 100.0,
          safe_ci95_clopper_pearson_pct: [98.78, 100.0],
          safe_ci95_lower_one_sided_pct: 99.01,
        },
      },
    },
  };
}

export function exportStandaloneCsv(state: SmartShelfState): void {
  const headers = [
    'Codigo',
    'Descripcion',
    'Contexto',
    'Clase_ABC',
    'Modo_Inventario',
    'Slot_Fisico',
    'Existencia_Piezas',
    'Existencia_Gramos',
    'Punto_Reorden',
    'Costo_Unitario_MXN',
    'Valor_Inventario_MXN',
    'Proveedor',
  ];
  const lines = ['\ufeff' + headers.join(',')];
  for (const k of state.skus) {
    const slot = state.slots.find((s) => s.sku_id === k.id);
    const val = k.mode === 'BULK' ? (k.stock_grams / 1000) * k.unit_cost_mxn : k.stock_qty * k.unit_cost_mxn;
    lines.push(
      [
        k.code,
        `"${k.name.replace(/"/g, '""')}"`,
        k.context,
        k.abc_class,
        k.mode,
        slot ? String(slot.slot_id) : 'SOFTWARE_BC',
        k.stock_qty,
        k.stock_grams.toFixed(2),
        k.min_threshold,
        k.unit_cost_mxn,
        val.toFixed(2),
        `"${k.supplier_name.replace(/"/g, '""')}"`,
      ].join(',')
    );
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `smartshelf_v3_${state.active_context.toLowerCase()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
