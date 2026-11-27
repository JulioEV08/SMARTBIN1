# MechaNova SmartShelf v3.0 — Especificación de Arquitectura Ciberfísica

**Programa:** FrED Factory — Automatización Frugal para PyMEs Manufactureras y Comerciales de Nuevo León (Monterrey / Apodaca / San Pedro)  
**Rol del Sistema:** Gemelo Digital Ciberfísico, Motor Físico-Estadístico Determinista (`seed=42`) y Backend IoT Industrial con Persistencia SQLite WAL.

---

## 1. Principios de Diseño Frugal e Industrial

1. **Cero Fricción en Picking (Grab-and-Go):** Ningún candado electromagnético ni escaneo obligatorio al retirar material; nunca se bloquea una celda de maquinado CNC ($4,500–$7,000 MXN/hr de costo de paro).
2. **Segmentación ABC Híbrida:**
   - **Clase A (Slots físicos 1–6 en `HUB-NL-01`):** Monitoreo gravimétrico continuo con celdas de carga de 3 kg o 20 kg + ADC NAU7802 de 24 bits (y módulo óptico experimental VL53L0X opcional).
   - **Clase B y C ($0 MXN en hardware):** Seguimiento estadístico en software basado en tasa de consumo diario (`daily_usage_rate`) con alertas preventivas por WhatsApp.
3. **Resiliencia ante Infraestructura Real (Nuevo León):**
   - Rechazo nativo de ruido de red de 50/60 Hz en el NAU7802.
   - Compensación de deriva térmica ($12\text{–}42\text{ °C}$) mediante **Auto-Zero conservador de 1 punto** (`|pendiente| < 0.05 g/min` y `|Δm| < 1.5 g`).
   - Compuerta inercial con acelerómetro **LIS3DH** en el chasis del Hub: congela disparos si la vibración estructural supera `0.08 g RMS` (ej. compresor reciprocante de ~29 Hz o golpe mecánico vecino).
   - Supercapacitor para apagones: guarda `POWER_LOSS_SNAPSHOT` en SQLite WAL, **jamás ejecuta `tare()` al regresar la energía**, y reconcilia diferencias mediante `POWER_RECONCILE` u `OFFLINE_DELTA`.
   - Degradación graciosa: si el Hub pierde comunicación `> 60 s`, los 6 slots pasan automáticamente a `MANUAL_DEGRADED`.

---

## 2. Estructura del Monorepo

```text
mechanova-smartshelf-v3/
├── PROJECT_SPEC.md              # Especificación maestra de arquitectura y contratos
├── backend/
│   ├── .venv/                   # Entorno virtual Python aislado
│   ├── requirements.txt         # Dependencias backend fijadas
│   ├── database.py              # Esquema SQLite WAL (5 tablas) + datos semilla NL
│   ├── sim_engine.py            # Motor físico-estadístico (seed=42) + 4 experimentos Q1
│   ├── main.py                  # API REST FastAPI + WebSocket /ws/live + Inspector SQL
│   ├── smartshelf_v3.db         # Base de datos real SQLite en modo WAL
│   └── verify_step1.py          # Suite automatizada de verificación integral
└── frontend/
    ├── package.json             # Vite + React 18 + TS + Tailwind + Three/R3F/Drei + Zustand
    └── src/                     # Gemelo Digital 3D e interfaz operativa (Pasos siguientes)
```

---

## 3. Esquema de Base de Datos (`backend/smartshelf_v3.db` — Modo WAL)

Motor SQLite configurado con `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;`.

