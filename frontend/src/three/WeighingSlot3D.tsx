import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import * as THREE from 'three';
import { LedColor, SlotState } from '../types/smartshelf';
import { useSmartShelfStore } from '../store/useSmartShelfStore';

interface WeighingSlot3DProps {
  slot: SlotState;
  slotX: number;
  selected: boolean;
  explodeFactor: number;
  xrayMode: boolean;
  showTofModule: boolean;
  onSelect: (slotId: number) => void;
  onReturnModeButton: (slotId: number) => void;
}

const LED_HEX_MAP: Record<LedColor, { base: string; emissive: string; intensity: number }> = {
  GREEN: { base: '#10b981', emissive: '#10b981', intensity: 2.1 },
  BLUE: { base: '#3b82f6', emissive: '#3b82f6', intensity: 2.4 },
  AMBER: { base: '#f59e0b', emissive: '#f59e0b', intensity: 2.2 },
  RED: { base: '#ef4444', emissive: '#ef4444', intensity: 2.5 },
  OFF: { base: '#1e293b', emissive: '#000000', intensity: 0 },
};

const BULK_MATERIAL_STYLE: Record<string, { color: string; roughness: number }> = {
  'COF-A01': { color: '#3b2214', roughness: 0.78 }, // Ethiopian Roasted Coffee Beans
  'COF-A02': { color: '#589b2b', roughness: 0.92 }, // Uji Ceremonial Matcha
  'COF-A03': { color: '#f3efe0', roughness: 0.88 }, // Whey Protein Isolate
  'COF-A04': { color: '#4c2c1e', roughness: 0.9 },  // Organic Cacao Powder
  'COF-A05': { color: '#dbb47c', roughness: 0.72 }, // Sliced Toasted Almonds
};

