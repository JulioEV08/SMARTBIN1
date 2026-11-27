import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { HandAnimationTrigger } from '../types/smartshelf';

interface ArticulatedHand3DProps {
  handAnim: HandAnimationTrigger | null;
}

/**
 * Low-poly articulated operator hand & forearm that smoothly enters the selected bin
 * during Picking, Restock, Return Mode, Wrong Part, or presses the front shelf rail during NOOP_LEAN.
 */
export const ArticulatedHand3D: React.FC<ArticulatedHand3DProps> = ({ handAnim }) => {
  const rootRef = useRef<THREE.Group>(null);
  const fingersRef = useRef<THREE.Group>(null);
  const heldItemRef = useRef<THREE.Mesh>(null);

  useFrame(() => {
    if (!rootRef.current) return;
    if (!handAnim) {
      rootRef.current.visible = false;
      return;
    }

    const elapsed = performance.now() - handAnim.startedAt;
    if (elapsed < 0 || elapsed > handAnim.durationMs) {
      rootRef.current.visible = false;
      return;
    }

    rootRef.current.visible = true;
    const u = elapsed / handAnim.durationMs; // 0 -> 1
    // Smooth entry-hold-exit envelope (0 -> 1 -> 0)
    const reach = Math.sin(u * Math.PI);
    const slotX = -3.75 + (handAnim.slotId - 1) * 1.5;

    const startPos = new THREE.Vector3(slotX + 0.35, 11.2, 5.4);
    const targetPos =
      handAnim.kind === 'LEAN'
        ? new THREE.Vector3(slotX, 8.95, 2.25) // Presses palm on front shelf lip!
        : new THREE.Vector3(slotX, 9.65, 0.65); // Reaches inside decoupled bin!

    rootRef.current.position.lerpVectors(startPos, targetPos, Math.pow(reach, 0.78));
    const arcY = handAnim.kind === 'LEAN' ? Math.sin(reach * Math.PI) * 0.35 : Math.sin(reach * Math.PI) * 0.85;
    rootRef.current.position.y += arcY;

    // Wrist pitch angle
    rootRef.current.rotation.x = handAnim.kind === 'LEAN' ? -0.18 * reach : -0.52 * reach;
    rootRef.current.rotation.y = -0.08 * (1 - reach);

    // Finger curl articulation (pinch at peak reach)
    if (fingersRef.current) {
      const curl = handAnim.kind === 'LEAN' ? 0.08 : 0.75 * Math.pow(reach, 1.4);
      fingersRef.current.rotation.x = -curl;
    }

    // Visual token held in hand during picking/restock/wrong_part
    if (heldItemRef.current) {
      if (handAnim.kind === 'PICKING') {
        heldItemRef.current.visible = u > 0.48;
      } else if (handAnim.kind === 'RESTOCK' || handAnim.kind === 'RETURN_MODE' || handAnim.kind === 'WRONG_PART') {
        heldItemRef.current.visible = u < 0.52;
      } else {
        heldItemRef.current.visible = false;
      }
    }
  });

  const isWrong = handAnim?.kind === 'WRONG_PART';

  return (
    <group ref={rootRef} visible={false}>
      {/* Industrial Sleeve / Forearm */}
      <mesh position={[0, 0.32, 1.35]} rotation={[Math.PI / 2 - 0.22, 0, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.3, 1.85, 10]} />
        <meshStandardMaterial color="#1e3a8a" roughness={0.75} />
      </mesh>

      {/* Nitrile Safety Gloved Wrist & Palm */}
      <mesh position={[0, 0.06, 0.35]} castShadow>
        <boxGeometry args={[0.52, 0.16, 0.58]} />
        <meshStandardMaterial color="#38bdf8" roughness={0.5} />
      </mesh>

      {/* Articulated Thumb */}
      <group position={[-0.29, 0.02, 0.22]} rotation={[0, 0.48, 0]}>
        <mesh position={[0, 0, -0.18]} castShadow>
          <boxGeometry args={[0.13, 0.12, 0.36]} />
          <meshStandardMaterial color="#0284c7" roughness={0.5} />
        </mesh>
      </group>

      {/* 4 Articulated Fingers */}
      <group ref={fingersRef} position={[0, 0.04, 0.05]}>
        {[-0.18, -0.06, 0.06, 0.18].map((fx, idx) => (
          <group key={idx} position={[fx, 0, 0]}>
            <mesh position={[0, 0, -0.2]} castShadow>
              <boxGeometry args={[0.1, 0.11, 0.4]} />
              <meshStandardMaterial color="#0284c7" roughness={0.5} />
            </mesh>
            <mesh position={[0, -0.05, -0.44]} rotation={[-0.35, 0, 0]} castShadow>
              <boxGeometry args={[0.09, 0.1, 0.26]} />
              <meshStandardMaterial color="#0369a1" roughness={0.5} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Held Part Token */}
      <mesh ref={heldItemRef} position={[0, -0.14, -0.25]} visible={false}>
        <boxGeometry args={[0.24, 0.16, 0.24]} />
        <meshStandardMaterial
          color={isWrong ? '#ef4444' : '#fbbf24'}
          metalness={0.8}
          roughness={0.25}
        />
      </mesh>
    </group>
  );
};
