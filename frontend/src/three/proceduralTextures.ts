import * as THREE from 'three';

let cachedCncFloor: THREE.CanvasTexture | null = null;
let cachedCafeFloor: THREE.CanvasTexture | null = null;
let cachedWoodShelf: THREE.CanvasTexture | null = null;
let cachedSteelBrush: THREE.CanvasTexture | null = null;

export function getCncFloorTexture(): THREE.CanvasTexture {
  if (cachedCncFloor) return cachedCncFloor;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Industrial epoxy gray concrete base
  ctx.fillStyle = '#1e2530';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle aggregate speckle (deterministic LCG)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 4500; i++) {
    const x = Math.floor(rand() * 512);
    const y = Math.floor(rand() * 512);
    const shade = 24 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 12})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Expansion joint grid lines
  ctx.strokeStyle = '#131820';
  ctx.lineWidth = 3;
  for (let p = 0; p <= 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  // Subtle highlight bevel beside joints
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let p = 2; p <= 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedCncFloor = tex;
  return tex;
}

export function getCafeFloorTexture(): THREE.CanvasTexture {
  if (cachedCafeFloor) return cachedCafeFloor;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Warm specialty coffee bar dark oak / terrazzo tile base
  ctx.fillStyle = '#261d17';
  ctx.fillRect(0, 0, 512, 512);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  // Plank pattern
  const plankH = 64;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const offset = (row % 2) * 128;
    for (let col = -1; col < 4; col++) {
      const x = col * 256 + offset;
      const baseR = 44 + Math.floor(rand() * 14);
      const baseG = 31 + Math.floor(rand() * 10);
      const baseB = 22 + Math.floor(rand() * 8);
      ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
      ctx.fillRect(x, y, 254, plankH - 2);

      // Subtle wood grain fibers
      ctx.strokeStyle = `rgba(20, 12, 8, 0.22)`;
      ctx.lineWidth = 1;
      for (let g = 0; g < 9; g++) {
        const gy = y + 6 + g * 6 + rand() * 3;
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.bezierCurveTo(x + 80, gy + (rand() - 0.5) * 4, x + 170, gy + (rand() - 0.5) * 4, x + 254, gy);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedCafeFloor = tex;
  return tex;
}

export function getWalnutWoodTexture(): THREE.CanvasTexture {
  if (cachedWoodShelf) return cachedWoodShelf;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#6b442a');
  grad.addColorStop(0.5, '#7c5032');
  grad.addColorStop(1, '#5d3a22');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  let seed = 9001;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 55; i++) {
    const y = rand() * 256;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(42, 24, 12, 0.28)' : 'rgba(165, 118, 78, 0.14)';
    ctx.lineWidth = 1 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + (rand() - 0.5) * 14, 340, y + (rand() - 0.5) * 14, 512, y + (rand() - 0.5) * 6);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedWoodShelf = tex;
  return tex;
}

export function getBrushedMetalTexture(): THREE.CanvasTexture {
  if (cachedSteelBrush) return cachedSteelBrush;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#9aa5b4';
  ctx.fillRect(0, 0, 256, 256);

  let seed = 77;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let y = 0; y < 256; y++) {
    const v = 138 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 9})`;
    ctx.fillRect(0, y, 256, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedSteelBrush = tex;
  return tex;
}