export const WeighingSlot3D: React.FC<WeighingSlot3DProps> = ({
  slot,
  slotX,
  selected,
  explodeFactor,
  xrayMode,
  showTofModule,
  onSelect,
  onReturnModeButton,
}) => {
  const isCnc = slot.context === 'CNC_MRO';
  const isHeavy20kg = slot.cell_capacity_kg === 20;
  const binGroupRef = useRef<THREE.Group>(null);
  const progressRef = useRef<number>(slot.state === 'BIN_REMOVED' ? 1 : 0);

  // Compute lateral workbench target coordinates relative to this slot's local origin (slotX, 8.92, 0.05)
  const workbenchLocalTarget = useMemo(() => {
    const col = (slot.slot_id - 1) % 2;
    const row = Math.floor((slot.slot_id - 1) / 2);
    const worldTargetX = -8.45 + col * 1.35;
    const worldTargetY = 8.23;
    const worldTargetZ = -0.75 + row * 1.15;
    return new THREE.Vector3(worldTargetX - slotX, worldTargetY - 8.92, worldTargetZ - 0.05);
  }, [slot.slot_id, slotX]);

  // Smooth 60 FPS parabolic trajectory for BIN_REMOVED <-> Rack return
  useFrame((_, delta) => {
    if (!binGroupRef.current) return;
    const targetP = slot.state === 'BIN_REMOVED' ? 1 : 0;
    progressRef.current = THREE.MathUtils.damp(progressRef.current, targetP, 4.2, delta);
    const p = progressRef.current;

    // Home position on top of passive weighing platter (+ explode lift)
    const homeY = 0.26 + explodeFactor * 1.35;
    const curX = THREE.MathUtils.lerp(0, workbenchLocalTarget.x, p);
    const baseLinearY = THREE.MathUtils.lerp(homeY, workbenchLocalTarget.y, p);
    const arcLiftY = Math.sin(p * Math.PI) * 1.85;
    const forwardClearanceZ = Math.sin(p * Math.PI) * 2.35;
    const curZ = THREE.MathUtils.lerp(0, workbenchLocalTarget.z, p) + forwardClearanceZ;

    binGroupRef.current.position.set(curX, baseLinearY + arcLiftY, curZ);
    binGroupRef.current.rotation.y = Math.sin(p * Math.PI) * 0.25;
  });

  const ledCfg = LED_HEX_MAP[slot.led_color] ?? LED_HEX_MAP.OFF;
  const platterExplodeY = explodeFactor * 0.58;
  const cellExplodeY = explodeFactor * 0.22;

  const handAnim = useSmartShelfStore((s) => s.handAnim);
  const isReturnBtnLit =
    slot.return_mode_armed ||
    Boolean(handAnim && handAnim.slotId === slot.slot_id && handAnim.kind === 'RETURN_MODE');

  // Dynamic fill fraction & discrete visible part counts (uses physical mass during blackout!)
  const discreteCount = useMemo(() => {
    if (slot.mode === 'BULK') return 0;
    const physicalQty =
      slot.state === 'OFFLINE' && slot.unit_mass_g > 0
        ? Math.max(0, Math.round((slot.current_mass_g - slot.tare_g) / slot.unit_mass_g))
        : slot.stock_qty;
    return Math.max(0, Math.min(36, Math.round(physicalQty)));
  }, [slot.mode, slot.stock_qty, slot.state, slot.current_mass_g, slot.tare_g, slot.unit_mass_g]);

  const bulkFillRatio = useMemo(() => {
    const maxCapG = isHeavy20kg ? 5000 : 1400;
    const physicalGrams =
      slot.state === 'OFFLINE' ? Math.max(0, slot.current_mass_g - slot.tare_g) : slot.stock_grams;
    return Math.max(0.02, Math.min(0.94, physicalGrams / maxCapG));
  }, [slot.stock_grams, slot.state, slot.current_mass_g, slot.tare_g, isHeavy20kg]);

  // VL53L0X ToF Laser Beam Color by Transmittance Self-Diagnostic
  const tofColor =
    slot.tof_transmittance_pct >= 80
      ? '#22d3ee'
      : slot.tof_transmittance_pct >= 65
        ? '#f59e0b'
        : '#ef4444';

  return (
    <group
      position={[slotX, 8.92, 0.05]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(slot.slot_id);
      }}
    >
      {/* ================================================================= */}
      {/* 1. SUB-PLATTER HARDWARE (< 28 mm Ultra-Low Base Internals)        */}
      {/*    Load Cell (3kg / 20kg) + Overload Stop + IP54 NAU7802 + JST    */}
      {/* ================================================================= */}
      <group position={[0, cellExplodeY, 0]}>
        {/* Lower Base Sub-Frame Bolted to DIN Rail */}
        <mesh position={[0, 0.025, 0]}>
          <boxGeometry args={[1.34, 0.04, 3.35]} />
          <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.35} />
        </mesh>

        {/* Machined Aluminum Strain-Gauge Bar Load Cell (3 kg sleek vs 20 kg heavy bar) */}
        <group position={[0, 0.11, 0]}>
          <mesh castShadow>
            <boxGeometry args={[isHeavy20kg ? 0.28 : 0.18, isHeavy20kg ? 0.14 : 0.11, 2.25]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.88} roughness={0.2} />
          </mesh>
          {/* Dual Binocular Strain Flexure Cutouts */}
          {[-0.22, 0.22].map((fz, i) => (
            <mesh key={i} position={[0, 0, fz]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.036, 0.036, isHeavy20kg ? 0.29 : 0.19, 14]} />
              <meshBasicMaterial color="#0f172a" />
            </mesh>
          ))}
          {/* White RTV Silicone Protected Wheatstone Strain Gauge Patch */}
          <mesh position={[0, isHeavy20kg ? 0.075 : 0.06, 0]}>
            <boxGeometry args={[0.14, 0.012, 0.52]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.85} />
          </mesh>
        </group>

        {/* Brass Mechanical Overload Stop Screw under Live Front End */}
        <group position={[0, 0.055, 1.05]}>
          <mesh>
            <cylinderGeometry args={[0.065, 0.065, 0.07, 14]} />
            <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
          </mesh>
        </group>

        {/* IP54 Sealed Micro-PCB (< 4 cm from Load Cell!) with NAU7802 24-bit ADC */}
        <group position={[0.38, 0.08, 0.18]}>
          {/* Potted IP54 Conformal-Coated Micro-PCB */}
          <mesh>
            <boxGeometry args={[0.34, 0.035, 0.46]} />
            <meshStandardMaterial color="#047857" roughness={0.3} metalness={0.25} />
          </mesh>
          {/* NAU7802 24-bit Sigma-Delta ADC IC */}
          <mesh position={[0, 0.028, 0]}>
            <boxGeometry args={[0.16, 0.025, 0.2]} />
            <meshStandardMaterial color="#090d16" roughness={0.35} />
          </mesh>
          {/* Short Shielded Analog Leads (< 4 cm) from Strain Gauge to NAU7802 */}
          <mesh position={[-0.19, 0.01, -0.06]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.014, 0.014, 0.18, 8]} />
            <meshStandardMaterial color="#ef4444" />
          </mesh>
        </group>

        {/* Sealed Polarized 4-Pin JST Connector into DIN Rail Trunk (Zero Pogo-Pins!) */}
        <group position={[0.38, 0.065, -0.25]}>
          <mesh>
            <boxGeometry args={[0.16, 0.07, 0.14]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.4} />
          </mesh>
          <mesh position={[-0.18, -0.01, -0.1]} rotation={[0, 0.5, Math.PI / 2]}>
            <cylinderGeometry args={[0.018, 0.018, 0.36, 8]} />
            <meshStandardMaterial color="#0f172a" roughness={0.6} />
          </mesh>
        </group>
      </group>

      {/* ================================================================= */}
      {/* 2. TOP PASSIVE WEIGHING PLATTER (< 28 mm Total Height)            */}
      {/*    Galvanized / PC Chassis + TPU/ASA Stops + WS2812B + Button     */}
      {/* ================================================================= */}
      <group position={[0, 0.2 + platterExplodeY, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.38, 0.06, 3.45]} />
          <meshPhysicalMaterial
            color={selected ? '#94a3b8' : '#64748b'}
            metalness={0.62}
            roughness={0.32}
            transparent={xrayMode}
            opacity={xrayMode ? 0.24 : 1.0}
            depthWrite={!xrayMode}
          />
          {selected && <Edges scale={1.01} threshold={15} color="#22d3ee" />}
        </mesh>

        {/* 4 Corner Molded TPU/ASA Centering Stops (100% Free of PLA/MDF!) */}
        {[
          [-0.61, -1.62],
          [0.61, -1.62],
          [-0.61, 1.62],
          [0.61, 1.62],
        ].map(([cx, cz], idx) => (
          <mesh key={idx} position={[cx, 0.065, cz]} castShadow>
            <boxGeometry args={[0.14, 0.08, 0.18]} />
            <meshStandardMaterial color="#0891b2" roughness={0.65} />
          </mesh>
        ))}

        {/* Front Angled Bezel with Emissive WS2812B LED Strip & Sealed Tactile Button */}
        <group position={[0, -0.02, 1.78]} rotation={[-0.35, 0, 0]}>
          <mesh>
            <boxGeometry args={[1.36, 0.14, 0.08]} />
            <meshStandardMaterial color="#0f172a" roughness={0.45} metalness={0.3} />
          </mesh>
          {/* WS2812B Diffused RGB Segment */}
          <mesh position={[-0.14, 0, 0.046]}>
            <boxGeometry args={[0.88, 0.065, 0.02]} />
            <meshStandardMaterial
              color={ledCfg.base}
              emissive={ledCfg.emissive}
              emissiveIntensity={ledCfg.intensity}
              roughness={0.2}
            />
          </mesh>
          {/* Sealed IP67 Tactile Return-Mode Button (Zero Buzzers!) */}
          <mesh
            position={[0.48, 0, 0.05]}
            rotation={[Math.PI / 2, 0, 0]}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(slot.slot_id);
              onReturnModeButton(slot.slot_id);
            }}
          >
            <cylinderGeometry args={[0.055, 0.06, 0.035, 16]} />
            <meshStandardMaterial
              color={isReturnBtnLit ? '#38bdf8' : '#334155'}
              emissive={isReturnBtnLit ? '#0284c7' : '#000000'}
              emissiveIntensity={isReturnBtnLit ? 1.8 : 0}
              roughness={0.4}
            />
          </mesh>
        </group>
      </group>

      {/* ================================================================= */}
      {/* 3. DECOUPLED CONTAINER & DYNAMIC REAL-TIME SKU CONTENTS           */}
      {/* ================================================================= */}
      <group ref={binGroupRef} position={[0, 0.26, 0]}>
        {isCnc ? (
          <CncIndustrialBin slot={slot} discreteCount={discreteCount} selected={selected} xrayMode={xrayMode} />
        ) : slot.mode === 'BULK' ? (
          <CoffeeAcrylicCanister slot={slot} fillRatio={bulkFillRatio} selected={selected} />
        ) : (
          <CompostableCupCaddy slot={slot} selected={selected} />
        )}
      </group>

      {/* ================================================================= */}
      {/* 4. OPTIONAL EXPERIMENTAL VL53L0X ToF LASER MODULE (Upper Shelf)   */}
      {/* ================================================================= */}
      {showTofModule && (
        <group position={[0, 5.66, 0.05]}>
          {/* Compact VL53L0X Breakout Pod Mounted Under Upper Shelf */}
          <mesh castShadow>
            <boxGeometry args={[0.38, 0.08, 0.28]} />
            <meshStandardMaterial color="#4c1d95" roughness={0.4} metalness={0.3} />
          </mesh>
          {/* Dual Optical TX/RX Window */}
          <mesh position={[0, -0.045, 0]}>
            <boxGeometry args={[0.18, 0.02, 0.1]} />
            <meshStandardMaterial
              color={tofColor}
              emissive={tofColor}
              emissiveIntensity={1.6}
            />
          </mesh>
          {/* Narrow Laser FoV Cone Reaching Down Into Bin */}
          {slot.tof_enabled && (
            <mesh position={[0, -2.25, 0]}>
              <coneGeometry args={[0.42, 4.4, 20, 1, true]} />
              <meshBasicMaterial
                color={tofColor}
                transparent
                opacity={slot.tof_transmittance_pct < 65 ? 0.24 : 0.13}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          )}
        </group>
      )}
    </group>
  );
};

