from __future__ import annotations

import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple

DB_PATH = Path(__file__).resolve().parent / "smartshelf_v3.db"
HUB_ID = "HUB-NL-01"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def get_connection(db_path: Path = DB_PATH) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path), timeout=15.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    conn.execute("PRAGMA busy_timeout=5000;")
    return conn


def get_readonly_connection(db_path: Path = DB_PATH) -> sqlite3.Connection:
    uri = f"file:{Path(db_path).resolve().as_posix()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True, timeout=5.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA query_only=ON;")
    conn.execute("PRAGMA busy_timeout=3000;")
    return conn


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS skus (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    context TEXT NOT NULL CHECK (context IN ('CNC_MRO', 'COFFEE_BULK')),
    abc_class TEXT NOT NULL CHECK (abc_class IN ('A', 'B', 'C')),
    mode TEXT NOT NULL CHECK (mode IN ('DISCRETE', 'BULK')),
    unit_mass_g REAL NOT NULL,
    cv_m REAL NOT NULL,
    unit_cost_mxn REAL NOT NULL,
    stock_qty INTEGER NOT NULL,
    stock_grams REAL NOT NULL,
    min_threshold REAL NOT NULL,
    daily_usage_rate REAL NOT NULL,
    supplier_name TEXT NOT NULL,
    downtime_cost_hr_mxn REAL NOT NULL DEFAULT 0.0
);

CREATE TABLE IF NOT EXISTS slots (
    slot_id INTEGER PRIMARY KEY CHECK (slot_id BETWEEN 1 AND 6),
    hub_id TEXT NOT NULL DEFAULT 'HUB-NL-01',
    sku_id INTEGER NOT NULL REFERENCES skus(id),
    cell_capacity_kg INTEGER NOT NULL CHECK (cell_capacity_kg IN (3, 20)),
    tare_g REAL NOT NULL,
    current_mass_g REAL NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('IDLE', 'ACTIVE', 'SETTLING', 'BIN_REMOVED', 'MANUAL_DEGRADED', 'OFFLINE')),
    led_color TEXT NOT NULL CHECK (led_color IN ('OFF', 'BLUE', 'GREEN', 'AMBER', 'RED')),
    tof_enabled INTEGER NOT NULL DEFAULT 0 CHECK (tof_enabled IN (0, 1)),
    tof_transmittance_pct REAL NOT NULL DEFAULT 98.5 CHECK (tof_transmittance_pct >= 0.0 AND tof_transmittance_pct <= 100.0),
    last_updated TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
    event_uid TEXT PRIMARY KEY,
    hub_id TEXT NOT NULL,
    slot_id INTEGER NOT NULL,
    sku_id INTEGER NOT NULL REFERENCES skus(id),
    timestamp TEXT NOT NULL,
    route TEXT NOT NULL CHECK (route IN (
        'COMMITTED', 'NOOP_LEAN', 'BIN_REMOVED', 'RESTOCK_DETECTED',
        'RETURN_MODE', 'POWER_RECONCILE', 'OFFLINE_DELTA', 'NEEDS_CONFIRM', 'EXCEPTION'
    )),
    delta_m_g REAL NOT NULL,
    delta_qty INTEGER NOT NULL,
    k_hat INTEGER NOT NULL,
    k_real INTEGER NOT NULL,
    confidence REAL NOT NULL,
    chi2 REAL NOT NULL,
    resolved INTEGER NOT NULL DEFAULT 1 CHECK (resolved IN (0, 1)),
    notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS power_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    hub_id TEXT NOT NULL,
    slot_id INTEGER NOT NULL,
    saved_mass_g REAL NOT NULL,
    saved_qty INTEGER NOT NULL,
    snapshot_time TEXT NOT NULL,
    reconciled INTEGER NOT NULL DEFAULT 0 CHECK (reconciled IN (0, 1))
);

CREATE TABLE IF NOT EXISTS whatsapp_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    sku_id INTEGER NOT NULL REFERENCES skus(id),
    abc_class TEXT NOT NULL CHECK (abc_class IN ('A', 'B', 'C')),
    message TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('INFO', 'REORDER', 'CRITICAL'))
);

