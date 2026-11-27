import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ShelfContext } from '../types/smartshelf';
import {
  getBrushedMetalTexture,
  getCafeFloorTexture,
  getCncFloorTexture,
  getWalnutWoodTexture,
} from './proceduralTextures';

interface EnvironmentSceneProps {
  context: ShelfContext;
  powerMainsOk: boolean;
  compressorOn: boolean;
}

export const EnvironmentScene: React.FC<EnvironmentSceneProps> = ({
  context,
  powerMainsOk,
  compressorOn,
}) => {
  const isCnc = context === 'CNC_MRO';

  const cncFloorTex = useMemo(() => getCncFloorTexture(), []);
  const cafeFloorTex = useMemo(() => getCafeFloorTexture(), []);
  const walnutTex = useMemo(() => getWalnutWoodTexture(), []);
  const metalTex = useMemo(() => getBrushedMetalTexture(), []);

  const compressorBodyRef = useRef<THREE.Group>(null);
  const wave1Ref = useRef<THREE.Mesh>(null);
  const wave2Ref = useRef<THREE.Mesh>(null);
  const wave3Ref = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (compressorBodyRef.current) {
      if (compressorOn) {
        // ~29 Hz reciprocating industrial compressor oscillation
        compressorBodyRef.current.position.x = Math.sin(t * 182) * 0.032;
        compressorBodyRef.current.position.y = Math.abs(Math.cos(t * 182)) * 0.022;
        compressorBodyRef.current.rotation.z = Math.sin(t * 91) * 0.008;
      } else {
        compressorBodyRef.current.position.set(0, 0, 0);
        compressorBodyRef.current.rotation.set(0, 0, 0);
      }
    }

    const waves = [wave1Ref.current, wave2Ref.current, wave3Ref.current];
    waves.forEach((mesh, idx) => {
      if (!mesh) return;
      if (!compressorOn) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      const phase = (t * 1.35 + idx * 0.33) % 1;
      const scale = 1.0 + phase * 5.2;
      mesh.scale.set(scale, scale, 1);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - phase) * 0.48;
    });
  });

  // Blackout lighting factors (nave industrial dims to emergency penumbra)
  const ambientIntensity = powerMainsOk ? (isCnc ? 0.55 : 0.62) : 0.09;
  const keyIntensity = powerMainsOk ? (isCnc ? 1.45 : 1.3) : 0.14;
  const keyColor = powerMainsOk ? (isCnc ? '#e2f1ff' : '#ffd9a8') : '#3b5278';

  return (
    <group>
      {/* Atmosphere & Background */}
      <color attach="background" args={[powerMainsOk ? (isCnc ? '#0b1017' : '#16100c') : '#04070d']} />
      <fog attach="fog" args={[powerMainsOk ? (isCnc ? '#0b1017' : '#16100c') : '#04070d', 24, 58]} />

      {/* PBR Scene Illumination */}
      <ambientLight intensity={ambientIntensity} color={isCnc ? '#cbd5e1' : '#fde68a'} />
      <directionalLight
        position={[7, 22, 11]}
        intensity={keyIntensity}
        color={keyColor}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={2}
        shadow-camera-far={45}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={20}
        shadow-camera-bottom={-4}
        shadow-bias={-0.0004}
      />
      <pointLight
        position={[-7, 15, 6]}
        intensity={powerMainsOk ? (isCnc ? 0.55 : 0.75) : 0.06}
        color={isCnc ? '#bae6fd' : '#fbbf24'}
        distance={32}
      />

      {/* ================================================================= */}
      {/* Textured Floor Plane (y = 0)                                      */}
      {/* ================================================================= */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[52, 42]} />
        <meshStandardMaterial
          map={isCnc ? cncFloorTex : cafeFloorTex}
          roughness={isCnc ? 0.68 : 0.52}
          metalness={isCnc ? 0.12 : 0.06}
        />
      </mesh>

      {/* Industrial Safety Walkway Stripe (CNC MRO Mode) */}
      {isCnc && (
        <group position={[0, 0.006, 4.1]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[26, 0.18]} />
            <meshStandardMaterial color="#eab308" roughness={0.5} />
          </mesh>
        </group>
      )}

      {/* ================================================================= */}
      {/* Back Architecture: Industrial Nave (CNC) vs Specialty Bar (Cafe)  */}
      {/* ================================================================= */}
      {isCnc ? (
        <group>
          {/* Back Industrial Corrugated / Concrete Wall */}
          <mesh position={[0, 11, -6.5]} receiveShadow>
            <boxGeometry args={[38, 22, 0.3]} />
            <meshStandardMaterial color="#131a24" roughness={0.85} metalness={0.2} />
          </mesh>
          {/* Nave Steel H-Columns */}
          {[-12, 0, 12].map((cx) => (
            <mesh key={cx} position={[cx, 11, -6.1]} castShadow>
              <boxGeometry args={[0.55, 22, 0.55]} />
              <meshStandardMaterial color="#273445" roughness={0.5} metalness={0.65} />
            </mesh>
          ))}
          {/* Overhead Cool-White Industrial LED High-Bay Fixtures */}
          {[-5.5, 5.5].map((lx) => (
            <group key={lx} position={[lx, 19.6, 0]}>
              <mesh>
                <boxGeometry args={[3.4, 0.18, 1.1]} />
                <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
              </mesh>
              <mesh position={[0, -0.1, 0]}>
                <planeGeometry args={[3.1, 0.9]} />
                <meshStandardMaterial
                  color={powerMainsOk ? '#f0f9ff' : '#1e293b'}
                  emissive={powerMainsOk ? '#bae6fd' : '#000000'}
                  emissiveIntensity={powerMainsOk ? 1.8 : 0}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          ))}
        </group>
      ) : (
        <group>
          {/* Specialty Coffee Bar Back Wall + Acoustic Walnut Slat Panel */}
          <mesh position={[0, 11, -6.2]} receiveShadow>
            <boxGeometry args={[34, 22, 0.3]} />
            <meshStandardMaterial color="#1c1512" roughness={0.85} />
          </mesh>
          {Array.from({ length: 29 }).map((_, idx) => (
            <mesh key={idx} position={[-11.2 + idx * 0.8, 10.5, -5.95]}>
              <boxGeometry args={[0.32, 19, 0.18]} />
              <meshStandardMaterial map={walnutTex} roughness={0.55} />
            </mesh>
          ))}
          {/* Warm Brass Pendant Lamps */}
          {[-3.6, 0, 3.6].map((px) => (
            <group key={px} position={[px, 18.4, 0.6]}>
              <mesh position={[0, 1.5, 0]}>
                <cylinderGeometry args={[0.025, 0.025, 3.0, 8]} />
                <meshStandardMaterial color="#18181b" />
              </mesh>
              <mesh castShadow>
                <coneGeometry args={[0.68, 0.75, 24, 1, true]} />
                <meshStandardMaterial color="#18181b" metalness={0.6} roughness={0.35} side={THREE.DoubleSide} />
              </mesh>
              <mesh position={[0, -0.18, 0]}>
                <sphereGeometry args={[0.22, 16, 16]} />
                <meshStandardMaterial
                  color={powerMainsOk ? '#fef3c7' : '#27272a'}
                  emissive={powerMainsOk ? '#f59e0b' : '#000000'}
                  emissiveIntensity={powerMainsOk ? 2.1 : 0}
                />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* ================================================================= */}
      {/* Lateral Workbench / Prep Table (Destination for BIN_REMOVED)      */}
      {/* x = -7.8, top surface at y = 8.20 (82 cm height)                  */}
      {/* ================================================================= */}
      <group position={[-7.8, 0, 0.4]}>
        {/* Tabletop */}
        <mesh position={[0, 8.08, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.6, 0.24, 4.0]} />
          <meshStandardMaterial
            map={isCnc ? metalTex : walnutTex}
            color={isCnc ? '#64748b' : '#8b5a36'}
            roughness={0.5}
            metalness={isCnc ? 0.45 : 0.08}
          />
        </mesh>
        {/* 4 Legs */}
        {[
          [-1.65, -1.8],
          [1.65, -1.8],
          [-1.65, 1.8],
          [1.65, 1.8],
        ].map(([lx, lz], idx) => (
          <mesh key={idx} position={[lx, 4.0, lz]} castShadow>
            <boxGeometry args={[0.18, 8.0, 0.18]} />
            <meshStandardMaterial color={isCnc ? '#334155' : '#18181b'} metalness={0.7} roughness={0.4} />
          </mesh>
        ))}
        {/* Subtle ESD / Rubber Mat on Workbench */}
        <mesh position={[0, 8.21, 0]} receiveShadow>
          <boxGeometry args={[3.1, 0.02, 3.5]} />
          <meshStandardMaterial color={isCnc ? '#0f4c5c' : '#292524'} roughness={0.75} />
        </mesh>
      </group>

      {/* ================================================================= */}
      {/* Lateral Industrial Air Compressor (x = +7.9, z = -0.3)            */}
      {/* Vibrates visually + emits floor shockwaves when compressorOn=true */}
      {/* ================================================================= */}
      <group position={[7.9, 0, -0.3]}>
        {/* Floor Shockwave Rings */}
        <mesh ref={wave1Ref} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} visible={false}>
          <ringGeometry args={[0.85, 0.98, 40]} />
          <meshBasicMaterial color="#f59e0b" transparent opacity={0.4} side={THREE.DoubleSide} />
        </mesh>
        <mesh ref={wave2Ref} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} visible={false}>
          <ringGeometry args={[0.85, 0.98, 40]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.3} side={THREE.DoubleSide} />
        </mesh>
        <mesh ref={wave3Ref} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} visible={false}>
          <ringGeometry args={[0.85, 0.98, 40]} />
          <meshBasicMaterial color="#ef4444" transparent opacity={0.25} side={THREE.DoubleSide} />
        </mesh>

        {/* Rubber Anti-Vibration Feet */}
        {[
          [-1.1, -0.6],
          [1.1, -0.6],
          [-1.1, 0.6],
          [1.1, 0.6],
        ].map(([fx, fz], i) => (
          <mesh key={i} position={[fx, 0.35, fz]} castShadow>
            <cylinderGeometry args={[0.16, 0.2, 0.7, 14]} />
            <meshStandardMaterial color="#18181b" roughness={0.85} />
          </mesh>
        ))}

        {/* Oscillating Tank + Twin Piston Head + Motor */}
        <group ref={compressorBodyRef}>
          {/* Horizontal 200L Receiver Tank */}
          <mesh position={[0, 1.85, 0]} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
            <cylinderGeometry args={[1.15, 1.15, 3.4, 28]} />
            <meshStandardMaterial
              color={isCnc ? '#1d4ed8' : '#27272a'}
              metalness={0.45}
              roughness={0.35}
            />
          </mesh>
          {/* End Caps */}
          {[-1.7, 1.7].map((ex, idx) => (
            <mesh key={idx} position={[ex, 1.85, 0]} castShadow>
              <sphereGeometry args={[1.15, 24, 16]} />
              <meshStandardMaterial
                color={isCnc ? '#1d4ed8' : '#27272a'}
                metalness={0.45}
                roughness={0.35}
              />
            </mesh>
          ))}
          {/* Mounting Saddle Plate */}
          <mesh position={[0, 3.05, 0]} castShadow>
            <boxGeometry args={[2.5, 0.14, 1.2]} />
            <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.4} />
          </mesh>
          {/* Electric Motor */}
          <mesh position={[-0.65, 3.7, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.52, 0.52, 1.1, 20]} />
            <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
          </mesh>
          {/* Cast-Iron Twin Reciprocating V-Pump */}
          <mesh position={[0.65, 3.85, -0.18]} rotation={[0.25, 0, 0]} castShadow>
            <boxGeometry args={[0.62, 1.1, 0.58]} />
            <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.35} />
          </mesh>
          <mesh position={[0.65, 3.85, 0.25]} rotation={[-0.25, 0, 0]} castShadow>
            <boxGeometry args={[0.62, 1.1, 0.58]} />
            <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.35} />
          </mesh>
          {/* Belt Guard Cage */}
          <mesh position={[0, 3.75, -0.68]} castShadow>
            <boxGeometry args={[2.1, 1.05, 0.16]} />
            <meshStandardMaterial
              color={compressorOn ? '#f59e0b' : '#0f172a'}
              emissive={compressorOn ? '#d97706' : '#000000'}
              emissiveIntensity={compressorOn ? 0.35 : 0}
              metalness={0.5}
              roughness={0.45}
            />
          </mesh>
          {/* Pressure Manometer Dial */}
          <mesh position={[-1.1, 3.45, 0.55]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.24, 0.24, 0.1, 18]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.2} />
          </mesh>
        </group>
      </group>

      {/* ================================================================= */}
      {/* Isolated Industrial 12V / 2A Power Adapter Brick (Floor/Post PSU) */}
      {/* ================================================================= */}
      <group position={[5.05, 1.35, 1.95]}>
        <mesh castShadow>
          <boxGeometry args={[0.52, 1.15, 0.68]} />
          <meshStandardMaterial color="#111827" roughness={0.45} metalness={0.25} />
        </mesh>
        {/* PSU Status LED */}
        <mesh position={[0.27, 0.32, 0]}>
          <sphereGeometry args={[0.045, 12, 12]} />
          <meshStandardMaterial
            color={powerMainsOk ? '#22c55e' : '#1e293b'}
            emissive={powerMainsOk ? '#22c55e' : '#000000'}
            emissiveIntensity={powerMainsOk ? 2.0 : 0}
          />
        </mesh>
      </group>
    </group>
  );
};

