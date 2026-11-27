import React, { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useSmartShelfStore } from '../store/useSmartShelfStore';
import { CameraPreset } from '../types/smartshelf';
import { EnvironmentScene, RackStructure3D } from './EnvironmentScene';
import { HubEnclosure3D } from './HubEnclosure3D';
import { WeighingSlot3D } from './WeighingSlot3D';
import { ArticulatedHand3D } from './ArticulatedHand3D';

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  WORKSHOP: {
    pos: [0.6, 13.8, 17.5],
    target: [-0.2, 8.2, 0.0],
  },
  RAIL_FRONT: {
    pos: [0.0, 10.9, 8.2],
    target: [0.0, 9.25, 0.2],
  },
  CUTAWAY_ADC: {
    pos: [-2.2, 10.2, 4.4],
    target: [-2.25, 9.05, 0.25],
  },
  HUB_DETAIL: {
    pos: [0.45, 8.85, 4.65],
    target: [0.0, 8.38, 2.48],
  },
};

const CameraRig: React.FC<{ preset: CameraPreset; selectedSlotId: number }> = ({
  preset,
  selectedSlotId,
}) => {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const transitioningRef = useRef<boolean>(false);
  const desiredPosRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.WORKSHOP.pos));
  const desiredTargetRef = useRef(new THREE.Vector3(...CAMERA_PRESETS.WORKSHOP.target));

  useEffect(() => {
    const cfg = CAMERA_PRESETS[preset];
    if (preset === 'CUTAWAY_ADC') {
      const slotX = -3.75 + (selectedSlotId - 1) * 1.5;
      desiredPosRef.current.set(slotX + 0.65, 10.25, 4.35);
      desiredTargetRef.current.set(slotX, 9.05, 0.25);
    } else {
      desiredPosRef.current.set(...cfg.pos);
      desiredTargetRef.current.set(...cfg.target);
    }
    transitioningRef.current = true;
  }, [preset, selectedSlotId]);

  useFrame((_, delta) => {
    if (!transitioningRef.current || !controlsRef.current) return;
    camera.position.lerp(desiredPosRef.current, Math.min(1, delta * 5.2));
    controlsRef.current.target.lerp(desiredTargetRef.current, Math.min(1, delta * 5.2));
    controlsRef.current.update();

    if (
      camera.position.distanceTo(desiredPosRef.current) < 0.06 &&
      controlsRef.current.target.distanceTo(desiredTargetRef.current) < 0.06
    ) {
      transitioningRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      minDistance={1.8}
      maxDistance={34}
      maxPolarAngle={Math.PI / 2 - 0.03}
      onStart={() => {
        transitioningRef.current = false;
      }}
    />
  );
};

const RackAssemblyWithPhysics: React.FC = () => {
  const shelf = useSmartShelfStore((s) => s.shelf);
  const selectedSlotId = useSmartShelfStore((s) => s.selectedSlotId);
  const explodeFactor = useSmartShelfStore((s) => s.explodeFactor);
  const xrayMode = useSmartShelfStore((s) => s.xrayMode);
  const showBomLabels = useSmartShelfStore((s) => s.showBomLabels);
  const showTofModule = useSmartShelfStore((s) => s.showTofModule);
  const handAnim = useSmartShelfStore((s) => s.handAnim);
  const supercapFlashUntil = useSmartShelfStore((s) => s.supercapFlashUntil);
  const setSelectedSlotId = useSmartShelfStore((s) => s.setSelectedSlotId);
  const setCameraPreset = useSmartShelfStore((s) => s.setCameraPreset);
  const dispatchAction = useSmartShelfStore((s) => s.dispatchAction);

  const rackShakeRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!rackShakeRef.current) return;
    const t = clock.getElapsedTime();

    // Subtle structural shake on the rack when 29 Hz compressor vibration > 0.08g RMS
    if (shelf.hub.compressor_on) {
      rackShakeRef.current.position.x = Math.sin(t * 175) * 0.016;
      rackShakeRef.current.position.y = Math.cos(t * 145) * 0.009;
    } else {
      rackShakeRef.current.position.x = THREE.MathUtils.lerp(rackShakeRef.current.position.x, 0, 0.2);
      rackShakeRef.current.position.y = THREE.MathUtils.lerp(rackShakeRef.current.position.y, 0, 0.2);
    }

    // Subtle elastic rack deflection during operator NOOP_LEAN
    if (handAnim && handAnim.kind === 'LEAN') {
      const elapsed = performance.now() - handAnim.startedAt;
      if (elapsed >= 0 && elapsed <= handAnim.durationMs) {
        const leanFactor = Math.sin((elapsed / handAnim.durationMs) * Math.PI);
        rackShakeRef.current.rotation.x = leanFactor * 0.008;
      } else {
        rackShakeRef.current.rotation.x = 0;
      }
    } else {
      rackShakeRef.current.rotation.x = THREE.MathUtils.lerp(rackShakeRef.current.rotation.x, 0, 0.15);
    }
  });

  const activeSlotX = -3.75 + (selectedSlotId - 1) * 1.5;

  return (
    <group ref={rackShakeRef}>
      <RackStructure3D context={shelf.active_context} powerMainsOk={shelf.hub.power_mains_ok} />

      {/* Front-Mounted Hub ESP32 ('HUB-NL-01') Outside Faraday Cage */}
      <HubEnclosure3D
        explodeFactor={explodeFactor}
        xrayMode={xrayMode}
        vibrationFrozen={shelf.hub.vibration_frozen}
        powerMainsOk={shelf.hub.power_mains_ok}
        supercapFlashUntil={supercapFlashUntil}
        hubOnline={shelf.hub.online}
        onSelectHub={() => setCameraPreset('HUB_DETAIL')}
      />

      {/* 6 Passive Ultra-Low Weighing Slots along 90 cm DIN Rail */}
      {shelf.slots.map((slot) => {
        const sx = -3.75 + (slot.slot_id - 1) * 1.5;
        return (
          <WeighingSlot3D
            key={slot.slot_id}
            slot={slot}
            slotX={sx}
            selected={slot.slot_id === selectedSlotId}
            explodeFactor={explodeFactor}
            xrayMode={xrayMode}
            showTofModule={showTofModule}
            onSelect={(id) => setSelectedSlotId(id)}
            onReturnModeButton={(id) => dispatchAction({ action: 'return_mode', slot_id: id, qty: 1 })}
          />
        );
      })}

      {/* Articulated Operator Hand Animation */}
      <ArticulatedHand3D handAnim={handAnim} />

      {/* ================================================================= */}
      {/* Technical Callouts with Frugal FrED Factory BOM Costs (MXN)       */}
      {/* ================================================================= */}
      {showBomLabels && (
        <group>
          <Html position={[0, 7.82, 2.85]} center distanceFactor={14}>
            <div className="pointer-events-none whitespace-nowrap rounded-md border border-cyan-500/60 bg-slate-950/90 px-2.5 py-1 text-[11px] text-cyan-100 shadow-lg backdrop-blur">
              <span className="font-bold text-cyan-300">Hub ESP32-WROOM + TCA9548A + LIS3DH + Supercap</span>
              <span className="ml-1.5 rounded bg-cyan-900/70 px-1.5 py-0.5 font-mono text-emerald-300">
                $315 MXN
              </span>
            </div>
          </Html>

          <Html position={[activeSlotX, 9.28 + explodeFactor * 0.55, 1.9]} center distanceFactor={13}>
            <div className="pointer-events-none whitespace-nowrap rounded-md border border-emerald-500/60 bg-slate-950/90 px-2.5 py-1 text-[11px] text-slate-100 shadow-lg backdrop-blur">
              <span className="font-bold text-emerald-300">
                Celda Barra ($85) + Micro-PCB NAU7802 IP54 &lt;4cm + JST ($55)
              </span>
              <span className="ml-1.5 rounded bg-emerald-900/70 px-1.5 py-0.5 font-mono text-emerald-300">
                $140 MXN / slot
              </span>
            </div>
          </Html>

          <Html position={[activeSlotX, 9.85 + explodeFactor * 0.9, -1.35]} center distanceFactor={14}>
            <div className="pointer-events-none whitespace-nowrap rounded-md border border-sky-500/50 bg-slate-950/90 px-2 py-0.5 text-[10px] text-sky-200 shadow-md">
              Chasis &lt;28mm + Topes <b>TPU / ASA</b> (Sin PLA/MDF) ·{' '}
              <span className="font-mono text-emerald-300">$45 MXN / slot</span>
            </div>
          </Html>

          <Html position={[-3.9, 8.95, -1.85]} center distanceFactor={15}>
            <div className="pointer-events-none whitespace-nowrap rounded-md border border-slate-600 bg-slate-950/90 px-2.5 py-1 text-[11px] text-slate-200 shadow-lg">
              Riel DIN Aluminio 90cm + WS2812B + Botones ·{' '}
              <span className="font-mono text-emerald-300">$155 MXN (Riel Total: $1,695 MXN)</span>
            </div>
          </Html>

          <Html position={[5.05, 2.25, 2.1]} center distanceFactor={16}>
            <div className="pointer-events-none whitespace-nowrap rounded-md border border-amber-500/50 bg-slate-950/90 px-2 py-0.5 text-[10px] text-amber-200 shadow-md">
              Eliminador Industrial Aislado 12V/2A · <span className="font-mono text-emerald-300">$115 MXN</span>
            </div>
          </Html>

          {showTofModule && (
            <Html position={[activeSlotX, 14.3, 0.8]} center distanceFactor={14}>
              <div className="pointer-events-none whitespace-nowrap rounded-md border border-purple-500/60 bg-slate-950/90 px-2.5 py-1 text-[11px] text-purple-200 shadow-lg">
                Puerto Experimental Paper MIT <b>VL53L0X ToF</b> ·{' '}
                <span className="font-mono text-amber-300">+$95 MXN opc.</span>
              </div>
            </Html>
          )}
        </group>
      )}
    </group>
  );
};

export const SmartShelfCanvas: React.FC = () => {
  const shelf = useSmartShelfStore((s) => s.shelf);
  const cameraPreset = useSmartShelfStore((s) => s.cameraPreset);
  const selectedSlotId = useSmartShelfStore((s) => s.selectedSlotId);

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [0.6, 13.8, 17.5], fov: 42, near: 0.2, far: 95 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <CameraRig preset={cameraPreset} selectedSlotId={selectedSlotId} />
      <EnvironmentScene
        context={shelf.active_context}
        powerMainsOk={shelf.hub.power_mains_ok}
        compressorOn={shelf.hub.compressor_on}
      />
      <RackAssemblyWithPhysics />
    </Canvas>
  );
};