### 3.1 Tabla `skus`
| Columna | Tipo | Restricción / Descripción |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY` | Identificador único del SKU |
| `code` | `TEXT UNIQUE` | Código industrial/comercial (`CNC-A01`, `COF-A01`, etc.) |
| `name` | `TEXT` | Nombre descriptivo del insumo |
| `context` | `TEXT` | `'CNC_MRO'` \| `'COFFEE_BULK'` |
| `abc_class` | `TEXT` | `'A'` \| `'B'` \| `'C'` |
| `mode` | `TEXT` | `'DISCRETE'` \| `'BULK'` |
| `unit_mass_g` | `REAL` | Masa nominal unitaria (DISCRETE) o dosis estándar (BULK) en gramos |
| `cv_m` | `REAL` | Coeficiente de variación másica ($\sigma_m / \mu_m$, ej. `0.012` = 1.2%) |
| `unit_cost_mxn` | `REAL` | Costo por pieza (DISCRETE) o por kg (BULK) en MXN |
| `stock_qty` | `INTEGER` | Existencia en piezas/dosis |
| `stock_grams` | `REAL` | Existencia neta en gramos |
| `min_threshold` | `REAL` | Punto de reorden (piezas en DISCRETE, gramos en BULK) |
| `daily_usage_rate` | `REAL` | Tasa media de consumo diario (piezas/día o gramos/día) |
| `supplier_name` | `TEXT` | Proveedor local en Monterrey / área metropolitana |
| `downtime_cost_hr_mxn` | `REAL` | Costo por hora de paro de línea/operación en MXN |

### 3.2 Tabla `slots`
| Columna | Tipo | Restricción / Descripción |
|---|---|---|
| `slot_id` | `INTEGER PRIMARY KEY` | `1..6` |
| `hub_id` | `TEXT` | `'HUB-NL-01'` |
| `sku_id` | `INTEGER` | FK hacia `skus(id)` |
| `cell_capacity_kg` | `INTEGER` | `3` o `20` |
| `tare_g` | `REAL` | Masa de la gaveta vacía calibrada en fábrica (g) |
| `current_mass_g` | `REAL` | Masa bruta actual leída (`tare_g` + inventario neto + deriva residual) |
| `state` | `TEXT` | `'IDLE'`\|`'ACTIVE'`\|`'SETTLING'`\|`'BIN_REMOVED'`\|`'MANUAL_DEGRADED'`\|`'OFFLINE'` |
| `led_color` | `TEXT` | `'OFF'`\|`'BLUE'`\|`'GREEN'`\|`'AMBER'`\|`'RED'` |
| `tof_enabled` | `INTEGER` | Booleano (`0` \| `1`) para sensor `VL53L0X` |
| `tof_transmittance_pct` | `REAL` | Transmitancia de ventana óptica `0.0–100.0` (%) |
| `last_updated` | `TEXT` | Timestamp ISO-8601 |

### 3.3 Tabla `events`
| Columna | Tipo | Restricción / Descripción |
|---|---|---|
| `event_uid` | `TEXT PRIMARY KEY` | Clave idempotente `hub_id:slot_id:seq` (ej. `HUB-NL-01:1:000001`) |
| `hub_id` | `TEXT` | `'HUB-NL-01'` |
| `slot_id` | `INTEGER` | Slot `1..6` |
| `sku_id` | `INTEGER` | FK hacia `skus(id)` |
| `timestamp` | `TEXT` | Timestamp ISO-8601 |
| `route` | `TEXT` | `'COMMITTED'`\|`'NOOP_LEAN'`\|`'BIN_REMOVED'`\|`'RESTOCK_DETECTED'`\|`'RETURN_MODE'`\|`'POWER_RECONCILE'`\|`'OFFLINE_DELTA'`\|`'NEEDS_CONFIRM'`\|`'EXCEPTION'` |
| `delta_m_g` | `REAL` | Cambio neto de masa detectado ($\Delta m$, gramos) |
| `delta_qty` | `INTEGER` | Cambio de inventario en unidades ($\Delta k$) |
| `k_hat` | `INTEGER` | Conteo MAP estimado por el motor estadístico |
| `k_real` | `INTEGER` | Conteo físico verdadero de la simulación |
| `confidence` | `REAL` | Probabilidad posterior $P(\hat{k}\mid \Delta m) \in [0, 1]$ |
| `chi2` | `REAL` | Estadístico $\chi^2 = (|\Delta m| - \hat{k}\hat{\mu}_m)^2 / \sigma_{\hat{k}}^2$ |
| `resolved` | `INTEGER` | Booleano (`0` pendiente de confirmación \| `1` resuelto) |
| `notes` | `TEXT` | Detalle auditable de la ruta de resolución |

### 3.4 Tabla `power_snapshots`
- `id`, `hub_id`, `slot_id`, `saved_mass_g`, `saved_qty`, `snapshot_time`, `reconciled` (`0`|`1`).

### 3.5 Tabla `whatsapp_alerts`
- `id`, `timestamp`, `sku_id`, `abc_class` (`'A'`|`'B'`|`'C'`), `message`, `severity` (`'INFO'`|`'REORDER'`|`'CRITICAL'`).

---

## 4. Las 6 Rutas de Resolución y Motor Estadístico Dual

1. **`NOOP_LEAN`:** Recargo transitorio sobre el rack con retorno a línea base ($|\Delta m_{\text{net}}| < 1.5\text{ g}$); cero cambio en inventario.
2. **`BIN_REMOVED`:** Caída abrupta por debajo del peso de tara (`current_mass_g < 0.35 * tare_g`). Inicia temporizador de 20 minutos (acelerable en demo) con LED `BLUE` y alerta crítica si expira sin retorno.
3. **`RESTOCK_DETECTED`:** Incremento positivo de masa con **Poka-Yoke asimétrico**: valida código de caja maestra contra `sku.code`, rechaza piezas cruzadas (`EXCEPTION` si código inválido o $\chi^2 > 10.83$) y recalibra en línea `unit_mass_g` (algoritmo de Welford) contra *supplier batch drift*.
4. **`RETURN_MODE`:** Botón físico frontal que habilita devolución unitaria de piezas abiertas sin requerir código de caja maestra, validando compatibilidad gravimétrica ($\chi^2 \le 10.83$).
5. **`POWER_RECONCILE` / `OFFLINE_DELTA`:** Ante corte eléctrico, el supercapacitor persiste `power_snapshots`. Al restaurar energía **nunca se ejecuta `tare()`**; se compara la masa actual contra `saved_mass_g`, registrando `POWER_RECONCILE` (sin cambios) u `OFFLINE_DELTA` (retiros/adiciones durante el apagón).
6. **Motor Dual de Inferencia:**
   - **Discreto Bayesiano Calibrado:** Estadísticos en línea de Welford ($N \ge 5$), varianza compuesta $\sigma_k^2 = k s_m^2 + \sigma_{\text{adc}}^2 + \sigma_{\text{thermal}}^2$, posterior softmax $P(k\mid\Delta m)$, filtro de anomalías $\chi^2 > 10.83 \to \text{EXCEPTION}$, y abstención calibrada $P(\hat{k}\mid\Delta m) < 0.95 \to \text{NEEDS\_CONFIRM}$.
   - **Continuo a Granel (`BULK`):** Filtro de evaporación/higroscopía ambiental y cálculo dinámico de *Time-to-Empty* ($\text{TTE}$).

---

## 5. Contratos API REST y WebSocket

- `GET /api/state` — Estado completo del Hub, 6 slots, SKUs (A/B/C), eventos, snapshots, alertas WhatsApp y KPIs.
- `POST /api/context/{ctx}` — Alterna entre `CNC_MRO` y `COFFEE_BULK`.
- `POST /api/action` — Ejecuta acciones ciberfísicas (`picking`, `restock`, `lean`, `remove_bin`, `return_bin`, `return_mode`, `wrong_part`, `compressor_toggle`, `blackout_start`, `blackout_restore`, `hub_crash_toggle`, `tof_dust_level`, `temp_c`, `reset`).
- `POST /api/events/{event_uid}/resolve` — Aprueba o corrige eventos en `NEEDS_CONFIRM`, `OFFLINE_DELTA` o `EXCEPTION`.
- `POST /api/sql` — Inspector SQLite en vivo de solo lectura estricta (`SELECT` en conexión URI `mode=ro` + `PRAGMA query_only=ON`).
- `GET /api/export/csv` — Exportación CSV UTF-8 BOM compatible con Eleventa, Aspel SAE y CONTPAQi Comercial.
- `POST /api/experiments/run` — Ejecuta los 4 experimentos formales MIT/Q1 (1. Aliasing 1x vs 2x, 2. Estrés térmico 12–42 °C + vibración LIS3DH, 3. Degradación óptica ToF 30 días, 4. Benchmark de 300 corridas E1 vs E2 vs E3 con intervalos exactos Clopper-Pearson al 95%).
- `WS /ws/live` — Telemetría en tiempo real y difusión instantánea de transiciones de estado.
