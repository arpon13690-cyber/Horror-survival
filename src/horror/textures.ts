import * as THREE from 'three';

export interface ProceduralMaterialSet {
  floor: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  pillar: THREE.MeshStandardMaterial;
  lockerMetal: THREE.MeshStandardMaterial;
  rustedMetal: THREE.MeshStandardMaterial;
  exitDoor: THREE.MeshStandardMaterial;
  gurneySheet: THREE.MeshStandardMaterial;
  warningDecalHide: THREE.MeshStandardMaterial;
  warningDecalRun: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function makeGraffitiDecalMaterial(
  text: string,
  subtext: string,
  maxAnisotropy: number,
  textures: THREE.Texture[]
): THREE.MeshStandardMaterial {
  const [c, ctx] = makeCanvas(512);
  ctx.clearRect(0, 0, 512, 512);

  ctx.save();
  ctx.translate(256, 230);
  ctx.rotate(-0.08);
  ctx.fillStyle = 'rgba(135, 16, 16, 0.85)';
  ctx.font = 'bold 74px "Cinzel", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, 0, 0);

  // Drip streaks
  for (let i = 0; i < 14; i++) {
    const dx = -120 + Math.random() * 240;
    const dh = 24 + Math.random() * 88;
    ctx.fillStyle = 'rgba(110, 12, 12, 0.72)';
    ctx.fillRect(dx, 8, 3 + Math.random() * 3, dh);
  }

  ctx.font = 'bold 26px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(160, 24, 24, 0.78)';
  ctx.fillText(subtext, 0, 56);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  textures.push(tex);

  return new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    roughness: 0.75,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

export function createHorrorMaterials(maxAnisotropy: number): ProceduralMaterialSet {
  const textures: THREE.Texture[] = [];

  // 1. Stained Industrial Concrete Floor (Albedo + Bump + Roughness)
  const [floorCanvas, fCtx] = makeCanvas(512);
  const [floorBumpCanvas, fbCtx] = makeCanvas(512);
  const [floorRoughCanvas, frCtx] = makeCanvas(512);

  fCtx.fillStyle = '#252729';
  fCtx.fillRect(0, 0, 512, 512);
  fbCtx.fillStyle = '#808080';
  fbCtx.fillRect(0, 0, 512, 512);
  frCtx.fillStyle = '#d6d6d6';
  frCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1 + Math.random() * 3.5;
    const v = 25 + Math.floor(Math.random() * 24);
    fCtx.fillStyle = `rgba(${v}, ${v + 1}, ${v}, 0.35)`;
    fCtx.fillRect(x, y, r, r);

    const bv = 100 + Math.floor(Math.random() * 55);
    fbCtx.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.4)`;
    fbCtx.fillRect(x, y, r, r);
  }

  for (let i = 0; i < 8; i++) {
    const cx = Math.random() * 512;
    const cy = Math.random() * 512;
    const rad = 28 + Math.random() * 58;
    const grad = fCtx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    grad.addColorStop(0, 'rgba(9, 11, 12, 0.62)');
    grad.addColorStop(1, 'rgba(9, 11, 12, 0)');
    fCtx.fillStyle = grad;
    fCtx.beginPath();
    fCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    fCtx.fill();

    const rGrad = frCtx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    rGrad.addColorStop(0, 'rgba(38, 38, 38, 0.85)');
    rGrad.addColorStop(1, 'rgba(214, 214, 214, 0)');
    frCtx.fillStyle = rGrad;
    frCtx.beginPath();
    frCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    frCtx.fill();
  }

  fCtx.strokeStyle = 'rgba(12, 13, 14, 0.78)';
  fCtx.lineWidth = 3;
  fbCtx.strokeStyle = '#202020';
  fbCtx.lineWidth = 3;
  for (const pos of [0, 256]) {
    fCtx.beginPath();
    fCtx.moveTo(pos, 0);
    fCtx.lineTo(pos, 512);
    fCtx.moveTo(0, pos);
    fCtx.lineTo(512, pos);
    fCtx.stroke();

    fbCtx.beginPath();
    fbCtx.moveTo(pos, 0);
    fbCtx.lineTo(pos, 512);
    fbCtx.moveTo(0, pos);
    fbCtx.lineTo(512, pos);
    fbCtx.stroke();
  }

  const floorMap = configureTexture(floorCanvas, true, 1, 1, maxAnisotropy);
  const floorBump = configureTexture(floorBumpCanvas, false, 1, 1, maxAnisotropy);
  const floorRough = configureTexture(floorRoughCanvas, false, 1, 1, maxAnisotropy);
  textures.push(floorMap, floorBump, floorRough);

  const floor = new THREE.MeshStandardMaterial({
    map: floorMap,
    bumpMap: floorBump,
    bumpScale: 0.035,
    roughnessMap: floorRough,
    roughness: 0.85,
    metalness: 0.08,
  });

  // 2. Institutional Asylum Wall
  const [wallCanvas, wCtx] = makeCanvas(512);
  const [wallBumpCanvas, wbCtx] = makeCanvas(512);

  wCtx.fillStyle = '#474943';
  wCtx.fillRect(0, 0, 512, 270);
  wbCtx.fillStyle = '#888888';
  wbCtx.fillRect(0, 0, 512, 270);

  for (let i = 0; i < 18; i++) {
    const sx = Math.random() * 512;
    const sw = 10 + Math.random() * 34;
    const sh = 60 + Math.random() * 190;
    const grad = wCtx.createLinearGradient(0, 0, 0, sh);
    grad.addColorStop(0, 'rgba(18, 22, 16, 0.72)');
    grad.addColorStop(1, 'rgba(18, 22, 16, 0)');
    wCtx.fillStyle = grad;
    wCtx.fillRect(sx, 0, sw, sh);
  }

  for (let i = 0; i < 22; i++) {
    const px = Math.random() * 480;
    const py = 20 + Math.random() * 210;
    const pw = 16 + Math.random() * 46;
    const ph = 12 + Math.random() * 32;
    wCtx.fillStyle = 'rgba(36, 35, 31, 0.65)';
    wCtx.fillRect(px, py, pw, ph);
    wbCtx.fillStyle = '#484848';
    wbCtx.fillRect(px, py, pw, ph);
  }

  wCtx.fillStyle = '#2d221c';
  wCtx.fillRect(0, 262, 512, 18);
  wbCtx.fillStyle = '#d4d4d4';
  wbCtx.fillRect(0, 262, 512, 18);

  wCtx.fillStyle = '#2d3733';
  wCtx.fillRect(0, 280, 512, 232);
  wbCtx.fillStyle = '#9e9e9e';
  wbCtx.fillRect(0, 280, 512, 232);

  wCtx.strokeStyle = 'rgba(14, 17, 16, 0.85)';
  wCtx.lineWidth = 2;
  wbCtx.strokeStyle = '#303030';
  wbCtx.lineWidth = 3;

  const tileSize = 64;
  for (let y = 280; y <= 512; y += tileSize) {
    wCtx.beginPath();
    wCtx.moveTo(0, y);
    wCtx.lineTo(512, y);
    wCtx.stroke();
    wbCtx.beginPath();
    wbCtx.moveTo(0, y);
    wbCtx.lineTo(512, y);
    wbCtx.stroke();
  }
  for (let x = 0; x <= 512; x += tileSize) {
    wCtx.beginPath();
    wCtx.moveTo(x, 280);
    wCtx.lineTo(x, 512);
    wCtx.stroke();
    wbCtx.beginPath();
    wbCtx.moveTo(x, 280);
    wbCtx.lineTo(x, 512);
    wbCtx.stroke();
  }

  const baseGrad = wCtx.createLinearGradient(0, 440, 0, 512);
  baseGrad.addColorStop(0, 'rgba(10, 10, 9, 0)');
  baseGrad.addColorStop(1, 'rgba(10, 10, 9, 0.85)');
  wCtx.fillStyle = baseGrad;
  wCtx.fillRect(0, 440, 512, 72);

  const wallMap = configureTexture(wallCanvas, true, 1, 1, maxAnisotropy);
  const wallBump = configureTexture(wallBumpCanvas, false, 1, 1, maxAnisotropy);
  textures.push(wallMap, wallBump);

  const wall = new THREE.MeshStandardMaterial({
    map: wallMap,
    bumpMap: wallBump,
    bumpScale: 0.045,
    roughness: 0.78,
    metalness: 0.06,
  });

  // 3. Acoustic Gridded Ceiling
  const [ceilCanvas, cCtx] = makeCanvas(256);
  cCtx.fillStyle = '#1f2122';
  cCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i++) {
    cCtx.fillStyle = 'rgba(12, 12, 14, 0.35)';
    cCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  cCtx.strokeStyle = '#111213';
  cCtx.lineWidth = 3;
  for (let p = 0; p <= 256; p += 64) {
    cCtx.beginPath();
    cCtx.moveTo(p, 0);
    cCtx.lineTo(p, 256);
    cCtx.moveTo(0, p);
    cCtx.lineTo(256, p);
    cCtx.stroke();
  }
  const ceilMap = configureTexture(ceilCanvas, true, 1, 1, maxAnisotropy);
  textures.push(ceilMap);
  const ceiling = new THREE.MeshStandardMaterial({
    map: ceilMap,
    roughness: 0.92,
    metalness: 0.05,
  });

  // 4. Concrete Corner Pillars
  const pillar = new THREE.MeshStandardMaterial({
    color: 0x2c2f31,
    roughness: 0.88,
    metalness: 0.1,
  });

  // 5. Brushed / Scratched Locker Metal
  const [metalCanvas, mCtx] = makeCanvas(256);
  mCtx.fillStyle = '#2d3538';
  mCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 400; i++) {
    const y = Math.random() * 256;
    mCtx.fillStyle = `rgba(200, 215, 220, ${Math.random() * 0.06})`;
    mCtx.fillRect(0, y, 256, 1);
  }
  for (let i = 0; i < 8; i++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const rr = 10 + Math.random() * 25;
    const rGrad = mCtx.createRadialGradient(rx, ry, 2, rx, ry, rr);
    rGrad.addColorStop(0, 'rgba(92, 42, 22, 0.55)');
    rGrad.addColorStop(1, 'rgba(92, 42, 22, 0)');
    mCtx.fillStyle = rGrad;
    mCtx.beginPath();
    mCtx.arc(rx, ry, rr, 0, Math.PI * 2);
    mCtx.fill();
  }
  const metalMap = configureTexture(metalCanvas, true, 1, 1, maxAnisotropy);
  textures.push(metalMap);

  const lockerMetal = new THREE.MeshStandardMaterial({
    map: metalMap,
    roughness: 0.45,
    metalness: 0.72,
  });

  const rustedMetal = new THREE.MeshStandardMaterial({
    color: 0x452b1f,
    roughness: 0.68,
    metalness: 0.62,
  });

  // 6. Heavy Industrial Exit Blast Door
  const [exitCanvas, eCtx] = makeCanvas(512);
  eCtx.fillStyle = '#26292c';
  eCtx.fillRect(0, 0, 512, 512);

  eCtx.save();
  eCtx.beginPath();
  eCtx.rect(24, 380, 464, 44);
  eCtx.clip();
  eCtx.fillStyle = '#b47b14';
  eCtx.fillRect(24, 380, 464, 44);
  eCtx.fillStyle = '#151618';
  for (let sx = -40; sx < 540; sx += 36) {
    eCtx.beginPath();
    eCtx.moveTo(sx, 380);
    eCtx.lineTo(sx + 18, 380);
    eCtx.lineTo(sx - 6, 424);
    eCtx.lineTo(sx - 24, 424);
    eCtx.closePath();
    eCtx.fill();
  }
  eCtx.restore();

  eCtx.strokeStyle = '#111315';
  eCtx.lineWidth = 6;
  eCtx.strokeRect(18, 18, 476, 476);
  eCtx.beginPath();
  eCtx.moveTo(256, 18);
  eCtx.lineTo(256, 494);
  eCtx.stroke();

  eCtx.fillStyle = '#c8c3b8';
  eCtx.font = 'bold 34px "JetBrains Mono", monospace';
  eCtx.textAlign = 'center';
  eCtx.fillText('EMERGENCY EXIT', 256, 148);
  eCtx.font = 'bold 20px "JetBrains Mono", monospace';
  eCtx.fillStyle = '#a34038';
  eCtx.fillText('SUB-LEVEL POWER REQUIRED', 256, 188);

  const exitMap = configureTexture(exitCanvas, true, 1, 1, maxAnisotropy);
  textures.push(exitMap);

  const exitDoor = new THREE.MeshStandardMaterial({
    map: exitMap,
    roughness: 0.48,
    metalness: 0.78,
  });

  // 7. Stained Hospital Gurney Sheet
  const [sheetCanvas, sCtx] = makeCanvas(256);
  sCtx.fillStyle = '#737672';
  sCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6; i++) {
    const gx = 30 + Math.random() * 196;
    const gy = 30 + Math.random() * 196;
    const gr = 18 + Math.random() * 34;
    const gGrad = sCtx.createRadialGradient(gx, gy, 2, gx, gy, gr);
    gGrad.addColorStop(0, i < 2 ? 'rgba(90, 18, 18, 0.55)' : 'rgba(35, 36, 32, 0.45)');
    gGrad.addColorStop(1, 'rgba(35, 36, 32, 0)');
    sCtx.fillStyle = gGrad;
    sCtx.beginPath();
    sCtx.arc(gx, gy, gr, 0, Math.PI * 2);
    sCtx.fill();
  }
  const sheetMap = configureTexture(sheetCanvas, true, 1, 1, maxAnisotropy);
  textures.push(sheetMap);
  const gurneySheet = new THREE.MeshStandardMaterial({
    map: sheetMap,
    roughness: 0.9,
    metalness: 0.02,
  });

  const warningDecalHide = makeGraffitiDecalMaterial('HIDE', 'LOCKERS SAVE LIVES', maxAnisotropy, textures);
  const warningDecalRun = makeGraffitiDecalMaterial("DON'T LOOK", 'IT HEARS RUNNING', maxAnisotropy, textures);

  return {
    floor,
    wall,
    ceiling,
    pillar,
    lockerMetal,
    rustedMetal,
    exitDoor,
    gurneySheet,
    warningDecalHide,
    warningDecalRun,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      floor.dispose();
      wall.dispose();
      ceiling.dispose();
      pillar.dispose();
      lockerMetal.dispose();
      rustedMetal.dispose();
      exitDoor.dispose();
      gurneySheet.dispose();
      warningDecalHide.dispose();
      warningDecalRun.dispose();
    },
  };
}
