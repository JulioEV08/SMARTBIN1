import React, { useState } from 'react';
import { Calculator, CheckCircle2, Cpu, DollarSign, XCircle } from 'lucide-react';

interface BomLine {
  item: string;
  spec: string;
  qty: number;
  unitCostMxn: number;
}

const SMARTSHELF_6_BOM: BomLine[] = [
  {
    item: 'Celdas de Carga de Barra Aluminio',
    spec: '3 kg o 20 kg (puente Wheatstone compensado)',
    qty: 6,
    unitCostMxn: 85,
  },
  {
    item: 'Micro-PCB IP54 (<4 cm) + ADC NAU7802 24-bit',
    spec: 'Rechazo nativo 50/60 Hz + conector sellado JST (0 pogo-pins)',
    qty: 6,
    unitCostMxn: 55,
  },
  {
    item: 'Chasis Base Ultrabaja (<28 mm) + Topes TPU/ASA',
    spec: 'Lámina galvanizada/PC + guías libres de PLA/MDF',
    qty: 6,
    unitCostMxn: 45,
  },
  {
    item: 'Hub Frontal ESP32-WROOM (HUB-NL-01)',
    spec: 'Mux TCA9548A + Acelerómetro LIS3DH + TVS + Supercapacitor 5.5V',
    qty: 1,
    unitCostMxn: 315,
  },
  {
    item: 'Riel Auto-Nivelante DIN Aluminio (90 cm)',
    spec: 'Extrusión + tornillos niveladores + tira WS2812B + 6 botones IP67',
    qty: 1,
    unitCostMxn: 155,
  },
  {
    item: 'Eliminador Industrial Aislado 12V / 2A',
    spec: 'Fuente conmutada aislada + cableado bipolar bajante',
    qty: 1,
    unitCostMxn: 115,
  },
];

