import * as THREE from 'three';

export interface ArenaTextures {
  sandMap: THREE.CanvasTexture;
  sandBump: THREE.CanvasTexture;
  limestoneMap: THREE.CanvasTexture;
  limestoneBump: THREE.CanvasTexture;
  flutedMap: THREE.CanvasTexture;
  flutedBump: THREE.CanvasTexture;
  bannerCrimson: THREE.CanvasTexture;
  bannerLapis: THREE.CanvasTexture;
  bannerOchre: THREE.CanvasTexture;
  friezeMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeColorTex(canvas: HTMLCanvasElement, maxAniso: number, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTex(canvas: HTMLCanvasElement, maxAniso: number, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function drawStar8(ctx: CanvasRenderingContext2D, cx: number, cy: number, outerR: number, innerR: number, fill: string): void {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 8 - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function createBannerTexture(bg: string, trim: string, star: string, maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle woven textile lines
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let y = 0; y < 512; y += 6) {
    ctx.fillRect(0, y, 256, 2);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let x = 0; x < 256; x += 8) {
    ctx.fillRect(x, 0, 1, 512);
  }

  // Ornate border frame
  ctx.strokeStyle = trim;
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, 220, 476);
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, 192, 448);

  // Stepped Persian diamond rosettes around top & bottom
  for (let i = 0; i < 5; i++) {
    const x = 52 + i * 38;
    drawStar8(ctx, x, 58, 10, 4, trim);
    drawStar8(ctx, x, 454, 10, 4, trim);
  }

  // Central Achaemenid 8-pointed star
  drawStar8(ctx, 128, 232, 68, 24, star);
  ctx.strokeStyle = bg;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(128, 232, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = star;
  ctx.beginPath();
  ctx.arc(128, 232, 14, 0, Math.PI * 2);
  ctx.fill();

  return finalizeColorTex(c, maxAniso, 1, 1);
}

export function createArenaTextures(renderer: THREE.WebGLRenderer): ArenaTextures {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // 1. Sunlit raked Persian sand ring
  const [sandC, sCtx] = makeCanvas(512, 512);
  const [sandB, sbCtx] = makeCanvas(512, 512);
  const grad = sCtx.createRadialGradient(256, 256, 16, 256, 256, 256);
  grad.addColorStop(0, '#dfc08a');
  grad.addColorStop(0.65, '#d4af75');
  grad.addColorStop(1, '#b88f59');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 512, 512);
  sbCtx.fillStyle = '#808080';
  sbCtx.fillRect(0, 0, 512, 512);

  // Subtle concentric dueling-ring raked arcs
  for (let r = 24; r < 252; r += 9) {
    sCtx.strokeStyle = r % 18 === 0 ? 'rgba(130,90,42,0.12)' : 'rgba(255,238,200,0.12)';
    sCtx.lineWidth = 2;
    sCtx.beginPath();
    sCtx.arc(256, 256, r, 0, Math.PI * 2);
    sCtx.stroke();

    sbCtx.strokeStyle = r % 18 === 0 ? '#686868' : '#969696';
    sbCtx.lineWidth = 2;
    sbCtx.beginPath();
    sbCtx.arc(256, 256, r, 0, Math.PI * 2);
    sbCtx.stroke();
  }

  // Fine mineral grain specks
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = Math.random();
    sCtx.fillStyle = v > 0.5 ? 'rgba(255,244,218,0.18)' : 'rgba(122,86,44,0.16)';
    sCtx.fillRect(x, y, 2, 2);
    const bv = Math.round(105 + v * 50);
    sbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    sbCtx.fillRect(x, y, 2, 2);
  }
  const sandMap = finalizeColorTex(sandC, maxAniso, 1, 1);
  const sandBump = finalizeDataTex(sandB, maxAniso, 1, 1);

  // 2. Carved Persepolis golden limestone ashlar blocks
  const [limeC, lCtx] = makeCanvas(512, 512);
  const [limeB, lbCtx] = makeCanvas(512, 512);
  lCtx.fillStyle = '#c9ae80';
  lCtx.fillRect(0, 0, 512, 512);
  lbCtx.fillStyle = '#909090';
  lbCtx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = 4;
    const colW = 512 / cols;
    const offset = r % 2 === 0 ? 0 : colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const shade = (Math.random() - 0.5) * 20;
      lCtx.fillStyle = `rgb(${Math.round(202 + shade)},${Math.round(174 + shade * 0.9)},${Math.round(126 + shade * 0.7)})`;
      lCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
      lCtx.strokeStyle = 'rgba(92, 68, 38, 0.52)';
      lCtx.lineWidth = 3;
      lCtx.strokeRect(x + 1, y + 1, colW - 2, rowH - 2);

