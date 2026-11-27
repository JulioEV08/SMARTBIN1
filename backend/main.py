from __future__ import annotations

import asyncio
import csv
import io
import re
import sqlite3
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from database import DB_PATH, get_connection, get_readonly_connection
from sim_engine import SmartShelfEngine


# =============================================================================
# WebSocket Connection Manager
# =============================================================================


class LiveConnectionManager:
    def __init__(self) -> None:
        self.active_connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.discard(websocket)

    async def broadcast_state(self, state: Dict[str, Any], event_type: str = "STATE_UPDATE") -> None:
        if not self.active_connections:
            return
        message = {"type": event_type, **state}
        stale: List[WebSocket] = []
        for ws in list(self.active_connections):
            try:
                await ws.send_json(message)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(ws)


engine = SmartShelfEngine(db_path=DB_PATH, seed=42)
ws_manager = LiveConnectionManager()


@asynccontextmanager
async def lifespan(app: FastAPI):
    stop_event = asyncio.Event()

    async def telemetry_loop() -> None:
        while not stop_event.is_set():
            try:
                await asyncio.sleep(2.0)
                if ws_manager.active_connections:
                    state = engine.tick_telemetry()
                    await ws_manager.broadcast_state(state, event_type="TELEMETRY_TICK")
            except asyncio.CancelledError:
                break
            except Exception:
                pass

    task = asyncio.create_task(telemetry_loop())
    try:
        yield
    finally:
        stop_event.set()
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="MechaNova SmartShelf v3.0 — Cyber-Physical Digital Twin API",
    version="3.0.0",
    description="Backend IoT Frugal (FrED Factory Nuevo León) con SQLite WAL, Motor Estadístico Dual y 4 Experimentos MIT/Q1.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =============================================================================
# Pydantic Schemas
# =============================================================================


class ActionRequest(BaseModel):
    action: str = Field(
        ...,
        description=(
            "picking | restock | lean | remove_bin | return_bin | return_mode | "
            "wrong_part | compressor_toggle | blackout_start | blackout_restore | "
            "hub_crash_toggle | tof_dust_level | temp_c | reset | simulate_bc_day"
        ),
    )
    slot_id: Optional[int] = Field(default=None, ge=1, le=6)
    qty: Optional[int] = Field(default=None)
    grams: Optional[float] = Field(default=None)
    value: Optional[float] = Field(default=None)
    temp_c: Optional[float] = Field(default=None)
    dust_pct: Optional[float] = Field(default=None)
    tof_enabled: Optional[bool] = Field(default=None)
    enabled: Optional[bool] = Field(default=None)
    box_code: Optional[str] = Field(default=None)
    supplier_drift_pct: Optional[float] = Field(default=0.06)
    accelerate_timeout: Optional[bool] = Field(default=False)
    arm_only: Optional[bool] = Field(default=False)
    ambiguous_demo: Optional[bool] = Field(default=False)
    offline_picks: Optional[Dict[int, int]] = Field(default=None)


class ResolveEventRequest(BaseModel):
    confirmed_qty: Optional[int] = Field(default=None)
    approve: bool = Field(default=True)
    notes: Optional[str] = Field(default=None)


class SqlInspectorRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=4000)
    limit: int = Field(default=200, ge=1, le=500)


# =============================================================================
# Safe Read-Only SQL Validator
# =============================================================================

_SQL_COMMENTS_RE = re.compile(r"(--[^\r\n]*)|(/\*[\s\S]*?\*/)", re.MULTILINE)
_FORBIDDEN_SQL_TOKENS_RE = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|VACUUM|PRAGMA|REINDEX|BEGIN|COMMIT|ROLLBACK)\b",
    re.IGNORECASE,
)


def validate_readonly_sql(raw_sql: str) -> str:
    cleaned = _SQL_COMMENTS_RE.sub(" ", raw_sql).strip()
    while cleaned.endswith(";"):
        cleaned = cleaned[:-1].strip()
    if not cleaned:
        raise ValueError("Empty SQL query.")
    if ";" in cleaned:
        raise ValueError("Multiple SQL statements are prohibited in the Read-Only Inspector.")
    first_word = cleaned.split(None, 1)[0].upper()
    if first_word not in ("SELECT", "WITH", "EXPLAIN"):
        raise ValueError("Only read-only SELECT queries are permitted.")
    if _FORBIDDEN_SQL_TOKENS_RE.search(cleaned):
        raise ValueError("Mutating or administrative SQL keywords are strictly forbidden.")
    return cleaned


# =============================================================================
# REST Endpoints & Live WebSocket
# =============================================================================


@app.get("/api/health")
async def get_health() -> Dict[str, Any]:
    conn = get_connection(DB_PATH)
    try:
        journal_mode = str(conn.execute("PRAGMA journal_mode;").fetchone()[0]).lower()
        sku_count = int(conn.execute("SELECT COUNT(*) FROM skus;").fetchone()[0])
    finally:
        conn.close()
    return {
        "status": "ok",
        "version": "3.0.0",
        "db_path": str(DB_PATH),
        "journal_mode": journal_mode,
        "seeded_skus": sku_count,
    }


@app.get("/api/state")
async def get_state() -> Dict[str, Any]:
    return engine.get_state()


@app.post("/api/context/{ctx}")
async def switch_context(ctx: str) -> Dict[str, Any]:
    try:
        state = engine.switch_context(ctx)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await ws_manager.broadcast_state(state, event_type="CONTEXT_SWITCHED")
    return state