// =============================================================================
// Sub-Components for Realistic Decoupled Bins & Dynamic Procedural Contents
// =============================================================================

const CncIndustrialBin: React.FC<{
  slot: SlotState;
  discreteCount: number;
  selected: boolean;
  xrayMode: boolean;
}> = ({ slot, discreteCount, selected, xrayMode }) => {
  const binColor = selected ? '#1d4ed8' : '#1e3a8a';
  const wallMatProps = {
    color: binColor,
    roughness: 0.42,
    metalness: 0.08,
    transparent: xrayMode,
    opacity: xrayMode ? 0.32 : 1.0,
  };

  return (
    <group>
      {/* Washable Polypropylene Open-Front Industrial Picking Bin */}
      {/* Floor */}
      <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.24, 0.08, 3.12]} />
        <meshStandardMaterial {...wallMatProps} />
      </mesh>
      {/* Left, Right & Back Walls */}
      <mesh position={[-0.59, 0.68, 0]} castShadow>
        <boxGeometry args={[0.06, 1.28, 3.12]} />
        <meshStandardMaterial {...wallMatProps} />
      </mesh>
      <mesh position={[0.59, 0.68, 0]} castShadow>
        <boxGeometry args={[0.06, 1.28, 3.12]} />
        <meshStandardMaterial {...wallMatProps} />
      </mesh>
      <mesh position={[0, 0.68, -1.53]} castShadow>
        <boxGeometry args={[1.24, 1.28, 0.06]} />
        <meshStandardMaterial {...wallMatProps} />
      </mesh>
      {/* Lowered Ergonomic Picker Front Lip + White Label Card */}
      <mesh position={[0, 0.34, 1.53]} castShadow>
        <boxGeometry args={[1.24, 0.6, 0.06]} />
        <meshStandardMaterial {...wallMatProps} />
      </mesh>
      <mesh position={[0, 0.35, 1.565]}>
        <planeGeometry args={[0.86, 0.32]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.5} />
      </mesh>

      {selected && (
        <mesh position={[0, 0.68, 0]}>
          <boxGeometry args={[1.28, 1.32, 3.16]} />
          <meshBasicMaterial color="#22d3ee" wireframe transparent opacity={0.35} />
        </mesh>
      )}

      {/* Dynamic SKU Parts Inside Bin */}
      <group position={[0, 0.12, -0.1]}>
        {Array.from({ length: discreteCount }).map((_, idx) => {
          const col = idx % 3;
          const row = Math.floor(idx / 3) % 4;
          const layer = Math.floor(idx / 12);
          const px = (col - 1) * 0.32;
          const pz = (row - 1.5) * 0.62;
          const py = layer * 0.22 + 0.08;

          switch (slot.sku_code) {
            case 'CNC-A01': // Rhomboid Golden TiN Carbide Insert CNMG1204
              return (
                <mesh key={idx} position={[px, py, pz]} rotation={[0, Math.PI / 4, 0]} castShadow>
                  <boxGeometry args={[0.2, 0.07, 0.2]} />
                  <meshStandardMaterial color="#eab308" metalness={0.88} roughness={0.22} />
                </mesh>
              );
            case 'CNC-A02': // 1/2" Tungsten Carbide Drill Bit
              return (
                <mesh
                  key={idx}
                  position={[px, py + 0.03, (row - 1.5) * 0.45]}
                  rotation={[Math.PI / 2, 0, 0]}
                  castShadow
                >
                  <cylinderGeometry args={[0.055, 0.055, 0.72, 10]} />
                  <meshStandardMaterial color="#94a3b8" metalness={0.92} roughness={0.18} />
                </mesh>
              );
            case 'CNC-A03': // 1/4" Pneumatic Valve Body + Brass Port
              return (
                <group key={idx} position={[px, py + 0.05, pz]}>
                  <mesh castShadow>
                    <boxGeometry args={[0.24, 0.18, 0.34]} />
                    <meshStandardMaterial color="#0284c7" metalness={0.65} roughness={0.3} />
                  </mesh>
                  <mesh position={[0, 0.11, 0]}>
                    <cylinderGeometry args={[0.05, 0.05, 0.08, 10]} />
                    <meshStandardMaterial color="#f59e0b" metalness={0.85} roughness={0.25} />
                  </mesh>
                </group>
              );
            case 'CNC-A04': // 6204-2RS Ball Bearing with Black Seal
              return (
                <mesh key={idx} position={[px, py + 0.02, pz]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <torusGeometry args={[0.11, 0.045, 10, 18]} />
                  <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
                </mesh>
              );
            case 'CNC-A05': // M12 Cylindrical Inductive Sensor (Nickel + Orange Tip)
              return (
                <group key={idx} position={[px, py + 0.04, pz]} rotation={[Math.PI / 2, 0, 0]}>
                  <mesh castShadow>
                    <cylinderGeometry args={[0.065, 0.065, 0.44, 12]} />
                    <meshStandardMaterial color="#e2e8f0" metalness={0.88} roughness={0.22} />
                  </mesh>
                  <mesh position={[0, 0.24, 0]}>
                    <cylinderGeometry args={[0.062, 0.062, 0.06, 12]} />
                    <meshStandardMaterial color="#f97316" roughness={0.4} />
                  </mesh>
                </group>
              );
            default: // CNC-A06 Viton Hydraulic O-Ring Seal
              return (
                <mesh key={idx} position={[px, py, pz]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <torusGeometry args={[0.1, 0.028, 10, 18]} />
                  <meshStandardMaterial color="#18181b" roughness={0.65} />
                </mesh>
              );
          }
        })}
      </group>
    </group>
  );
};

