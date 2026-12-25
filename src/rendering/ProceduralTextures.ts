import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export interface TextureBundle {
  woodDiffuse: THREE.CanvasTexture;
  woodNormal: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  sternWindowMap: THREE.CanvasTexture;
  sailDiffuse: THREE.CanvasTexture;
  sailAlpha: THREE.CanvasTexture;
  jollyRoger: THREE.CanvasTexture;
  krakenSkin: THREE.CanvasTexture;
  krakenNormal: THREE.CanvasTexture;
  krakenEye: THREE.CanvasTexture;
  monsterSkin: THREE.CanvasTexture;
  monsterNormal: THREE.CanvasTexture;
  softParticle: THREE.CanvasTexture;
  foamTexture: THREE.CanvasTexture;
}

function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength = 2.5,
  repeat = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [outCanvas, octx] = createCanvas(w, h);
  const outImg = octx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number) => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      const idx = (y * w + x) * 4;
      dst[idx] = ((nx / len) * 0.5 + 0.5) * 255;
      dst[idx + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      dst[idx + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      dst[idx + 3] = 255;
    }
  }
  octx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  return tex;
}

export function createProceduralTextures(): TextureBundle {
  // 1. 2K Hero Weathered Oak Hull + Near-Black Tar Waterline (2048x1024)
  const [woodCanvas, wctx] = createCanvas(1024, 1024);
  const [woodHCanvas, whctx] = createCanvas(1024, 1024);
  const [woodRCanvas, wrctx] = createCanvas(1024, 1024);

  wctx.fillStyle = '#473120';
  wctx.fillRect(0, 0, 1024, 1024);
  whctx.fillStyle = '#888888';
  whctx.fillRect(0, 0, 1024, 1024);
  wrctx.fillStyle = '#c2c2c2';
  wrctx.fillRect(0, 0, 1024, 1024);

  const plankCount = 18;
  const plankH = 1024 / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y = p * plankH;
    const tone = 50 + ((p * 23) % 26);
    wctx.fillStyle = `rgb(${tone + 22}, ${tone + 6}, ${Math.max(16, tone - 12)})`;
    wctx.fillRect(0, y + 3, 1024, plankH - 4);

    for (let g = 0; g < 90; g++) {
      const gy = y + 4 + Math.random() * (plankH - 8);
      const alpha = 0.08 + Math.random() * 0.16;
      wctx.fillStyle = Math.random() > 0.5 ? `rgba(18,10,6,${alpha})` : `rgba(116,88,62,${alpha * 0.7})`;
      wctx.fillRect(0, gy, 1024, 1 + Math.random() * 2);

      whctx.fillStyle = Math.random() > 0.5 ? 'rgba(60,60,60,0.35)' : 'rgba(195,195,195,0.28)';
      whctx.fillRect(0, gy, 1024, 1.8);
    }

    wctx.fillStyle = '#120b06';
    wctx.fillRect(0, y, 1024, 4);
    whctx.fillStyle = '#101010';
    whctx.fillRect(0, y, 1024, 4);

    const offset = (p % 3) * 180;
    for (let x = 48 + offset; x < 1024; x += 340) {
      wctx.fillStyle = '#140c07';
      wctx.fillRect(x, y, 3, plankH);
      whctx.fillStyle = '#181818';
      whctx.fillRect(x, y, 3, plankH);
    }
  }

  // Near-black tarred lower hull + salt grime
  const tarGrad = wctx.createLinearGradient(0, 0, 0, 1024);
  tarGrad.addColorStop(0, 'rgba(0,0,0,0)');
  tarGrad.addColorStop(0.45, 'rgba(14,16,18,0.22)');
  tarGrad.addColorStop(0.72, 'rgba(16,18,20,0.78)');
  tarGrad.addColorStop(1, 'rgba(12,14,16,0.92)');
  wctx.fillStyle = tarGrad;
  wctx.fillRect(0, 0, 1024, 1024);

  // Broad roughness variation (avoid uniform wet gloss)
  const roughGrad = wrctx.createLinearGradient(0, 0, 0, 1024);
  roughGrad.addColorStop(0, '#d8d8d8');
  roughGrad.addColorStop(0.55, '#b0b0b0');
  roughGrad.addColorStop(1, '#585858');
  wrctx.fillStyle = roughGrad;
  wrctx.fillRect(0, 0, 1024, 1024);

  const woodDiffuse = new THREE.CanvasTexture(woodCanvas);
  woodDiffuse.wrapS = woodDiffuse.wrapT = THREE.RepeatWrapping;
  woodDiffuse.colorSpace = THREE.SRGBColorSpace;
  woodDiffuse.repeat.set(2, 1);

  const woodNormal = heightCanvasToNormalTexture(woodHCanvas, 3.0, 2);
  const woodRoughness = new THREE.CanvasTexture(woodRCanvas);
  woodRoughness.wrapS = woodRoughness.wrapT = THREE.RepeatWrapping;
  woodRoughness.repeat.set(2, 1);

  // 2. Diamond-Mullioned Amber Stern Window Texture (256x256)
  const [swCanvas, swctx] = createCanvas(256, 256);
  const swGrad = swctx.createRadialGradient(128, 128, 10, 128, 128, 140);
  swGrad.addColorStop(0, '#ffdfa0');
  swGrad.addColorStop(0.55, '#d98a36');
  swGrad.addColorStop(1, '#4a2810');
  swctx.fillStyle = swGrad;
  swctx.fillRect(0, 0, 256, 256);

  swctx.strokeStyle = '#1c120b';
  swctx.lineWidth = 7;
  for (let i = -256; i <= 512; i += 44) {
    swctx.beginPath();
    swctx.moveTo(i, 0);
    swctx.lineTo(i + 256, 256);
    swctx.moveTo(i, 256);
    swctx.lineTo(i + 256, 0);
    swctx.stroke();
  }
  const sternWindowMap = new THREE.CanvasTexture(swCanvas);
  sternWindowMap.colorSpace = THREE.SRGBColorSpace;

  // 3. Weathered Stitched Canvas Sailcloth + Alpha
  const [sailCanvas, sctx] = createCanvas(1024, 1024);
  const [sailAlphaCanvas, sactx] = createCanvas(1024, 1024);
  sctx.fillStyle = '#c8bca2';
  sctx.fillRect(0, 0, 1024, 1024);
  sactx.fillStyle = '#ffffff';
  sactx.fillRect(0, 0, 1024, 1024);

  sctx.fillStyle = 'rgba(70, 58, 44, 0.06)';
  for (let i = 0; i < 1024; i += 4) {
    sctx.fillRect(i, 0, 1, 1024);
    sctx.fillRect(0, i, 1024, 1);
  }
  for (let i = 0; i < 10; i++) {
    const x = i * (1024 / 10);
    sctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.04)';
    sctx.fillRect(x, 0, 1024 / 10, 1024);
    sctx.fillStyle = 'rgba(60,48,34,0.34)';
    sctx.fillRect(x, 0, 3, 1024);
  }
  for (let i = 0; i < 240; i++) {
    const rx = Math.random() * 1024;
    const ry = Math.random() * 1024;
    const rr = 18 + Math.random() * 75;
    const grad = sctx.createRadialGradient(rx, ry, 2, rx, ry, rr);
    grad.addColorStop(0, 'rgba(58, 48, 36, 0.14)');
    grad.addColorStop(1, 'rgba(58, 48, 36, 0)');
    sctx.fillStyle = grad;
    sctx.beginPath();
    sctx.arc(rx, ry, rr, 0, Math.PI * 2);
    sctx.fill();
  }
  for (let x = 0; x < 1024; x += 18) {
    const notch = Math.random() * 24;
    sactx.fillStyle = '#000000';
    sactx.beginPath();
    sactx.moveTo(x, 1024);
    sactx.lineTo(x + 9, 1024 - notch);
    sactx.lineTo(x + 18, 1024);
    sactx.closePath();
    sactx.fill();
  }
  const sailDiffuse = new THREE.CanvasTexture(sailCanvas);
  sailDiffuse.colorSpace = THREE.SRGBColorSpace;
  const sailAlpha = new THREE.CanvasTexture(sailAlphaCanvas);

  // 4. Jolly Roger Flag
  const [flagCanvas, fctx] = createCanvas(512, 320);
  fctx.fillStyle = '#121317';
  fctx.fillRect(0, 0, 512, 320);
  fctx.strokeStyle = '#dfd8c8';
  fctx.lineWidth = 11;
  fctx.lineCap = 'round';
  fctx.beginPath();
  fctx.moveTo(150, 250);
  fctx.lineTo(362, 108);
  fctx.moveTo(362, 250);
  fctx.lineTo(150, 108);
  fctx.stroke();
  fctx.fillStyle = '#ebe4d5';
  fctx.beginPath();
  fctx.arc(256, 132, 50, 0, Math.PI * 2);
  fctx.fill();
  fctx.fillRect(226, 164, 60, 36);
  fctx.fillStyle = '#121317';
  fctx.beginPath();
  fctx.arc(236, 132, 11, 0, Math.PI * 2);
  fctx.arc(276, 132, 11, 0, Math.PI * 2);
  fctx.fill();
  const jollyRoger = new THREE.CanvasTexture(flagCanvas);
  jollyRoger.colorSpace = THREE.SRGBColorSpace;

  // 5. Kraken Mottled Crimson-Burgundy Skin + Scars + Normal (05-kraken.png)
  const [kCanvas, kctx] = createCanvas(512, 512);
  const [khCanvas, khctx] = createCanvas(512, 512);
  kctx.fillStyle = '#5c1f25';
  kctx.fillRect(0, 0, 512, 512);
  khctx.fillStyle = '#808080';
  khctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 1200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 3 + Math.random() * 16;
    const dark = Math.random() > 0.4;
    kctx.fillStyle = dark ? 'rgba(24, 14, 22, 0.42)' : 'rgba(145, 58, 65, 0.3)';
    kctx.beginPath();
    kctx.arc(x, y, r, 0, Math.PI * 2);
    kctx.fill();

    khctx.fillStyle = dark ? 'rgba(40,40,40,0.45)' : 'rgba(225,225,225,0.45)';
    khctx.beginPath();
    khctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    khctx.fill();
  }
  // Pale battle scars
  kctx.strokeStyle = 'rgba(215, 190, 175, 0.65)';
  kctx.lineWidth = 4;
  kctx.beginPath();
  kctx.moveTo(110, 140);
  kctx.lineTo(220, 210);
  kctx.moveTo(310, 90);
  kctx.lineTo(395, 175);
  kctx.stroke();

  const krakenSkin = new THREE.CanvasTexture(kCanvas);
  krakenSkin.wrapS = krakenSkin.wrapT = THREE.RepeatWrapping;
  krakenSkin.colorSpace = THREE.SRGBColorSpace;
  const krakenNormal = heightCanvasToNormalTexture(khCanvas, 3.2, 1);

  // Kraken Horizontal-Pupil Amber Eye (05-kraken.png)
  const [eyeCanvas, ectx] = createCanvas(256, 256);
  const eGrad = ectx.createRadialGradient(128, 128, 12, 128, 128, 125);
  eGrad.addColorStop(0, '#ffcb52');
  eGrad.addColorStop(0.65, '#c97818');
  eGrad.addColorStop(1, '#361408');
  ectx.fillStyle = eGrad;
  ectx.fillRect(0, 0, 256, 256);
  ectx.fillStyle = '#0c0806';
  ectx.beginPath();
  ectx.ellipse(128, 128, 86, 16, 0, 0, Math.PI * 2);
  ectx.fill();
  const krakenEye = new THREE.CanvasTexture(eyeCanvas);
  krakenEye.colorSpace = THREE.SRGBColorSpace;

  // 6. Generic Abyssal Monster Skin + Normal
  const [mCanvas, mctx] = createCanvas(512, 512);
  const [mhCanvas, mhctx] = createCanvas(512, 512);
  mctx.fillStyle = '#222f33';
  mctx.fillRect(0, 0, 512, 512);
  mhctx.fillStyle = '#787878';
  mhctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 4 + Math.random() * 18;
    const dark = Math.random() > 0.45;
    mctx.fillStyle = dark ? 'rgba(10, 16, 20, 0.35)' : 'rgba(72, 104, 108, 0.25)';
    mctx.beginPath();
    mctx.arc(x, y, r, 0, Math.PI * 2);
    mctx.fill();
    mhctx.fillStyle = dark ? 'rgba(40,40,40,0.45)' : 'rgba(220,220,220,0.45)';
    mhctx.beginPath();
    mhctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
    mhctx.fill();
  }
  const monsterSkin = new THREE.CanvasTexture(mCanvas);
  monsterSkin.wrapS = monsterSkin.wrapT = THREE.RepeatWrapping;
  monsterSkin.colorSpace = THREE.SRGBColorSpace;
  const monsterNormal = heightCanvasToNormalTexture(mhCanvas, 2.8, 1);

  // 7. Particle & Foam
  const [pCanvas, pctx] = createCanvas(128, 128);
  const pGrad = pctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  pGrad.addColorStop(0, 'rgba(255,255,255,0.92)');
  pGrad.addColorStop(0.35, 'rgba(235,245,252,0.65)');
  pGrad.addColorStop(0.75, 'rgba(205,225,240,0.16)');
  pGrad.addColorStop(1, 'rgba(200,225,240,0)');
  pctx.fillStyle = pGrad;
  pctx.fillRect(0, 0, 128, 128);
  const softParticle = new THREE.CanvasTexture(pCanvas);

  const [fmCanvas, fmctx] = createCanvas(512, 512);
  fmctx.clearRect(0, 0, 512, 512);
  for (let i = 0; i < 1200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 2 + Math.random() * 14;
    const g = fmctx.createRadialGradient(x, y, 0.5, x, y, r);
    g.addColorStop(0, 'rgba(242, 249, 252, 0.34)');
    g.addColorStop(0.55, 'rgba(220, 238, 246, 0.14)');
    g.addColorStop(1, 'rgba(210, 230, 240, 0)');
    fmctx.fillStyle = g;
    fmctx.beginPath();
    fmctx.arc(x, y, r, 0, Math.PI * 2);
    fmctx.fill();
  }
  const foamTexture = new THREE.CanvasTexture(fmCanvas);
  foamTexture.wrapS = foamTexture.wrapT = THREE.RepeatWrapping;

  return {
    woodDiffuse,
    woodNormal,
    woodRoughness,
    sternWindowMap,
    sailDiffuse,
    sailAlpha,
    jollyRoger,
    krakenSkin,
    krakenNormal,
    krakenEye,
    monsterSkin,
    monsterNormal,
    softParticle,
    foamTexture,
  };
}