export const TabBomFrontiers: React.FC = () => {
  const [downtimeCostHr, setDowntimeCostHr] = useState<number>(5500);
  const [hoursSavedPerMonth, setHoursSavedPerMonth] = useState<number>(1.5);
  const [railsCount, setRailsCount] = useState<number>(1);
  const [includeOptionalTof, setIncludeOptionalTof] = useState<boolean>(false);

  const baseRailCostMxn = SMARTSHELF_6_BOM.reduce((acc, l) => acc + l.qty * l.unitCostMxn, 0); // $1,695 MXN
  const railCostWithOpt = baseRailCostMxn + (includeOptionalTof ? 6 * 95 : 0);
  const totalCapexMxn = railCostWithOpt * railsCount;
  const costPerClassASku = railCostWithOpt / 6;
  const effectiveCost18Skus = railCostWithOpt / 18; // 6 Class A + 12 Class B/C software

  const monthlySavingsMxn = downtimeCostHr * hoursSavedPerMonth;
  const dailySavingsMxn = monthlySavingsMxn / 30;
  const paybackDays = totalCapexMxn / Math.max(1, dailySavingsMxn);

  return (
    <div className="space-y-4 pb-6">
      {/* ================================================================= */}
      {/* 1. Tabla Interactiva de Costos BOM SmartShelf-6 ($1,695 MXN)      */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/85 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-emerald-400" />
              BOM Riel SmartShelf-6 (Diseño Frugal FrED Factory NL)
            </h3>
            <p className="text-[11px] text-slate-400">
              Costos estimados de componentes en volumen PyME Monterrey (sin gabinetes cerrados)
            </p>
          </div>
          <label className="flex items-center gap-1.5 text-[11px] text-purple-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeOptionalTof}
              onChange={(e) => setIncludeOptionalTof(e.target.checked)}
              className="accent-purple-500"
            />
            + Kit Experimental ToF (+$95/slot)
          </label>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-1.5 px-2.5">Subsistema / Componente</th>
                <th className="py-1.5 px-2 text-center">Cant.</th>
                <th className="py-1.5 px-2 text-right">Unitario</th>
                <th className="py-1.5 px-2.5 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {SMARTSHELF_6_BOM.map((row) => (
                <tr key={row.item} className="hover:bg-slate-900/50">
                  <td className="py-1.5 px-2.5">
                    <div className="font-semibold text-slate-200">{row.item}</div>
                    <div className="text-[10px] text-slate-400">{row.spec}</div>
                  </td>
                  <td className="py-1.5 px-2 text-center font-mono text-slate-300">{row.qty}</td>
                  <td className="py-1.5 px-2 text-right font-mono text-slate-300">
                    ${row.unitCostMxn}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-mono font-bold text-emerald-300">
                    ${(row.qty * row.unitCostMxn).toLocaleString()} MXN
                  </td>
                </tr>
              ))}
              {includeOptionalTof && (
                <tr className="bg-purple-950/25">
                  <td className="py-1.5 px-2.5">
                    <div className="font-semibold text-purple-200">
                      Módulo Experimental VL53L0X ToF (Opcional Paper MIT)
                    </div>
                    <div className="text-[10px] text-purple-300/80">
                      Sensor láser superior con rutina de auto-diagnóstico óptico
                    </div>
                  </td>
                  <td className="py-1.5 px-2 text-center font-mono text-purple-200">6</td>
                  <td className="py-1.5 px-2 text-right font-mono text-purple-200">$95</td>
                  <td className="py-1.5 px-2.5 text-right font-mono font-bold text-purple-300">
                    $570 MXN
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot className="bg-slate-900/95 border-t border-slate-700 font-mono">
              <tr>
                <td colSpan={3} className="py-2 px-2.5 font-bold text-slate-200">
                  TOTAL RIEL SMARTSHELF-6 (6 Posiciones Clase A)
                </td>
                <td className="py-2 px-2.5 text-right text-sm font-bold text-emerald-400">
                  ${railCostWithOpt.toLocaleString()} MXN
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs font-mono">
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-2">
            <span className="text-[10px] text-slate-400 block">Costo por Posición Clase A</span>
            <span className="text-sm font-bold text-cyan-300">
              ~${Math.round(costPerClassASku)} MXN / SKU
            </span>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-2">
            <span className="text-[10px] text-slate-400 block">Costo Efectivo (18 SKUs A+B+C)</span>
            <span className="text-sm font-bold text-emerald-300">
              ~${Math.round(effectiveCost18Skus)} MXN / SKU
            </span>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. Calculadora Interactiva de Payback (Días)                      */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-cyan-500/35 bg-slate-900/85 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
            <Calculator className="w-4 h-4" />
            Calculadora Interactiva de Retorno de Inversión (Payback)
          </h3>
          <span className="text-[10px] font-mono text-slate-400">vs Vending $220,000+ MXN</span>
        </div>

        <div className="space-y-2.5 text-xs">
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-slate-300">Costo por hora de paro CNC / línea del cliente:</span>
              <span className="font-mono font-bold text-amber-300">
                ${downtimeCostHr.toLocaleString()} MXN/hr
              </span>
            </div>
            <input
              type="range"
              min={1000}
              max={20000}
              step={500}
              value={downtimeCostHr}
              onChange={(e) => setDowntimeCostHr(Number(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300">Paros evitados / mes:</span>
                <span className="font-mono text-cyan-300">{hoursSavedPerMonth.toFixed(1)} h</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={8}
                step={0.5}
                value={hoursSavedPerMonth}
                onChange={(e) => setHoursSavedPerMonth(Number(e.target.value))}
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300">Rieles SmartShelf-6:</span>
                <span className="font-mono text-emerald-300">{railsCount} riel(es)</span>
              </div>
              <input
                type="range"
                min={1}
                max={8}
                step={1}
                value={railsCount}
                onChange={(e) => setRailsCount(Number(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-1 font-mono">
          <div className="rounded-lg bg-slate-950 border border-slate-800 p-2">
            <div className="text-[10px] text-slate-400">CAPEX Total</div>
            <div className="text-sm font-bold text-slate-100">
              ${totalCapexMxn.toLocaleString()}
            </div>
          </div>
          <div className="rounded-lg bg-slate-950 border border-slate-800 p-2">
            <div className="text-[10px] text-slate-400">Ahorro Mensual</div>
            <div className="text-sm font-bold text-amber-300">
              ${monthlySavingsMxn.toLocaleString()}
            </div>
          </div>
          <div className="rounded-lg bg-emerald-950/50 border border-emerald-500/50 p-2">
            <div className="text-[10px] text-emerald-300">Payback Estimado</div>
            <div className="text-base font-bold text-emerald-300">
              {paybackDays.toFixed(1)} días
            </div>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 3. Matriz SÍ / NO de Fronteras Honestas de Aplicabilidad          */}
      {/* ================================================================= */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/85 p-3 space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
          <Cpu className="w-4 h-4 text-sky-400" />
          Matriz SÍ / NO — Fronteras Físicas y Honestas de Aplicabilidad
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px]">
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/20 p-2.5 space-y-1.5">
            <div className="font-bold text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              SÍ APLICA (Dominio Nominal Validado)
            </div>
            <ul className="space-y-1 text-slate-300 list-disc pl-4">
              <li>
                <b>MRO Discreto ≥ 5 g</b> con CV ≤ 3.5% (insertos carburo, brocas, válvulas, baleros, sensores M12, sellos).
              </li>
              <li>
                <b>Granel Seco / Hermético</b> con extracciones ≥ 3 g (café en grano, matcha, proteína, resinas plásticas).
              </li>
              <li>
                <b>Naves PyME (12–42 °C)</b> con cortes eléctricos CFE (snapshot WAL sin re-tara) y vibración intermitente filtrada por LIS3DH.
              </li>
              <li>
                <b>Cultura Grab-and-Go</b> sin llaves ni puertas que detengan máquinas de $5,500/hr.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-red-500/40 bg-red-950/20 p-2.5 space-y-1.5">
            <div className="font-bold text-red-300 flex items-center gap-1.5">
              <XCircle className="w-4 h-4 shrink-0" />
              NO APLICA (Frontera Física Honesta)
            </div>
            <ul className="space-y-1 text-slate-300 list-disc pl-4">
              <li>
                <b>Micro-piezas sub-gramo (&lt; 1.5 g)</b> como SMD 0402 o rondanas M1.6 (SNR térmico comparable a la pieza; usar Clase C software).
              </li>
              <li>
                <b>Gavetas revueltas multi-SKU</b> en un mismo plato de pesaje (viola identificabilidad gravimétrica 1-SKU/slot).
              </li>
              <li>
                <b>Solventes volátiles abiertos</b> con evaporación rápida continua &gt; 2 g/min.
              </li>
              <li>
                <b>Custodia antirrobo de alta seguridad</b> ante sabotaje deliberado por sustitución de peso equivalente.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