const CoffeeAcrylicCanister: React.FC<{
  slot: SlotState;
  fillRatio: number;
  selected: boolean;
}> = ({ slot, fillRatio, selected }) => {
  const matStyle = BULK_MATERIAL_STYLE[slot.sku_code] ?? { color: '#6b442a', roughness: 0.8 };
  const canisterH = 2.45;
  const fillH = Math.max(0.08, (canisterH - 0.24) * fillRatio);

  return (
    <group>
      {/* Clear Washable Acrylic Hermetic Canister Body */}
      <mesh position={[0, canisterH / 2, 0]} castShadow>
        <boxGeometry args={[1.22, canisterH, 2.85]} />
        <meshPhysicalMaterial
          color="#f8fafc"
          roughness={0.08}
          metalness={0.02}
          transmission={0.72}
          transparent
          opacity={0.32}
          depthWrite={false}
        />
        <Edges scale={1.0} threshold={15} color={selected ? '#22d3ee' : '#94a3b8'} />
      </mesh>

      {/* Dynamic Continuous Bulk Volume Inside Canister */}
      <mesh position={[0, 0.06 + fillH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.14, fillH, 2.76]} />
        <meshStandardMaterial color={matStyle.color} roughness={matStyle.roughness} />
      </mesh>

      {/* Hermetic Gasketed Top Lid + Stainless Latch Handle */}
      <group position={[0, canisterH + 0.06, 0]}>
        <mesh castShadow>
          <boxGeometry args={[1.26, 0.12, 2.9]} />
          <meshStandardMaterial color="#1c1917" roughness={0.45} />
        </mesh>
        {/* Silicone Hermetic Ring */}
        <mesh position={[0, -0.06, 0]}>
          <boxGeometry args={[1.19, 0.04, 2.82]} />
          <meshStandardMaterial color="#e7e5e4" roughness={0.7} />
        </mesh>
        {/* Top Flip-Lock Handle */}
        <mesh position={[0, 0.1, 0]}>
          <boxGeometry args={[0.38, 0.08, 0.9]} />
          <meshStandardMaterial color="#d6d3d1" metalness={0.8} roughness={0.25} />
        </mesh>
      </group>
    </group>
  );
};

