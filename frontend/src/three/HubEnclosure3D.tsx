import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface HubEnclosure3DProps {
  explodeFactor: number;
  xrayMode: boolean;
  vibrationFrozen: boolean;
  powerMainsOk: boolean;
  supercapFlashUntil: number;
  hubOnline: boolean;
  onSelectHub?: () => void;
}

/**
 * Front-mounted ESP32 Hub ('HUB-NL-01') positioned OUTSIDE the rack's steel Faraday cage
 * on the front apron of the central shelf (1 unit = 10 cm).
 * Reveals internal PCB: ESP32-WROOM + antenna, TCA9548A mux, LIS3DH accelerometer,
 * TVS protection diodes, and EDLC Supercapacitor during X-Ray or Exploded View.
 */
export const HubEnclosure3D: React.FC<HubEnclosure3DProps> = ({
  explodeFactor,
  xrayMode,
  vibrationFrozen,
  powerMainsOk,
  supercapFlashUntil,
  hubOnline,
  onSelectHub,
}) => {
  const lis3dhMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const supercapMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const supercapHaloRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const now = performance.now();

    // LIS3DH blinks bright yellow when filtering structural rack vibration (> 0.08g RMS)
    if (lis3dhMatRef.current) {
      if (vibrationFrozen) {
        const blink = Math.sin(t * 16) > 0 ? 2.6 : 0.35;
        lis3dhMatRef.current.emissive.set('#facc15');
        lis3dhMatRef.current.emissiveIntensity = blink;
        lis3dhMatRef.current.color.set('#fde047');
      } else {
        lis3dhMatRef.current.emissive.set('#000000');
        lis3dhMatRef.current.emissiveIntensity = 0;
        lis3dhMatRef.current.color.set('#1e293b');
      }
    }

    // Supercapacitor glows cyan/orange when riding through a blackout & saving POWER_LOSS_SNAPSHOT
    const supercapActive = !powerMainsOk || now < supercapFlashUntil;
    if (supercapMatRef.current) {
      if (supercapActive) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 10);
        supercapMatRef.current.emissive.set(pulse > 0.5 ? '#38bdf8' : '#fb923c');
        supercapMatRef.current.emissiveIntensity = 1.6 + pulse * 1.8;
      } else {
        supercapMatRef.current.emissive.set('#0284c7');
        supercapMatRef.current.emissiveIntensity = 0.18;
      }
    }

    if (supercapHaloRef.current) {
      supercapHaloRef.current.visible = supercapActive;
      if (supercapActive) {
        const s = 1.0 + 0.35 * Math.sin(t * 10);
        supercapHaloRef.current.scale.set(s, s, s);
      }
    }
  });

  const lidOffsetZ = explodeFactor * 0.72;
  const shellTransparent = xrayMode || explodeFactor > 0.05 || !powerMainsOk;
  const shellOpacity = xrayMode ? 0.2 : !powerMainsOk ? 0.35 : Math.max(0.3, 1 - explodeFactor * 0.65);

  return (
    <group
      position={[0, 8.38, 2.52]}
      onClick={(e) => {
        e.stopPropagation();
        onSelectHub?.();
      }}
    >
      {/* Stainless Mounting Bracket Extending Out of Faraday Cage */}
      <mesh position={[0, 0.24, -0.22]}>
        <boxGeometry args={[1.9, 0.1, 0.28]} />
        <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.3} />
      </mesh>

      {/* Rear Sealed Aluminum/PC Backplate */}
      <mesh position={[0, 0, -0.18]} castShadow>
        <boxGeometry args={[1.85, 0.68, 0.08]} />
        <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.4} />
      </mesh>

      {/* ================================================================= */}
      {/* Internal 4-Layer Industrial Carrier PCB                           */}
      {/* ================================================================= */}
      <group position={[0, 0, -0.08]}>
        {/* Green/Teal FR4 Solder-Mask PCB */}
        <mesh>
          <boxGeometry args={[1.66, 0.54, 0.04]} />
          <meshStandardMaterial color="#065f46" roughness={0.45} metalness={0.2} />
        </mesh>

        {/* 1. ESP32-WROOM-32E RF Shield + PCB Gold Meander Antenna */}
        <group position={[-0.48, 0.04, 0.04]}>
          <mesh>
            <boxGeometry args={[0.42, 0.32, 0.06]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
          </mesh>
          {/* Exposed Wi-Fi / BLE Antenna Section at Top */}
          <mesh position={[0, 0.2, -0.01]}>
            <boxGeometry args={[0.42, 0.1, 0.025]} />
            <meshStandardMaterial color="#111827" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.2, 0.008]}>
            <boxGeometry args={[0.32, 0.05, 0.008]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.95} roughness={0.18} />
          </mesh>
        </group>

        {/* 2. TCA9548A 8-Channel I2C Multiplexer IC */}
        <group position={[0.02, 0.08, 0.035]}>
          <mesh>
            <boxGeometry args={[0.24, 0.16, 0.035]} />
            <meshStandardMaterial color="#0f172a" roughness={0.35} />
          </mesh>
        </group>

        {/* 3. LIS3DH 3-Axis MEMS Accelerometer (Blinks Yellow on Vibration!) */}
        <group position={[0.02, -0.14, 0.04]}>
          <mesh>
            <boxGeometry args={[0.16, 0.16, 0.045]} />
            <meshStandardMaterial ref={lis3dhMatRef} color="#1e293b" roughness={0.3} />
          </mesh>
        </group>

        {/* 4. TVS Transient Protection Diodes (SMBJ15CA) */}
        {[-0.08, 0.04].map((dy, idx) => (
          <mesh key={idx} position={[0.34, dy, 0.035]}>
            <boxGeometry args={[0.12, 0.07, 0.035]} />
            <meshStandardMaterial color="#18181b" metalness={0.3} roughness={0.4} />
          </mesh>
        ))}

        {/* 5. EDLC Supercapacitor 5.5V (Glows Blue/Orange on Blackout Snapshot!) */}
        <group position={[0.6, 0.0, 0.09]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.15, 0.15, 0.22, 20]} />
            <meshStandardMaterial
              ref={supercapMatRef}
              color="#0284c7"
              metalness={0.45}
              roughness={0.25}
            />
          </mesh>
          {/* Polarity Stripe & Top Aluminum Cross-Vent */}
          <mesh position={[0, 0, 0.112]}>
            <circleGeometry args={[0.12, 18]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
          </mesh>
          {/* Energy Pulse Halo during Blackout */}
          <mesh ref={supercapHaloRef} visible={false}>
            <sphereGeometry args={[0.26, 16, 16]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.28} />
          </mesh>
        </group>
      </group>

      {/* ================================================================= */}
      {/* Outer Sealed IP54 Polycarbonate Front Cover (Slides on Explode)   */}
      {/* ================================================================= */}
      <group position={[0, 0, 0.08 + lidOffsetZ]}>
        <mesh castShadow>
          <boxGeometry args={[1.86, 0.68, 0.24]} />
          <meshPhysicalMaterial
            color="#1e293b"
            roughness={0.28}
            metalness={0.15}
            transparent={shellTransparent}
            opacity={shellOpacity}
            depthWrite={!shellTransparent}
          />
        </mesh>
        {/* Front Status Heartbeat Pill */}
        <mesh position={[-0.68, 0.18, 0.125]}>
          <boxGeometry args={[0.26, 0.07, 0.02]} />
          <meshStandardMaterial
            color={hubOnline ? '#10b981' : powerMainsOk ? '#f59e0b' : '#38bdf8'}
            emissive={hubOnline ? '#10b981' : powerMainsOk ? '#f59e0b' : '#38bdf8'}
            emissiveIntensity={1.6}
          />
        </mesh>
        {/* Bottom Sealed Cable Glands */}
        {[-0.5, 0, 0.5].map((gx, idx) => (
          <mesh key={idx} position={[gx, -0.38, -0.02]}>
            <cylinderGeometry args={[0.065, 0.075, 0.12, 12]} />
            <meshStandardMaterial color="#0f172a" roughness={0.6} />
          </mesh>
        ))}
      </group>
    </group>
  );
};