@app.post("/api/action")
async def post_action(req: ActionRequest) -> Dict[str, Any]:
    payload = req.model_dump(exclude_none=True)
    try:
        result = engine.execute_action(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await ws_manager.broadcast_state(result["state"], event_type="ACTION_APPLIED")
    return result


@app.post("/api/events/{event_uid}/resolve")
async def resolve_event(event_uid: str, req: Optional[ResolveEventRequest] = None) -> Dict[str, Any]:
    body = req or ResolveEventRequest()
    try:
        result = engine.resolve_event(
            event_uid=event_uid,
            confirmed_qty=body.confirmed_qty,
            approve=body.approve,
            notes=body.notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await ws_manager.broadcast_state(result["state"], event_type="EVENT_RESOLVED")
    return result


@app.post("/api/sql")
async def execute_readonly_sql(req: SqlInspectorRequest) -> Dict[str, Any]:
    try:
        safe_sql = validate_readonly_sql(req.query)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    t0 = time.perf_counter()
    conn = get_readonly_connection(DB_PATH)
    try:
        cursor = conn.execute(safe_sql)
        columns = [desc[0] for desc in (cursor.description or [])]
        fetched = cursor.fetchmany(req.limit)
        rows = [dict(zip(columns, tuple(r))) for r in fetched]
    except sqlite3.Error as exc:
        raise HTTPException(status_code=400, detail=f"SQLite error: {exc}") from exc
    finally:
        conn.close()

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    return {
        "query": safe_sql,
        "columns": columns,
        "rows": rows,
        "row_count": len(rows),
        "elapsed_ms": elapsed_ms,
        "readonly_enforced": True,
    }


@app.get("/api/export/csv")
async def export_erp_csv(
    context: Optional[str] = Query(default=None, description="Optional filter: CNC_MRO or COFFEE_BULK")
) -> StreamingResponse:
    conn = get_readonly_connection(DB_PATH)
    try:
        params: Tuple[Any, ...] = ()
        where_sql = ""
        if context:
            ctx = context.upper().strip()
            if ctx not in ("CNC_MRO", "COFFEE_BULK"):
                raise HTTPException(status_code=400, detail="Invalid context filter.")
            where_sql = "WHERE k.context = ?"
            params = (ctx,)

        query = f"""
            SELECT
                k.code AS Codigo,
                k.name AS Descripcion,
                k.context AS Contexto,
                k.abc_class AS Clase_ABC,
                k.mode AS Modo_Inventario,
                COALESCE(CAST(s.slot_id AS TEXT), 'SOFTWARE_BC') AS Slot_Fisico,
                k.stock_qty AS Existencia_Piezas,
                ROUND(k.stock_grams, 2) AS Existencia_Gramos,
                k.min_threshold AS Punto_Reorden,
                k.unit_cost_mxn AS Costo_Unitario_MXN,
                ROUND(
                    CASE WHEN k.mode = 'BULK'
                         THEN (k.stock_grams / 1000.0) * k.unit_cost_mxn
                         ELSE k.stock_qty * k.unit_cost_mxn
                    END, 2
                ) AS Valor_Inventario_MXN,
                k.downtime_cost_hr_mxn AS Costo_Paro_Hr_MXN,
                k.supplier_name AS Proveedor,
                COALESCE(s.state, 'STATISTICAL_TRACKING') AS Estado_Slot,
                COALESCE(s.last_updated, '') AS Ultima_Actualizacion
            FROM skus k
            LEFT JOIN slots s ON s.sku_id = k.id
            {where_sql}
            ORDER BY k.context ASC, k.abc_class ASC, k.code ASC
        """
        rows = conn.execute(query, params).fetchall()
        headers = rows[0].keys() if rows else [
            "Codigo", "Descripcion", "Contexto", "Clase_ABC", "Modo_Inventario",
            "Slot_Fisico", "Existencia_Piezas", "Existencia_Gramos", "Punto_Reorden",
            "Costo_Unitario_MXN", "Valor_Inventario_MXN", "Costo_Paro_Hr_MXN",
            "Proveedor", "Estado_Slot", "Ultima_Actualizacion"
        ]
    finally:
        conn.close()

    # UTF-8 BOM so Mexican Windows Excel / Eleventa / Aspel / CONTPAQi read accents cleanly
    buf = io.StringIO()
    buf.write("\ufeff")
    writer = csv.writer(buf)
    writer.writerow(headers)
    for r in rows:
        writer.writerow([r[h] for h in headers])

    filename = f"smartshelf_v3_{context.lower() if context else 'inventario_completo'}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/experiments/run")
async def run_experiments() -> Dict[str, Any]:
    return await asyncio.to_thread(engine.run_formal_experiments)


@app.websocket("/ws/live")
async def websocket_live(websocket: WebSocket) -> None:
    await ws_manager.connect(websocket)
    try:
        await websocket.send_json({"type": "INITIAL_STATE", **engine.get_state()})
        while True:
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                await websocket.send_json({"type": "PONG"})
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)


# =============================================================================
# Unified Production Frontend Serving (Single-Port Demo + /docs + /api + /ws)
# =============================================================================

FRONTEND_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if (FRONTEND_DIST_DIR / "assets").is_dir():
    app.mount(
        "/assets",
        StaticFiles(directory=str(FRONTEND_DIST_DIR / "assets")),
        name="frontend_assets",
    )


@app.get("/", include_in_schema=False)
async def serve_frontend_index():
    index_file = FRONTEND_DIST_DIR / "index.html"
    if index_file.is_file():
        return FileResponse(str(index_file))
    return {
        "status": "ok",
        "message": "MechaNova SmartShelf v3.0 API activa. Compila frontend/dist o abre /docs.",
    }