const CompostableCupCaddy: React.FC<{ slot: SlotState; selected: boolean }> = ({ slot, selected }) => {
  const visibleCups = Math.max(1, Math.min(18, Math.round(slot.stock_qty / 6)));

  return (
    <group>
      {/* Matte Black Caddy Base */}
      <mesh position={[0, 0.18, 0]} castShadow>
        <boxGeometry args={[1.22, 0.36, 2.85]} />
        <meshStandardMaterial color="#1c1917" roughness={0.5} />
        {selected && <Edges scale={1.01} color="#22d3ee" />}
      </mesh>
      {/* Front & Rear Nested Stacks of 12oz Kraft Compostable Cups */}
      {[-0.68, 0.68].map((sz, sIdx) => (
        <group key={sIdx} position={[0, 0.35, sz]}>
          {Array.from({ length: visibleCups }).map((_, cIdx) => (
            <group key={cIdx} position={[0, cIdx * 0.11, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.42, 0.31, 0.48, 20]} />
                <meshStandardMaterial color="#c29b6c" roughness={0.82} />
              </mesh>
              {/* White Rolled Rim */}
              <mesh position={[0, 0.24, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.42, 0.022, 8, 20]} />
                <meshStandardMaterial color="#f5f5f4" roughness={0.5} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  );
};