interface RackStructureProps {
  context: ShelfContext;
  powerMainsOk: boolean;
}

export const RackStructure3D: React.FC<RackStructureProps> = ({ context }) => {
  const isCnc = context === 'CNC_MRO';
  const walnutTex = useMemo(() => getWalnutWoodTexture(), []);
  const metalTex = useMemo(() => getBrushedMetalTexture(), []);

  // Exact 90 x 45 cm shelves (9.0 x 4.5 units) at y = 2.2, 8.8, 14.8
  const shelfHeights = [2.2, 8.8, 14.8];
  const postPositions: [number, number][] = [
    [-4.54, -2.24],
    [4.54, -2.24],
    [-4.54, 2.24],
    [4.54, 2.24],
  ];

  // Upper & lower decorative contextual inventory props (non-instrumented shelves)
  return (
    <group>
      {/* 4 Vertical Perforated Steel Posts (180 cm = 18.0 units tall) */}
      {postPositions.map(([px, pz], idx) => (
        <group key={idx} position={[px, 9.0, pz]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.22, 18.0, 0.22]} />
            <meshStandardMaterial
              color={isCnc ? '#475569' : '#18181b'}
              metalness={0.72}
              roughness={0.38}
            />
          </mesh>
          {/* Perforated Keyhole Slots along Front Face of Posts */}
          {isCnc &&
            Array.from({ length: 26 }).map((_, holeIdx) => (
              <mesh key={holeIdx} position={[0, -8.2 + holeIdx * 0.65, 0.115]}>
                <planeGeometry args={[0.07, 0.22]} />
                <meshBasicMaterial color="#0f172a" />
              </mesh>
            ))}
        </group>
      ))}

      {/* Side Cross-Braces for Industrial Rigidity */}
      {[-4.54, 4.54].map((sx, idx) => (
        <group key={idx} position={[sx, 0, 0]}>
          <mesh position={[0, 5.5, 0]} rotation={[0.82, 0, 0]}>
            <boxGeometry args={[0.08, 0.12, 5.8]} />
            <meshStandardMaterial color={isCnc ? '#64748b' : '#27272a'} metalness={0.65} roughness={0.4} />
          </mesh>
          <mesh position={[0, 11.8, 0]} rotation={[-0.82, 0, 0]}>
            <boxGeometry args={[0.08, 0.12, 5.8]} />
            <meshStandardMaterial color={isCnc ? '#64748b' : '#27272a'} metalness={0.65} roughness={0.4} />
          </mesh>
        </group>
      ))}

      {/* 3 Shelves of Exact 90 x 45 cm (9.0 x 4.5 units) */}
      {shelfHeights.map((sy, idx) => (
        <group key={idx} position={[0, sy - 0.11, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[9.08, 0.22, 4.52]} />
            {isCnc ? (
              <meshStandardMaterial
                map={metalTex}
                color="#64748b"
                metalness={0.58}
                roughness={0.42}
              />
            ) : (
              <meshStandardMaterial
                map={walnutTex}
                color="#8c5b38"
                metalness={0.08}
                roughness={0.55}
              />
            )}
          </mesh>
          {/* Matte Black Steel Perimeter Trim for Coffee Rack */}
          {!isCnc && (
            <mesh position={[0, -0.08, 2.24]}>
              <boxGeometry args={[9.12, 0.14, 0.08]} />
              <meshStandardMaterial color="#18181b" metalness={0.7} roughness={0.35} />
            </mesh>
          )}
        </group>
      ))}

      {/* ================================================================= */}
      {/* SmartShelf-6 Self-Leveling Extruded Aluminum DIN Rail (90 cm)     */}
      {/* Mounted on Central Shelf (y = 8.80)                               */}
      {/* ================================================================= */}
      <group position={[0, 8.86, 0.05]}>
        {/* Main Extruded Anodized Aluminum DIN Profile (90 cm = 9.0 u) */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[8.96, 0.12, 3.65]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.26} />
        </mesh>
        {/* Front & Rear DIN Lip Channels */}
        <mesh position={[0, 0.07, 1.72]}>
          <boxGeometry args={[8.96, 0.06, 0.18]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0.07, -1.72]}>
          <boxGeometry args={[8.96, 0.06, 0.18]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
        </mesh>
        {/* Trunk I2C + 12V Protected Bus Channel along Center */}
        <mesh position={[0, 0.065, 0]}>
          <boxGeometry args={[8.85, 0.04, 0.36]} />
          <meshStandardMaterial color="#1e293b" metalness={0.4} roughness={0.5} />
        </mesh>

        {/* Precision Brass/Stainless Self-Leveling Screws at Both Ends */}
        {[
          [-4.36, 1.55],
          [-4.36, -1.55],
          [4.36, 1.55],
          [4.36, -1.55],
        ].map(([lx, lz], i) => (
          <group key={i} position={[lx, 0.08, lz]}>
            <mesh>
              <cylinderGeometry args={[0.11, 0.11, 0.22, 16]} />
              <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
            </mesh>
            <mesh position={[0, -0.11, 0]}>
              <cylinderGeometry args={[0.14, 0.14, 0.05, 16]} />
              <meshStandardMaterial color="#0f172a" roughness={0.9} />
            </mesh>
          </group>
        ))}
      </group>

      {/* ================================================================= */}
      {/* Clean 12V Bipolar Cable Routing Down Front-Right Post to 12V PSU  */}
      {/* ================================================================= */}
      <group>
        {/* Vertical Jacketed Bipolar Cable down Post */}
        <mesh position={[4.68, 5.15, 2.12]}>
          <cylinderGeometry args={[0.045, 0.045, 7.45, 10]} />
          <meshStandardMaterial color="#0f172a" roughness={0.6} />
        </mesh>
        {/* Red/Black Inner Bipolar Conductors at DIN Rail Gland */}
        <mesh position={[4.56, 8.86, 1.95]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.022, 0.022, 0.28, 8]} />
          <meshStandardMaterial color="#ef4444" roughness={0.4} />
        </mesh>
        <mesh position={[4.56, 8.82, 2.02]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.022, 0.022, 0.28, 8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.4} />
        </mesh>
        {/* Lower Horizontal Jump to 12V/2A Isolated PSU */}
        <mesh position={[4.86, 1.5, 2.04]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.04, 0.04, 0.42, 8]} />
          <meshStandardMaterial color="#0f172a" roughness={0.6} />
        </mesh>
      </group>

      {/* ================================================================= */}
      {/* Ambient B/C Class Stock Boxes on Lower & Upper Shelves ($0 HW)    */}
      {/* ================================================================= */}
      {[-3.1, -0.8, 1.5, 3.3].map((bx, i) => (
        <mesh key={`low-${i}`} position={[bx, 2.85, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.65, 1.25, 3.2]} />
          <meshStandardMaterial
            color={isCnc ? (i % 2 === 0 ? '#1e3a5f' : '#334155') : (i % 2 === 0 ? '#a16207' : '#44403c')}
            roughness={0.7}
          />
        </mesh>
      ))}
      {[-2.8, 0.2, 2.9].map((ux, i) => (
        <mesh key={`top-${i}`} position={[ux, 15.45, -0.2]} castShadow receiveShadow>
          <boxGeometry args={[2.1, 1.2, 3.0]} />
          <meshStandardMaterial
            color={isCnc ? '#374151' : '#57534e'}
            roughness={0.72}
          />
        </mesh>
      ))}
    </group>
  );
};