CREATE INDEX IF NOT EXISTS idx_skus_context_abc ON skus(context, abc_class);
CREATE INDEX IF NOT EXISTS idx_events_timestamp ON events(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_timestamp ON whatsapp_alerts(timestamp DESC);
"""


# Slot physical metadata per context (slot_id 1..6 -> code, cell_capacity_kg, tare_g, tof_enabled)
SLOT_HARDWARE_CONFIG: Dict[str, List[Tuple[int, str, int, float, int]]] = {
    "CNC_MRO": [
        (1, "CNC-A01", 3, 260.0, 1),
        (2, "CNC-A02", 3, 285.0, 0),
        (3, "CNC-A03", 20, 620.0, 0),
        (4, "CNC-A04", 20, 640.0, 1),
        (5, "CNC-A05", 3, 270.0, 0),
        (6, "CNC-A06", 3, 250.0, 1),
    ],
    "COFFEE_BULK": [
        (1, "COF-A01", 20, 780.0, 1),
        (2, "COF-A02", 3, 310.0, 1),
        (3, "COF-A03", 20, 690.0, 0),
        (4, "COF-A04", 20, 650.0, 0),
        (5, "COF-A05", 3, 290.0, 0),
        (6, "COF-A06", 3, 240.0, 1),
    ],
}


SEED_SKUS: List[Dict[str, Any]] = [
    # =========================================================================
    # CONTEXT: CNC_MRO — Taller de Maquinado Industrial (Apodaca, Nuevo León)
    # 6 SKUs Clase A (Monitoreo Gravimétrico en Slots 1..6)
    # =========================================================================
    {
        "code": "CNC-A01",
        "name": "Inserto Carburo CNMG1204",
        "context": "CNC_MRO",
        "abc_class": "A",
        "mode": "DISCRETE",
        "unit_mass_g": 18.5,
        "cv_m": 0.012,
        "unit_cost_mxn": 185.0,
        "stock_qty": 40,
        "stock_grams": 740.0,
        "min_threshold": 12.0,
        "daily_usage_rate": 6.5,
        "supplier_name": "Herramientas Regiomontanas Apodaca",
        "downtime_cost_hr_mxn": 5500.0,
    },
    {
        "code": "CNC-A02",
        "name": 'Broca Carburo 1/2"',
        "context": "CNC_MRO",
        "abc_class": "A",
        "mode": "DISCRETE",
        "unit_mass_g": 92.0,
        "cv_m": 0.015,
        "unit_cost_mxn": 420.0,
        "stock_qty": 18,
        "stock_grams": 1656.0,
        "min_threshold": 5.0,
        "daily_usage_rate": 2.2,
        "supplier_name": "Kennametal Distribuidora Monterrey",
        "downtime_cost_hr_mxn": 4800.0,
    },
    {
        "code": "CNC-A03",
        "name": 'Válvula Neumática 1/4"',
        "context": "CNC_MRO",
        "abc_class": "A",
        "mode": "DISCRETE",
        "unit_mass_g": 145.0,
        "cv_m": 0.018,
        "unit_cost_mxn": 310.0,
        "stock_qty": 24,
        "stock_grams": 3480.0,
        "min_threshold": 6.0,
        "daily_usage_rate": 1.8,
        "supplier_name": "Neumática Industrial San Nicolás",
        "downtime_cost_hr_mxn": 6200.0,
    },
    {
        "code": "CNC-A04",
        "name": "Balero 6204-2RS",
        "context": "CNC_MRO",
        "abc_class": "A",
        "mode": "DISCRETE",
        "unit_mass_g": 106.0,
        "cv_m": 0.010,
        "unit_cost_mxn": 145.0,
        "stock_qty": 32,
        "stock_grams": 3392.0,
        "min_threshold": 8.0,
        "daily_usage_rate": 3.0,
        "supplier_name": "Baleros y Bandas de Monterrey",
        "downtime_cost_hr_mxn": 5200.0,
    },
    {
        "code": "CNC-A05",
        "name": "Sensor Inductivo M12",
        "context": "CNC_MRO",
        "abc_class": "A",
        "mode": "DISCRETE",
        "unit_mass_g": 64.0,
        "cv_m": 0.020,
        "unit_cost_mxn": 390.0,
        "stock_qty": 15,
        "stock_grams": 960.0,
        "min_threshold": 4.0,
        "daily_usage_rate": 1.2,
        "supplier_name": "Automatización Regia Guadalupe",
        "downtime_cost_hr_mxn": 7000.0,
    },
    {
        "code": "CNC-A06",
        "name": "Sello Hidráulico Viton",
        "context": "CNC_MRO",
        "abc_class": "A",
        "mode": "DISCRETE",
        "unit_mass_g": 24.0,
        "cv_m": 0.016,
        "unit_cost_mxn": 110.0,
        "stock_qty": 35,
        "stock_grams": 840.0,
        "min_threshold": 10.0,
        "daily_usage_rate": 4.0,
        "supplier_name": "Sellos y Empaques Parque Stiva",
        "downtime_cost_hr_mxn": 4500.0,
    },
    # 12 SKUs Clase B y C en CNC_MRO (Solo Software, $0 MXN Hardware)
    {
        "code": "CNC-B01",
        "name": "Machuelo HSS M8x1.25",
        "context": "CNC_MRO",
        "abc_class": "B",
        "mode": "DISCRETE",
        "unit_mass_g": 28.0,
        "cv_m": 0.020,
        "unit_cost_mxn": 95.0,
        "stock_qty": 14,
        "stock_grams": 392.0,
        "min_threshold": 6.0,
        "daily_usage_rate": 1.5,
        "supplier_name": "Herramientas Regiomontanas Apodaca",
        "downtime_cost_hr_mxn": 1200.0,
    },
    {
        "code": "CNC-B02",
        "name": "Conector Rápido Neumático 6mm",
        "context": "CNC_MRO",
        "abc_class": "B",
        "mode": "DISCRETE",
        "unit_mass_g": 16.0,
        "cv_m": 0.025,
        "unit_cost_mxn": 34.0,
        "stock_qty": 28,
        "stock_grams": 448.0,
        "min_threshold": 10.0,
        "daily_usage_rate": 2.4,
        "supplier_name": "Neumática Industrial San Nicolás",
        "downtime_cost_hr_mxn": 900.0,
    },
    {
        "code": "CNC-B03",
        "name": "Fusible Industrial Clase CC 10A",
        "context": "CNC_MRO",
        "abc_class": "B",
        "mode": "DISCRETE",
        "unit_mass_g": 19.0,
        "cv_m": 0.018,
        "unit_cost_mxn": 42.0,
        "stock_qty": 20,
        "stock_grams": 380.0,
        "min_threshold": 8.0,
        "daily_usage_rate": 1.1,
        "supplier_name": "Eléctrica Industrial Santa Catarina",
        "downtime_cost_hr_mxn": 1800.0,
    },
    {
        "code": "CNC-B04",
        "name": 'Disco de Corte Inox 4.5"',
        "context": "CNC_MRO",
        "abc_class": "B",
        "mode": "DISCRETE",
        "unit_mass_g": 38.0,
        "cv_m": 0.030,
        "unit_cost_mxn": 26.0,
        "stock_qty": 45,
        "stock_grams": 1710.0,
        "min_threshold": 15.0,
        "daily_usage_rate": 5.5,
        "supplier_name": "Abrasivos del Norte Monterrey",
        "downtime_cost_hr_mxn": 600.0,
    },
    {
        "code": "CNC-B05",
        "name": 'Tapón Bronce NPT 1/8"',
        "context": "CNC_MRO",
        "abc_class": "B",
        "mode": "DISCRETE",
        "unit_mass_g": 22.0,
        "cv_m": 0.022,
        "unit_cost_mxn": 28.0,
        "stock_qty": 30,
        "stock_grams": 660.0,
        "min_threshold": 10.0,
        "daily_usage_rate": 2.0,
        "supplier_name": "Conexiones Hidráulicas Escobedo",
        "downtime_cost_hr_mxn": 800.0,
    },
    {
        "code": "CNC-B06",
        "name": "Grasa Litio Complejo EP2 Cartucho",
        "context": "CNC_MRO",
        "abc_class": "B",
        "mode": "DISCRETE",
        "unit_mass_g": 410.0,
        "cv_m": 0.015,
        "unit_cost_mxn": 88.0,
        "stock_qty": 9,
        "stock_grams": 3690.0,
        "min_threshold": 4.0,
        "daily_usage_rate": 0.8,
        "supplier_name": "Lubricantes Regios Monterrey",
        "downtime_cost_hr_mxn": 1100.0,
    },
    {
        "code": "CNC-C01",
        "name": "Tornillo Allen M4x16 Pavonado",
        "context": "CNC_MRO",
        "abc_class": "C",
        "mode": "DISCRETE",
        "unit_mass_g": 2.1,
        "cv_m": 0.035,
        "unit_cost_mxn": 0.60,
        "stock_qty": 320,
        "stock_grams": 672.0,
        "min_threshold": 100.0,
        "daily_usage_rate": 28.0,
        "supplier_name": "Tornillos y Tuercas Colón MTY",
        "downtime_cost_hr_mxn": 250.0,
    },
    {
        "code": "CNC-C02",
        "name": "Tornillo Hexagonal M6x25 Grado 8.8",
        "context": "CNC_MRO",
        "abc_class": "C",
        "mode": "DISCRETE",
        "unit_mass_g": 7.4,
        "cv_m": 0.030,
        "unit_cost_mxn": 0.85,
        "stock_qty": 240,
        "stock_grams": 1776.0,
        "min_threshold": 80.0,
        "daily_usage_rate": 22.0,
        "supplier_name": "Tornillos y Tuercas Colón MTY",
        "downtime_cost_hr_mxn": 250.0,
    },
    {
        "code": "CNC-C03",
        "name": 'Cinta Teflón Industrial 1/2"',
        "context": "CNC_MRO",
        "abc_class": "C",
        "mode": "DISCRETE",
        "unit_mass_g": 11.0,
        "cv_m": 0.040,
        "unit_cost_mxn": 12.50,
        "stock_qty": 18,
        "stock_grams": 198.0,
        "min_threshold": 8.0,
        "daily_usage_rate": 2.5,
        "supplier_name": "Ferretería Industrial Churubusco",
        "downtime_cost_hr_mxn": 200.0,
    },
    {
        "code": "CNC-C04",
        "name": "Trapo Industrial Algodón (Atado 100g)",
        "context": "CNC_MRO",
        "abc_class": "C",
        "mode": "DISCRETE",
        "unit_mass_g": 100.0,
        "cv_m": 0.060,
        "unit_cost_mxn": 8.00,
        "stock_qty": 26,
        "stock_grams": 2600.0,
        "min_threshold": 12.0,
        "daily_usage_rate": 4.5,
        "supplier_name": "Insumos Textiles Guadalupe",
        "downtime_cost_hr_mxn": 0.0,
    },
    {
        "code": "CNC-C05",
        "name": "Hoja Lija Esmeril Grano 220",
        "context": "CNC_MRO",
        "abc_class": "C",
        "mode": "DISCRETE",
        "unit_mass_g": 14.0,
        "cv_m": 0.045,
        "unit_cost_mxn": 9.50,
        "stock_qty": 34,
        "stock_grams": 476.0,
        "min_threshold": 15.0,
        "daily_usage_rate": 3.8,
        "supplier_name": "Abrasivos del Norte Monterrey",
        "downtime_cost_hr_mxn": 150.0,
    },
    {
        "code": "CNC-C06",
        "name": "Cincho Plástico Nylon 20cm",
        "context": "CNC_MRO",
        "abc_class": "C",
        "mode": "DISCRETE",
        "unit_mass_g": 1.2,
        "cv_m": 0.050,
        "unit_cost_mxn": 0.45,
        "stock_qty": 410,
        "stock_grams": 492.0,
        "min_threshold": 120.0,
        "daily_usage_rate": 35.0,
        "supplier_name": "Eléctrica Industrial Santa Catarina",
        "downtime_cost_hr_mxn": 100.0,
    },
    # =========================================================================
    # CONTEXT: COFFEE_BULK — Barra de Café de Especialidad (San Pedro / MTY)
    # 6 SKUs Clase A (Slots 1..6: 5 Granel + 1 Discreto)
    # =========================================================================
    {
        "code": "COF-A01",
        "name": "Grano Etiopía Lavado",
        "context": "COFFEE_BULK",
        "abc_class": "A",
        "mode": "BULK",
        "unit_mass_g": 18.5,
        "cv_m": 0.025,
        "unit_cost_mxn": 780.0,
        "stock_qty": 227,
        "stock_grams": 4200.0,
        "min_threshold": 900.0,
        "daily_usage_rate": 1350.0,
        "supplier_name": "Tostadores Especialidad San Pedro",
        "downtime_cost_hr_mxn": 3200.0,
    },
    {
        "code": "COF-A02",
        "name": "Matcha Ceremonial",
        "context": "COFFEE_BULK",
        "abc_class": "A",
        "mode": "BULK",
        "unit_mass_g": 4.0,
        "cv_m": 0.020,
        "unit_cost_mxn": 1200.0,
        "stock_qty": 170,
        "stock_grams": 680.0,
        "min_threshold": 150.0,
        "daily_usage_rate": 110.0,
        "supplier_name": "Importadora Uji Monterrey",
        "downtime_cost_hr_mxn": 1800.0,
    },
    {
        "code": "COF-A03",
        "name": "Proteína Aislada",
        "context": "COFFEE_BULK",
        "abc_class": "A",
        "mode": "BULK",
        "unit_mass_g": 30.0,
        "cv_m": 0.022,
        "unit_cost_mxn": 680.0,
        "stock_qty": 105,
        "stock_grams": 3150.0,
        "min_threshold": 600.0,
        "daily_usage_rate": 540.0,
        "supplier_name": "Nutrición Funcional Valle Oriente",
        "downtime_cost_hr_mxn": 1400.0,
    },
    {
        "code": "COF-A04",
        "name": "Cacao Orgánico",
        "context": "COFFEE_BULK",
        "abc_class": "A",
        "mode": "BULK",
        "unit_mass_g": 20.0,
        "cv_m": 0.024,
        "unit_cost_mxn": 450.0,
        "stock_qty": 140,
        "stock_grams": 2800.0,
        "min_threshold": 500.0,
        "daily_usage_rate": 420.0,
        "supplier_name": "Cacaoteros del Sur Distribución NL",
        "downtime_cost_hr_mxn": 1100.0,
    },
    {
        "code": "COF-A05",
        "name": "Almendra Fileteada",
        "context": "COFFEE_BULK",
        "abc_class": "A",
        "mode": "BULK",
        "unit_mass_g": 25.0,
        "cv_m": 0.030,
        "unit_cost_mxn": 390.0,
        "stock_qty": 46,
        "stock_grams": 1150.0,
        "min_threshold": 250.0,
        "daily_usage_rate": 220.0,
        "supplier_name": "Selectos Central de Abastos Guadalupe",
        "downtime_cost_hr_mxn": 950.0,
    },
    {
        "code": "COF-A06",
        "name": "Vasos Compostables 12oz",
        "context": "COFFEE_BULK",
        "abc_class": "A",
        "mode": "DISCRETE",
        "unit_mass_g": 14.0,
        "cv_m": 0.018,
        "unit_cost_mxn": 3.80,
        "stock_qty": 95,
        "stock_grams": 1330.0,
        "min_threshold": 25.0,
        "daily_usage_rate": 75.0,
        "supplier_name": "EcoEmpaques Regiomontanos",
        "downtime_cost_hr_mxn": 2800.0,
    },
    # 8 SKUs Clase B/C en COFFEE_BULK (Solo Software, $0 MXN Hardware)
    {
        "code": "COF-B01",
        "name": "Filtro Papel V60 #02 (Paq 100)",
        "context": "COFFEE_BULK",
        "abc_class": "B",
        "mode": "DISCRETE",
        "unit_mass_g": 115.0,
        "cv_m": 0.015,
        "unit_cost_mxn": 145.0,
        "stock_qty": 6,
        "stock_grams": 690.0,
        "min_threshold": 2.0,
        "daily_usage_rate": 0.4,
        "supplier_name": "Tostadores Especialidad San Pedro",
        "downtime_cost_hr_mxn": 800.0,
    },
    {
        "code": "COF-B02",
        "name": "Jarabe Vainilla Artesanal 750ml",
        "context": "COFFEE_BULK",
        "abc_class": "B",
        "mode": "DISCRETE",
        "unit_mass_g": 1180.0,
        "cv_m": 0.018,
        "unit_cost_mxn": 210.0,
        "stock_qty": 8,
        "stock_grams": 9440.0,
        "min_threshold": 3.0,
        "daily_usage_rate": 0.9,
        "supplier_name": "Insumos Barista Barrio Antiguo",
        "downtime_cost_hr_mxn": 600.0,
    },
    {
        "code": "COF-B03",
        "name": "Leche Avena Barista 1L",
        "context": "COFFEE_BULK",
        "abc_class": "B",
        "mode": "DISCRETE",
        "unit_mass_g": 1045.0,
        "cv_m": 0.012,
        "unit_cost_mxn": 68.0,
        "stock_qty": 24,
        "stock_grams": 25080.0,
        "min_threshold": 10.0,
        "daily_usage_rate": 6.5,
        "supplier_name": "Distribuidora Gourmet Centrito",
        "downtime_cost_hr_mxn": 1200.0,
    },
    {
        "code": "COF-C01",
        "name": "Servilletas Kraft Recicladas (Paq 100)",
        "context": "COFFEE_BULK",
        "abc_class": "C",
        "mode": "DISCRETE",
        "unit_mass_g": 180.0,
        "cv_m": 0.040,
        "unit_cost_mxn": 22.0,
        "stock_qty": 16,
        "stock_grams": 2880.0,
        "min_threshold": 5.0,
        "daily_usage_rate": 2.1,
        "supplier_name": "EcoEmpaques Regiomontanos",
        "downtime_cost_hr_mxn": 150.0,
    },
    {
        "code": "COF-C02",
        "name": "Agitadores Madera Birch 14cm",
        "context": "COFFEE_BULK",
        "abc_class": "C",
        "mode": "DISCRETE",
        "unit_mass_g": 1.1,
        "cv_m": 0.050,
        "unit_cost_mxn": 0.18,
        "stock_qty": 480,
        "stock_grams": 528.0,
        "min_threshold": 150.0,
        "daily_usage_rate": 60.0,
        "supplier_name": "EcoEmpaques Regiomontanos",
        "downtime_cost_hr_mxn": 100.0,
    },
    {
        "code": "COF-C03",
        "name": "Popotes Biodegradables Fécula",
        "context": "COFFEE_BULK",
        "abc_class": "C",
        "mode": "DISCRETE",
        "unit_mass_g": 1.6,
        "cv_m": 0.045,
        "unit_cost_mxn": 0.45,
        "stock_qty": 340,
        "stock_grams": 544.0,
        "min_threshold": 100.0,
        "daily_usage_rate": 42.0,
        "supplier_name": "EcoEmpaques Regiomontanos",
        "downtime_cost_hr_mxn": 100.0,
    },
    {
        "code": "COF-C04",
        "name": "Azúcar Estándar Mascabado (Sobre 5g)",
        "context": "COFFEE_BULK",
        "abc_class": "C",
        "mode": "DISCRETE",
        "unit_mass_g": 5.2,
        "cv_m": 0.035,
        "unit_cost_mxn": 0.25,
        "stock_qty": 550,
        "stock_grams": 2860.0,
        "min_threshold": 180.0,
        "daily_usage_rate": 65.0,
        "supplier_name": "Selectos Central de Abastos Guadalupe",
        "downtime_cost_hr_mxn": 100.0,
    },
    {
        "code": "COF-C05",
        "name": "Fajilla Térmica Cartón 12oz",
        "context": "COFFEE_BULK",
        "abc_class": "C",
        "mode": "DISCRETE",
        "unit_mass_g": 4.8,
        "cv_m": 0.030,
        "unit_cost_mxn": 0.65,
        "stock_qty": 290,
        "stock_grams": 1392.0,
        "min_threshold": 90.0,
        "daily_usage_rate": 58.0,
        "supplier_name": "EcoEmpaques Regiomontanos",
        "downtime_cost_hr_mxn": 150.0,
    },
]


def apply_context_slots(
    conn: sqlite3.Connection,
    context: str = "CNC_MRO",
    preserve_transmittance: bool = True,
) -> None:
    """Bind physical slots 1..6 of HUB-NL-01 to the 6 Class A SKUs of the requested context."""
    if context not in SLOT_HARDWARE_CONFIG:
        raise ValueError(f"Unsupported context: {context}")

    existing_tof: Dict[int, Tuple[int, float]] = {}
    if preserve_transmittance:
        for row in conn.execute("SELECT slot_id, tof_enabled, tof_transmittance_pct FROM slots").fetchall():
            existing_tof[int(row["slot_id"])] = (
                int(row["tof_enabled"]),
                float(row["tof_transmittance_pct"]),
            )

    now = utc_now_iso()
    for slot_id, sku_code, cap_kg, tare_g, default_tof in SLOT_HARDWARE_CONFIG[context]:
        sku_row = conn.execute(
            "SELECT id, mode, stock_qty, stock_grams, unit_mass_g, min_threshold FROM skus WHERE code = ?",
            (sku_code,),
        ).fetchone()
        if sku_row is None:
            raise RuntimeError(f"Missing seed SKU {sku_code}")

        net_mass_g = (
            float(sku_row["stock_grams"])
            if sku_row["mode"] == "BULK"
            else float(sku_row["stock_qty"]) * float(sku_row["unit_mass_g"])
        )
        current_mass_g = round(tare_g + net_mass_g, 3)

        stock_metric = (
            float(sku_row["stock_grams"])
            if sku_row["mode"] == "BULK"
            else float(sku_row["stock_qty"])
        )
        led_color = "AMBER" if stock_metric <= float(sku_row["min_threshold"]) else "GREEN"

        tof_enabled, tof_trans = existing_tof.get(slot_id, (default_tof, 98.5))

        conn.execute(
            """
            INSERT INTO slots (
                slot_id, hub_id, sku_id, cell_capacity_kg, tare_g,
                current_mass_g, state, led_color, tof_enabled,
                tof_transmittance_pct, last_updated
            ) VALUES (?, ?, ?, ?, ?, ?, 'IDLE', ?, ?, ?, ?)
            ON CONFLICT(slot_id) DO UPDATE SET
                hub_id = excluded.hub_id,
                sku_id = excluded.sku_id,
                cell_capacity_kg = excluded.cell_capacity_kg,
                tare_g = excluded.tare_g,
                current_mass_g = excluded.current_mass_g,
                state = 'IDLE',
                led_color = excluded.led_color,
                tof_enabled = excluded.tof_enabled,
                tof_transmittance_pct = excluded.tof_transmittance_pct,
                last_updated = excluded.last_updated
            """,
            (
                slot_id,
                HUB_ID,
                int(sku_row["id"]),
                cap_kg,
                tare_g,
                current_mass_g,
                led_color,
                tof_enabled,
                tof_trans,
                now,
            ),
        )


def init_database(db_path: Path = DB_PATH, reset: bool = False, initial_context: str = "CNC_MRO") -> None:
    """Initialize SQLite WAL database and populate Monterrey seed data if empty or reset=True."""
    conn = get_connection(db_path)
    try:
        with conn:
            conn.executescript(SCHEMA_SQL)
            if reset:
                conn.execute("DELETE FROM events;")
                conn.execute("DELETE FROM power_snapshots;")
                conn.execute("DELETE FROM whatsapp_alerts;")
                conn.execute("DELETE FROM slots;")
                conn.execute("DELETE FROM skus;")
                conn.execute("DELETE FROM sqlite_sequence;")

            sku_count = conn.execute("SELECT COUNT(*) AS cnt FROM skus").fetchone()["cnt"]
            if sku_count == 0:
                for sku in SEED_SKUS:
                    conn.execute(
                        """
                        INSERT INTO skus (
                            code, name, context, abc_class, mode,
                            unit_mass_g, cv_m, unit_cost_mxn, stock_qty, stock_grams,
                            min_threshold, daily_usage_rate, supplier_name, downtime_cost_hr_mxn
                        ) VALUES (
                            :code, :name, :context, :abc_class, :mode,
                            :unit_mass_g, :cv_m, :unit_cost_mxn, :stock_qty, :stock_grams,
                            :min_threshold, :daily_usage_rate, :supplier_name, :downtime_cost_hr_mxn
                        )
                        """,
                        sku,
                    )

                apply_context_slots(conn, context=initial_context, preserve_transmittance=False)

                # Seed initial boot alert for audit visibility
                first_sku_id = conn.execute(
                    "SELECT id FROM skus WHERE code = 'CNC-A01'"
                ).fetchone()["id"]
                c_sku_id = conn.execute(
                    "SELECT id FROM skus WHERE code = 'CNC-C03'"
                ).fetchone()["id"]
                now = utc_now_iso()
                conn.execute(
                    """
                    INSERT INTO whatsapp_alerts (timestamp, sku_id, abc_class, message, severity)
                    VALUES (?, ?, 'A', ?, 'INFO')
                    """,
                    (
                        now,
                        int(first_sku_id),
                        "[MechaNova HUB-NL-01] Sistema inicializado en modo WAL (Apodaca CNC_MRO). 6 celdas NAU7802 24-bit en línea, sin re-tara en arranque.",
                    ),
                )
                conn.execute(
                    """
                    INSERT INTO whatsapp_alerts (timestamp, sku_id, abc_class, message, severity)
                    VALUES (?, ?, 'C', ?, 'INFO')
                    """,
                    (
                        now,
                        int(c_sku_id),
                        "[Control Estadístico $0 HW] Seguimiento diario activo para 12 SKUs Clase B/C en taller CNC.",
                    ),
                )
    finally:
        conn.close()