      lbCtx.fillStyle = `rgb(${Math.round(150 + shade)},${Math.round(150 + shade)},${Math.round(150 + shade)})`;
      lbCtx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);
      lbCtx.strokeStyle = '#383838';
      lbCtx.lineWidth = 4;
      lbCtx.strokeRect(x + 1, y + 1, colW - 2, rowH - 2);
    }
  }
  for (let i = 0; i < 3500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    lCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,245,220,0.1)' : 'rgba(95,72,44,0.14)';
    lCtx.fillRect(x, y, 2, 3);
  }
  const limestoneMap = finalizeColorTex(limeC, maxAniso, 3, 1);
  const limestoneBump = finalizeDataTex(limeB, maxAniso, 3, 1);

  // 3. Fluted Apadana column stone
  const [flC, fCtx] = makeCanvas(512, 512);
  const [flB, fbCtx] = makeCanvas(512, 512);
  const flutes = 20;
  const fw = 512 / flutes;
  for (let i = 0; i < flutes; i++) {
    const x = i * fw;
    const fg = fCtx.createLinearGradient(x, 0, x + fw, 0);
    fg.addColorStop(0, '#8d7046');
    fg.addColorStop(0.28, '#d4b375');
    fg.addColorStop(0.55, '#dfc084');
    fg.addColorStop(0.88, '#a4834e');
    fg.addColorStop(1, '#7a5f39');
    fCtx.fillStyle = fg;
    fCtx.fillRect(x, 0, fw + 0.5, 512);

    const bg = fbCtx.createLinearGradient(x, 0, x + fw, 0);
    bg.addColorStop(0, '#3a3a3a');
    bg.addColorStop(0.5, '#d6d6d6');
    bg.addColorStop(1, '#3a3a3a');
    fbCtx.fillStyle = bg;
    fbCtx.fillRect(x, 0, fw + 0.5, 512);
  }
  // Subtle drum seams
  for (let y = 64; y < 512; y += 64) {
    fCtx.fillStyle = 'rgba(72,52,28,0.4)';
    fCtx.fillRect(0, y, 512, 2);
    fbCtx.fillStyle = '#303030';
    fbCtx.fillRect(0, y, 512, 3);
  }
  const flutedMap = finalizeColorTex(flC, maxAniso, 1, 2);
  const flutedBump = finalizeDataTex(flB, maxAniso, 1, 2);

  // 4. Crimson / lapis / gold Apadana frieze band
  const [frC, frCtx] = makeCanvas(512, 128);
  frCtx.fillStyle = '#244b6d';
  frCtx.fillRect(0, 0, 512, 128);
  frCtx.fillStyle = '#8b2f24';
  frCtx.fillRect(0, 22, 512, 84);
  frCtx.fillStyle = '#d4a64c';
  frCtx.fillRect(0, 14, 512, 10);
  frCtx.fillRect(0, 104, 512, 10);
  for (let x = 32; x < 512; x += 64) {
    drawStar8(frCtx, x, 64, 24, 9, '#e0b861');
    frCtx.fillStyle = '#244b6d';
    frCtx.beginPath();
    frCtx.arc(x, 64, 7, 0, Math.PI * 2);
    frCtx.fill();
  }
  const friezeMap = finalizeColorTex(frC, maxAniso, 6, 1);

  // 5. Banners matching Persepolis reference colors
  const bannerCrimson = createBannerTexture('#8c261f', '#d8a64a', '#ecc165', maxAniso);
  const bannerLapis = createBannerTexture('#20547e', '#d8a64a', '#edd082', maxAniso);
  const bannerOchre = createBannerTexture('#b88936', '#5e2119', '#f6e1a8', maxAniso);

  // 6. Soft radial contact shadow
  const [shC, shCtx] = makeCanvas(128, 128);
  const sg = shCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  sg.addColorStop(0, 'rgba(28, 18, 8, 0.55)');
  sg.addColorStop(0.55, 'rgba(28, 18, 8, 0.25)');
  sg.addColorStop(1, 'rgba(28, 18, 8, 0.0)');
  shCtx.fillStyle = sg;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = finalizeColorTex(shC, maxAniso, 1, 1);

  return {
    sandMap,
    sandBump,
    limestoneMap,
    limestoneBump,
    flutedMap,
    flutedBump,
    bannerCrimson,
    bannerLapis,
    bannerOchre,
    friezeMap,
    contactShadow,
    dispose: () => {
      sandMap.dispose();
      sandBump.dispose();
      limestoneMap.dispose();
      limestoneBump.dispose();
      flutedMap.dispose();
      flutedBump.dispose();
      bannerCrimson.dispose();
      bannerLapis.dispose();
      bannerOchre.dispose();
      friezeMap.dispose();
      contactShadow.dispose();
    },
  };
}
