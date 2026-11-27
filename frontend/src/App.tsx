import { useEffect } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Camera,
  Coffee,
  Cpu,
  Database,
  Eye,
  Factory,
  FlaskConical,
  Layers,
  Power,
  RefreshCw,
  Sparkles,
  Tag,
  Thermometer,
  Wifi,
} from 'lucide-react';
import { SmartShelfCanvas } from './three/SmartShelfCanvas';
import { useSmartShelfStore } from './store/useSmartShelfStore';
import { CameraPreset, RightTabId } from './types/smartshelf';
import { StressScenariosDock } from './components/StressScenariosDock';
import { TabOperacionPareto } from './components/tabs/TabOperacionPareto';
import { TabSqliteLive } from './components/tabs/TabSqliteLive';
import { TabSignalsBayesian } from './components/tabs/TabSignalsBayesian';
import { TabMitLab } from './components/tabs/TabMitLab';
import { TabBomFrontiers } from './components/tabs/TabBomFrontiers';

export default function App() {
  const {
    shelf,
    activeTab,
    cameraPreset,
    explodeFactor,
    xrayMode,
    showBomLabels,
    showTofModule,
    setActiveTab,
    setCameraPreset,
    setExplodeFactor,
    setXrayMode,
    setShowBomLabels,
    setShowTofModule,
    fetchInitialState,
    connectWebSocket,
    switchContext,
    dispatchAction,
  } = useSmartShelfStore();

  useEffect(() => {
    fetchInitialState();
    const disconnect = connectWebSocket();
    return disconnect;
  }, [fetchInitialState, connectWebSocket]);

  const isCnc = shelf.active_context === 'CNC_MRO';

  // Derive Hub & Network Live Badges
  const hubStateLabel = !shelf.hub.power_mains_ok
    ? 'APAGÓN'
    : shelf.hub.hub_crashed
      ? 'DEGRADADO'
      : 'ONLINE';

  const hubStateBadgeStyle = !shelf.hub.power_mains_ok
    ? 'bg-red-950/80 border-red-500/60 text-red-300'
    : shelf.hub.hub_crashed
      ? 'bg-amber-950/80 border-amber-500/60 text-amber-300'
      : 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300';

  const networkLabel = shelf.hub.hub_crashed ? 'ESP-NOW Contingencia' : 'Wi-Fi / MQTT';

  const cameraButtons: { id: CameraPreset; label: string }[] = [
    { id: 'WORKSHOP', label: 'Taller Completo' },
    { id: 'RAIL_FRONT', label: 'Riel SmartShelf-6' },
    { id: 'CUTAWAY_ADC', label: 'Corte Mecánico (NAU7802)' },
    { id: 'HUB_DETAIL', label: 'Detalle Hub Frontal' },
  ];

  const rightTabs: { id: RightTabId; label: string; icon: typeof Activity; badge?: number }[] = [
    {
      id: 'OPERACION',
      label: 'Operación y Pareto ABC',
      icon: BarChart3,
      badge: shelf.unresolved_events.length || undefined,
    },
    { id: 'SQLITE', label: 'Base de Datos SQLite (En Vivo)', icon: Database },
    { id: 'SENALES', label: 'Señales y Bayesiano', icon: Activity },
    { id: 'MIT_LAB', label: 'Laboratorio MIT', icon: FlaskConical },
    { id: 'BOM_FRONTERAS', label: 'Arquitectura y BOM', icon: Cpu },
  ];

  return (
    <div className="h-screen w-screen overflow-hidden bg-slate-950 text-slate-100 flex flex-col select-none">
      {/* ================================================================= */}
      {/* 1. MANDATORY FIXED HONESTY TOP BANNER                             */}
      {/* ================================================================= */}
      <div className="shrink-0 bg-amber-950/90 border-b border-amber-500/40 px-4 py-1.5 text-center text-[11px] sm:text-xs font-medium text-amber-200 tracking-wide z-30">
        MechaNova SmartShelf v3.0 — Gemelo Digital Ciberfísico | Simulación con parámetros supuestos (no resultados experimentales) · Diseño mecánico conceptual
      </div>

      {/* ================================================================= */}
      {/* 2. LIVE INDUSTRIAL HEADER                                         */}
      {/* ================================================================= */}
      <header className="shrink-0 border-b border-slate-800 bg-slate-900/95 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5 z-20">
        {/* Context Switcher */}
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg bg-slate-950 p-0.5 border border-slate-800">
            <button
              onClick={() => switchContext('CNC_MRO')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition ${
                isCnc ? 'bg-sky-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Factory className="w-3.5 h-3.5" />
              Taller CNC / MRO
            </button>
            <button
              onClick={() => switchContext('COFFEE_BULK')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition ${
                !isCnc ? 'bg-amber-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Coffee className="w-3.5 h-3.5" />
              Barra de Café Granel
            </button>
          </div>
        </div>

        {/* Live Telemetry Indicators: Network, Hub State, Monterrey Temp, Reset */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Network Mode Pill (Click toggles Contingency / Degraded test) */}
          <button
            onClick={() => dispatchAction({ action: 'hub_crash_toggle' })}
            title="Clic para conmutar prueba de contingencia ESP-NOW / caída de Hub >60s"
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] transition ${
              shelf.hub.hub_crashed
                ? 'bg-amber-950/70 border-amber-500/50 text-amber-200'
                : 'bg-slate-950 border-slate-800 text-cyan-300 hover:border-slate-700'
            }`}
          >
            <Wifi className="w-3.5 h-3.5" />
            {networkLabel}
          </button>

          {/* Hub Status Badge: ONLINE / APAGÓN / DEGRADADO */}
          <div
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold ${hubStateBadgeStyle}`}
          >
            <span className="h-2 w-2 rounded-full bg-current animate-pulse" />
            HUB: {hubStateLabel}
          </div>

          {/* Monterrey Warehouse Temperature Control (12 - 42 °C) */}
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1">
            <Thermometer className="w-3.5 h-3.5 text-orange-400" />
            <span className="font-mono text-[11px] text-slate-200 whitespace-nowrap">
              Bodega MTY: <b>{shelf.hub.temp_c.toFixed(0)} °C</b>
            </span>
            <input
              type="range"
              min={12}
              max={42}
              step={1}
              value={Math.round(shelf.hub.temp_c)}
              onChange={(e) =>
                dispatchAction({ action: 'temp_c', temp_c: Number(e.target.value) })
              }
              className="w-20 accent-orange-500 cursor-pointer"
              title="Ajustar temperatura de bodega Monterrey (12–42 °C)"
            />
          </div>

          {/* Reset DB & Simulation Button */}
          <button
            onClick={() => dispatchAction({ action: 'reset' })}
            className="flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-100 transition"
          >
            <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
            Reiniciar BD y Simulación
          </button>
        </div>
      </header>

      {/* ================================================================= */}
      {/* 3. MAIN WORKSPACE: 55% 3D VISOR (LEFT) + 45% TECH TABS (RIGHT)    */}
      {/* ================================================================= */}
      <div className="flex-1 flex min-h-0">
        {/* =============================================================== */}
        {/* LEFT 55%: Interactive 3D Cyber-Physical Viewport                */}
        {/* =============================================================== */}
        <section className="w-[55%] h-full relative border-r border-slate-800 bg-slate-950 flex flex-col">
          <div className="flex-1 relative min-h-0">
            <SmartShelfCanvas />

            {/* Top-Left Camera Presets */}
            <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1 rounded-xl border border-slate-800/90 bg-slate-950/85 p-1.5 backdrop-blur-md shadow-xl">
              <span className="px-1.5 text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                <Camera className="w-3.5 h-3.5 text-cyan-400" />
              </span>
              {cameraButtons.map((btn) => (
                <button
                  key={btn.id}
                  onClick={() => setCameraPreset(btn.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-medium transition ${
                    cameraPreset === btn.id
                      ? 'bg-cyan-600 text-white shadow'
                      : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {/* Live Alert Overlays in 3D (Blackout / Vibration / Degraded) */}
            <div className="absolute top-14 left-2.5 flex flex-col gap-1.5 pointer-events-none">
              {!shelf.hub.power_mains_ok && (
                <div className="flex items-center gap-2 rounded-lg border border-sky-500/60 bg-sky-950/90 px-3 py-1.5 text-[11px] text-sky-200 shadow-lg backdrop-blur">
                  <Power className="w-4 h-4 text-sky-400 animate-pulse" />
                  <span>
                    <b>APAGÓN CFE:</b> Supercapacitor guardó `POWER_LOSS_SNAPSHOT` en SQLite WAL (jamás hace `tare()`).
                  </span>
                </div>
              )}
              {shelf.hub.vibration_frozen && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-500/60 bg-amber-950/90 px-3 py-1.5 text-[11px] text-amber-200 shadow-lg backdrop-blur">
                  <AlertTriangle className="w-4 h-4 text-amber-400 animate-bounce" />
                  <span>
                    <b>LIS3DH &gt; 0.08g:</b> Vibración de compresor ({shelf.hub.vibration_rms_g.toFixed(3)}g) — disparos congelados.
                  </span>
                </div>
              )}
            </div>

            {/* Bottom 3D Inspection Overlay: Exploded Slider + X-Ray + BOM + ToF */}
            <div className="absolute bottom-2.5 left-2.5 right-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-950/88 px-3 py-2 backdrop-blur-md shadow-xl">
              <div className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">
                  Explotada <b className="font-mono text-cyan-300">{Math.round(explodeFactor * 100)}%</b>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(explodeFactor * 100)}
                  onChange={(e) => setExplodeFactor(Number(e.target.value) / 100)}
                  className="w-24 accent-cyan-500 cursor-pointer"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setXrayMode(!xrayMode)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                    xrayMode
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  Rayos X
                </button>
                <button
                  onClick={() => setShowBomLabels(!showBomLabels)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                    showBomLabels
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  <Tag className="w-3 h-3" />
                  BOM 3D
                </button>
                <button
                  onClick={() => setShowTofModule(!showTofModule)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                    showTofModule
                      ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  Paper MIT ToF
                </button>
              </div>
            </div>
          </div>

          {/* ============================================================= */}
          {/* Live Cyber-Physical Stress Scenarios Dock (10 1-Click Cases)  */}
          {/* ============================================================= */}
          <StressScenariosDock />
        </section>

        {/* =============================================================== */}
        {/* RIGHT 45%: 5-Tab Technical & Experimental Workstation           */}
        {/* =============================================================== */}
        <aside className="w-[45%] h-full bg-slate-950 flex flex-col min-w-0">
          {/* 5-Tab Navigation Bar */}
          <nav className="shrink-0 border-b border-slate-800 bg-slate-900/90 px-2 pt-2 flex gap-1 overflow-x-auto">
            {rightTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex items-center gap-1.5 px-3 py-2 rounded-t-lg text-xs font-semibold whitespace-nowrap border-t border-x transition ${
                    isActive
                      ? 'bg-slate-950 border-slate-700 text-cyan-300 -mb-px pb-[9px]'
                      : 'bg-slate-900/40 border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span className="ml-0.5 rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-slate-950">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Active Tab Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-3.5">
            {activeTab === 'OPERACION' && <TabOperacionPareto />}
            {activeTab === 'SQLITE' && <TabSqliteLive />}
            {activeTab === 'SENALES' && <TabSignalsBayesian />}
            {activeTab === 'MIT_LAB' && <TabMitLab />}
            {activeTab === 'BOM_FRONTERAS' && <TabBomFrontiers />}
          </div>
        </aside>
      </div>
    </div>
  );
}
