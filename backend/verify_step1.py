from __future__ import annotations

import asyncio
import json
import sqlite3
import subprocess
import sys
import time
from pathlib import Path

import httpx
import websockets

BACKEND_DIR = Path(__file__).resolve().parent
DB_PATH = BACKEND_DIR / "smartshelf_v3.db"
PORT = 8015
BASE_URL = f"http://127.0.0.1:{PORT}"
WS_URL = f"ws://127.0.0.1:{PORT}/ws/live"


async def verify_websocket() -> dict:
    async with websockets.connect(WS_URL) as ws:
        raw = await asyncio.wait_for(ws.recv(), timeout=5.0)
        data = json.loads(raw)
        assert data["type"] == "INITIAL_STATE", f"Expected INITIAL_STATE, got {data.get('type')}"
        assert len(data["slots"]) == 6, "Expected 6 physical slots over WebSocket"
        await ws.send("ping")
        pong = json.loads(await asyncio.wait_for(ws.recv(), timeout=5.0))
        assert pong["type"] == "PONG"
        return {"ws_type": data["type"], "hub_id": data["hub"]["hub_id"], "slots_count": len(data["slots"])}


def run_verification() -> None:
    print("=" * 76)
    print("MechaNova SmartShelf v3.0 — Verificación Integral Automatizada (Paso 1)")
    print("=" * 76)

    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(PORT),
        ],
        cwd=str(BACKEND_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )

    try:
        # 1. Wait for FastAPI server readiness
        ready = False
        with httpx.Client(base_url=BASE_URL, timeout=30.0) as client:
            for _ in range(40):
                try:
                    r = client.get("/api/health")
                    if r.status_code == 200:
                        ready = True
                        health = r.json()
                        break
                except Exception:
                    time.sleep(0.25)

            if not ready:
                out = proc.stdout.read() if proc.stdout else ""
                raise RuntimeError(f"FastAPI failed to start on {BASE_URL}.\nLogs:\n{out}")

            print(f"[1/7] Servidor FastAPI activo y saludable: journal_mode={health['journal_mode']}, skus={health['seeded_skus']}")
            assert DB_PATH.exists() and DB_PATH.stat().st_size > 0, "smartshelf_v3.db no existe en disco"
            assert health["journal_mode"] == "wal", f"Se esperaba modo WAL, se obtuvo {health['journal_mode']}"
            assert health["seeded_skus"] == 32, f"Se esperaban 32 SKUs semilla (18 CNC + 14 COFFEE), hay {health['seeded_skus']}"

            # Verify 5 required tables directly on SQLite file
            conn = sqlite3.connect(str(DB_PATH))
            try:
                tables = {
                    row[0]
                    for row in conn.execute(
                        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
                    ).fetchall()
                }
                expected_tables = {"skus", "slots", "events", "power_snapshots", "whatsapp_alerts"}
                assert expected_tables.issubset(tables), f"Tablas faltantes: {expected_tables - tables}"
            finally:
                conn.close()
            print(f"      Tablas SQLite verificadas en disco: {sorted(expected_tables)}")

            # Clean deterministic reset before running test scenario
            r_reset = client.post("/api/action", json={"action": "reset"})
            assert r_reset.status_code == 200

            # 2. Live Read-Only SQL Inspector (SELECT + Injection/Write Rejection)
            r_sql = client.post(
                "/api/sql",
                json={
                    "query": (
                        "SELECT s.slot_id, k.code, k.name, k.unit_mass_g, s.cell_capacity_kg, "
                        "s.current_mass_g, s.state, s.led_color "
                        "FROM slots s JOIN skus k ON k.id = s.sku_id ORDER BY s.slot_id"
                    )
                },
            )
            assert r_sql.status_code == 200, r_sql.text
            sql_data = r_sql.json()
            assert sql_data["row_count"] == 6, f"Expected 6 slots in SELECT, got {sql_data['row_count']}"
            assert sql_data["rows"][0]["code"] == "CNC-A01"

            r_bad_sql = client.post("/api/sql", json={"query": "DROP TABLE skus;"})
            assert r_bad_sql.status_code == 400, "Read-only SQL inspector MUST block DROP TABLE!"
            print(
                f"[2/7] Inspector SQL (/api/sql) OK: SELECT real devolvió {sql_data['row_count']} slots "
                f"en {sql_data['elapsed_ms']} ms y bloqueó escritura con HTTP 400."
            )

            # 3. WebSocket /ws/live Verification
            ws_info = asyncio.run(verify_websocket())
            print(f"[3/7] WebSocket (/ws/live) OK: {ws_info}")

            # 4. Trigger Picking Event on Slot 1 (Inserto Carburo CNMG1204, qty=3)
            r_pick = client.post("/api/action", json={"action": "picking", "slot_id": 1, "qty": 3})
            assert r_pick.status_code == 200, r_pick.text
            pick_data = r_pick.json()
            assert pick_data["route"] == "COMMITTED", f"Expected COMMITTED, got {pick_data}"
            assert pick_data["delta_qty"] == -3
            assert pick_data["k_hat"] == 3
            assert pick_data["confidence"] >= 0.95
            assert pick_data["chi2"] <= 10.83
            slot1_after = next(s for s in pick_data["state"]["slots"] if s["slot_id"] == 1)
            assert slot1_after["stock_qty"] == 37, f"Expected stock_qty=37 after picking 3 from 40, got {slot1_after['stock_qty']}"
            print(
                f"[4/7] Evento Picking Discreto OK: uid={pick_data['event_uid']}, route={pick_data['route']}, "
                f"Δm={pick_data['delta_m_g']}g, Δqty={pick_data['delta_qty']}, P={pick_data['confidence']:.4f}, χ²={pick_data['chi2']:.3f}"
            )

            # 5. Trigger Blackout + Unmonitored Removal + Zero-Tare Power Restore
            r_bo_start = client.post("/api/action", json={"action": "blackout_start"})
            assert r_bo_start.status_code == 200, r_bo_start.text
            bo_start_data = r_bo_start.json()
            assert bo_start_data["snapshots_saved"] == 6
            assert all(s["state"] == "OFFLINE" and s["led_color"] == "OFF" for s in bo_start_data["state"]["slots"])

            # Operator removes 2 Carbide Drills from Slot 2 while power is out
            r_dark_pick = client.post("/api/action", json={"action": "picking", "slot_id": 2, "qty": 2})
            assert r_dark_pick.status_code == 200
            assert r_dark_pick.json()["status"] == "UNMONITORED_DURING_BLACKOUT"

            # Restore power: NEVER tare(), reconcile against snapshots!
            r_bo_restore = client.post("/api/action", json={"action": "blackout_restore"})
            assert r_bo_restore.status_code == 200, r_bo_restore.text
            bo_restore_data = r_bo_restore.json()
            rec_by_slot = {e["slot_id"]: e for e in bo_restore_data["reconciled_events"]}
            assert rec_by_slot[2]["route"] == "OFFLINE_DELTA", f"Slot 2 expected OFFLINE_DELTA, got {rec_by_slot[2]}"
            assert rec_by_slot[2]["delta_qty"] == -2
            assert rec_by_slot[1]["route"] == "POWER_RECONCILE"

            # Resolve the OFFLINE_DELTA event via /api/events/{event_uid}/resolve
            offline_uid = rec_by_slot[2]["event_uid"]
            r_resolve = client.post(
                f"/api/events/{offline_uid}/resolve",
                json={"notes": "Verificado por supervisor de turno Apodaca"},
            )
            assert r_resolve.status_code == 200
            assert r_resolve.json()["resolved"] is True
            print(
                f"[5/7] Ciclo de Apagón y Reconciliación sin Re-Tara OK: "
                f"6 snapshots WAL -> Slot 2 detectó OFFLINE_DELTA ({rec_by_slot[2]['delta_qty']} pzas, uid={offline_uid}) "
                f"y 5 slots confirmaron POWER_RECONCILE."
            )

            # 6. Context Switch (COFFEE_BULK) + Bulk Extraction + ERP CSV Export
            r_ctx = client.post("/api/context/COFFEE_BULK")
            assert r_ctx.status_code == 200
            assert r_ctx.json()["active_context"] == "COFFEE_BULK"
            r_bulk = client.post("/api/action", json={"action": "picking", "slot_id": 1, "grams": 37.0})
            assert r_bulk.status_code == 200
            assert r_bulk.json()["route"] == "COMMITTED"
            # Switch back to CNC_MRO as default operational view
            client.post("/api/context/CNC_MRO")

            r_csv = client.get("/api/export/csv")
            assert r_csv.status_code == 200
            assert "Inserto Carburo CNMG1204" in r_csv.text
            assert "Grano Etiopía Lavado" in r_csv.text
            print("[6/7] Cambio de contexto (COFFEE_BULK <-> CNC_MRO) y exportación CSV ERP OK.")

            # 7. Formal MIT/Q1 Experiments & Clopper-Pearson Test Vectors
            r_exp = client.post("/api/experiments/run")
            assert r_exp.status_code == 200, r_exp.text
            exp = r_exp.json()

            vec99 = exp["clopper_pearson_test_vectors"]["target_99_pct_zero_failures"]
            vec98 = exp["clopper_pearson_test_vectors"]["target_98_pct_zero_failures"]
            assert vec99["n_required"] == 299 and vec99["certified"] is True, f"Failed CP 99% vector: {vec99}"
            assert vec98["n_required"] == 149 and vec98["certified"] is True, f"Failed CP 98% vector: {vec98}"

            models = exp["experiment_4_benchmark_300"]["models"]
            e1 = models["E1_solo_masa"]
            e2 = models["E2_masa_tof"]
            e3 = models["E3_fusion_abstencion"]
            assert e3["committed_accuracy_pct"] >= e1["accuracy_pct"]
            assert e3["safe_operation_rate_pct"] >= 99.0

            print("[7/7] Experimentos MIT/Q1 y Vectores Clopper-Pearson VERIFICADOS:")
            print(
                f"      - Clopper-Pearson 99% (0 fallos, α=0.05): n={vec99['n_required']} "
                f"(LB@299={vec99['lower_bound_at_n']:.6f} >= 0.99, LB@298={vec99['lower_bound_at_n_minus_1']:.6f})"
            )
            print(
                f"      - Clopper-Pearson 98% (0 fallos, α=0.05): n={vec98['n_required']} "
                f"(LB@149={vec98['lower_bound_at_n']:.6f} >= 0.98, LB@148={vec98['lower_bound_at_n_minus_1']:.6f})"
            )
            print(
                f"      - Benchmark N=300: E1={e1['accuracy_pct']}% {e1['ci95_clopper_pearson_pct']} | "
                f"E2={e2['accuracy_pct']}% {e2['ci95_clopper_pearson_pct']} | "
                f"E3 Precisión Confirmada={e3['committed_accuracy_pct']}% {e3['committed_ci95_clopper_pearson_pct']} "
                f"(Operación Segura={e3['safe_operation_rate_pct']}%, Cobertura={e3['coverage_pct']}%)"
            )

    finally:
        print("\nDeteniendo servidor FastAPI de prueba de forma limpia...")
        proc.terminate()
        try:
            proc.wait(timeout=8.0)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=4.0)
        print(f"Servidor detenido limpio (exit_code={proc.returncode}).")


if __name__ == "__main__":
    run_verification()
