import * as THREE from 'three';
import { ArenaTextures } from './textures';

export interface PersepolisArenaHandle {
  group: THREE.Group;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

/**
 * Sunlit Persepolis Apadana Courtyard Combat Arena inspired by the user's reference art:
 * - Extended desert basin fading into warm golden horizon haze
 * - Circular sand dueling ring framed by carved stone parapet & crenellations
 * - Towering Apadana fluted colonnade with double-bull capitals & crimson/lapis frieze
 * - Monumental Lamassu winged-bull gate piers flanking the eastern flank
 * - Billowing Persian banners (8-pointed star), glowing bronze fire braziers
 * - Distant stratified sandstone cliffs + instanced cypress trees & date palms
 * - Floating warm sunlit dust motes
 */
export function buildPersepolisArena(textures: ArenaTextures): PersepolisArenaHandle {
  const group = new THREE.Group();
  const banners: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  const flames: Array<{ mesh: THREE.Mesh; phase: number; baseY: number }> = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Materials with explicit roughness/metalness contrast
  const desertMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc9ab7c,
      roughness: 0.96,
      metalness: 0.0,
    }),
  );

  const sandMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sandMap,
      bumpMap: textures.sandBump,
      bumpScale: 0.08,
      roughness: 0.93,
      metalness: 0.0,
    }),
  );

  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.limestoneMap,
      bumpMap: textures.limestoneBump,
      bumpScale: 0.06,
      roughness: 0.82,
      metalness: 0.02,
    }),
  );

  const paleStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9c297,
      roughness: 0.78,
      metalness: 0.02,
    }),
  );

  const darkStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f593c,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );

  const flutedMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.flutedMap,
      bumpMap: textures.flutedBump,
      bumpScale: 0.09,
      roughness: 0.74,
      metalness: 0.04,
    }),
  );

  const lapisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x24557e,
      roughness: 0.62,
      metalness: 0.08,
    }),
  );

  const friezeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.friezeMap,
      roughness: 0.72,
      metalness: 0.06,
    }),
  );

  const bronzeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8e6935,
      roughness: 0.34,
      metalness: 0.86,
    }),
  );

  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9a84c,
      roughness: 0.24,
      metalness: 0.92,
    }),
  );

  // 1. Extended outdoor desert basin terrain (no floating box!)
  const terrainGeo = trackGeo(new THREE.CircleGeometry(180, 48));
  terrainGeo.rotateX(-Math.PI / 2);
  const terrain = new THREE.Mesh(terrainGeo, desertMat);
  terrain.position.y = -0.06;
  terrain.receiveShadow = true;
  group.add(terrain);

  // 2. Stepped stone plaza surrounding the circular dueling pit
  const outerPlazaGeo = trackGeo(new THREE.CylinderGeometry(18.5, 19.2, 0.08, 48));
  const outerPlaza = new THREE.Mesh(outerPlazaGeo, paleStoneMat);
  outerPlaza.position.y = -0.04;
  outerPlaza.receiveShadow = true;
  group.add(outerPlaza);

  // 3. Circular sunlit dueling sand ring (offset Y cleanly to prevent Z-fighting)
  const sandGeo = trackGeo(new THREE.CylinderGeometry(11.6, 11.6, 0.06, 56));
  const sandRing = new THREE.Mesh(sandGeo, sandMat);
  sandRing.position.y = -0.015;
  sandRing.receiveShadow = true;
  group.add(sandRing);

  // Subtle carved brass-stone inlaid compass ring inside the sand
  const innerRingGeo = trackGeo(new THREE.RingGeometry(4.1, 4.35, 56));
  innerRingGeo.rotateX(-Math.PI / 2);
  const innerRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb99457,
      roughness: 0.72,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
  innerRing.position.y = 0.018;
  innerRing.receiveShadow = true;
  group.add(innerRing);

  const outerInlayGeo = trackGeo(new THREE.RingGeometry(10.75, 11.15, 56));
  outerInlayGeo.rotateX(-Math.PI / 2);
  const outerInlay = new THREE.Mesh(outerInlayGeo, darkStoneMat);
  outerInlay.position.y = 0.02;
  outerInlay.receiveShadow = true;
  group.add(outerInlay);

  // 4. Circular carved stone parapet wall framing the dueling ring
  const segCount = 24;
  const ringR = 11.85;
  const wallSegGeo = trackGeo(new THREE.BoxGeometry(3.15, 1.55, 0.88));
  const capGeo = trackGeo(new THREE.BoxGeometry(3.22, 0.24, 1.06));
  const merlonGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.42, 0.56));

  for (let i = 0; i < segCount; i++) {
    // Leave two ceremonial opposite entry gateways
    if (i === 0 || i === 12) continue;
    const angle = (i / segCount) * Math.PI * 2;
    const segGroup = new THREE.Group();
    segGroup.position.set(Math.sin(angle) * ringR, 0, Math.cos(angle) * ringR);
    segGroup.rotation.y = angle;

    const wall = new THREE.Mesh(wallSegGeo, stoneMat);
    wall.position.y = 0.775;
    wall.castShadow = true;
    wall.receiveShadow = true;
    segGroup.add(wall);

    const cap = new THREE.Mesh(capGeo, paleStoneMat);
    cap.position.y = 1.66;
    cap.castShadow = true;
    cap.receiveShadow = true;
    segGroup.add(cap);

    // Stepped Persian crenellations every alternate segment
    for (let m = -1; m <= 1; m += 2) {
      const merlon = new THREE.Mesh(merlonGeo, paleStoneMat);
      merlon.position.set(m * 0.82, 1.98, 0);
      merlon.castShadow = true;
      segGroup.add(merlon);
    }

    group.add(segGroup);
  }

  // 5. Eight ornate bronze tripod braziers around the parapet rim
  const brazierAngles = [0.22, 0.85, 1.57, 2.3, 2.92, 3.65, 4.71, 5.45];
  const bowlGeo = trackGeo(new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.28, 0.02),
    new THREE.Vector2(0.46, 0.18),
    new THREE.Vector2(0.52, 0.3),
    new THREE.Vector2(0.44, 0.32),
    new THREE.Vector2(0.2, 0.1),
  ], 16));
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.06, 1.12, 8));
  const emberGeo = trackGeo(new THREE.SphereGeometry(0.26, 10, 8));
  const flameGeo = trackGeo(new THREE.ConeGeometry(0.22, 0.64, 8));
  const flameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffaa3b,
      transparent: true,
      opacity: 0.9,
    }),
  );
  const emberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b1808,
      emissive: 0xff5a1a,
      emissiveIntensity: 2.2,
      roughness: 0.9,
    }),
  );

  for (let i = 0; i < brazierAngles.length; i++) {
    const a = brazierAngles[i];
    const br = new THREE.Group();
    br.position.set(Math.sin(a) * 10.65, 0, Math.cos(a) * 10.65);

    for (let l = 0; l < 3; l++) {
      const la = (l / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(legGeo, bronzeMat);
      leg.position.set(Math.cos(la) * 0.22, 0.54, Math.sin(la) * 0.22);
      leg.rotation.z = -Math.cos(la) * 0.14;
      leg.rotation.x = Math.sin(la) * 0.14;
      leg.castShadow = true;
      br.add(leg);
    }
    const bowl = new THREE.Mesh(bowlGeo, bronzeMat);
    bowl.position.y = 1.0;
    bowl.castShadow = true;
    br.add(bowl);

    const coals = new THREE.Mesh(emberGeo, emberMat);
    coals.scale.set(1.2, 0.45, 1.2);
    coals.position.y = 1.24;
    br.add(coals);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.y = 1.56;
    br.add(flame);
    flames.push({ mesh: flame, phase: i * 1.17, baseY: 1.56 });

    group.add(br);
  }

  // 6. Grand Apadana Palace Colonnade rising behind the dueling ring (-Z)
  const palace = new THREE.Group();
  palace.position.set(0, 0, -24.5);

  // Stepped limestone terrace plinth
  const terraceGeo = trackGeo(new THREE.BoxGeometry(36, 2.4, 15));
  const terrace = new THREE.Mesh(terraceGeo, stoneMat);
  terrace.position.set(0, 1.2, 0);
  terrace.receiveShadow = true;
  terrace.castShadow = true;
  palace.add(terrace);

  // Ceremonial central staircase leading down toward courtyard
  for (let s = 0; s < 5; s++) {
    const stepGeo = trackGeo(new THREE.BoxGeometry(11 - s * 0.3, 0.45, 1.4));
    const step = new THREE.Mesh(stepGeo, paleStoneMat);
    step.position.set(0, 0.22 + s * 0.42, 8.2 + (4 - s) * 0.9);
    step.receiveShadow = true;
    step.castShadow = true;
    palace.add(step);
  }

  // Fluted Apadana columns (front row + rear shadow row)
  const colShaftGeo = trackGeo(new THREE.CylinderGeometry(0.62, 0.72, 10.6, 20));
  const colBaseGeo = trackGeo(new THREE.CylinderGeometry(0.95, 1.12, 0.72, 16));
  const colCapGeo = trackGeo(new THREE.BoxGeometry(1.9, 1.15, 1.55));
  const colGoldRingGeo = trackGeo(new THREE.TorusGeometry(0.76, 0.11, 8, 20));
  colGoldRingGeo.rotateX(Math.PI / 2);

  for (let row = 0; row < 2; row++) {
    const zPos = row === 0 ? 4.8 : -0.6;
    for (let i = 0; i < 8; i++) {
      const xPos = -14 + i * 4.0;
      const col = new THREE.Group();
      col.position.set(xPos, 2.4, zPos);

      const base = new THREE.Mesh(colBaseGeo, lapisMat);
      base.position.y = 0.36;
      base.castShadow = true;
      base.receiveShadow = true;
      col.add(base);

      const shaft = new THREE.Mesh(colShaftGeo, flutedMat);
      shaft.position.y = 6.0;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      col.add(shaft);

      const ring = new THREE.Mesh(colGoldRingGeo, goldMat);
      ring.position.y = 11.1;
      col.add(ring);

      // Stylized double-bull capital silhouette
      const cap = new THREE.Mesh(colCapGeo, lapisMat);
      cap.position.y = 11.82;
      cap.castShadow = true;
      col.add(cap);

      const bullLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.65, 1.95)), goldMat);
      bullLeft.position.set(-0.62, 12.18, 0);
      col.add(bullLeft);
      const bullRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.65, 1.95)), goldMat);
      bullRight.position.set(0.62, 12.18, 0);
      col.add(bullRight);

      palace.add(col);
    }
  }

  // Deep portico back wall so shadows feel architectural and monumental
  const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(34, 12.5, 2.2)), darkStoneMat);
  backWall.position.set(0, 8.65, -5.8);
  backWall.receiveShadow = true;
  palace.add(backWall);

  // Entablature roof beam + crimson/lapis/gold Achaemenid frieze
  const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(35.6, 1.65, 14.2)), stoneMat);
  beam.position.set(0, 15.65, 0.4);
  beam.castShadow = true;
  palace.add(beam);

  const frieze = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(35.8, 1.25, 0.25)), friezeMat);
  frieze.position.set(0, 15.72, 7.52);
  palace.add(frieze);

  const cornice = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36.4, 0.65, 15.0)), goldMat);
  cornice.position.set(0, 16.75, 0.4);
  palace.add(cornice);

  // Palace roof stepped merlons
  const roofMerlonGeo = trackGeo(new THREE.BoxGeometry(0.85, 0.85, 0.42));
  for (let x = -16; x <= 16; x += 2.2) {
    const m = new THREE.Mesh(roofMerlonGeo, paleStoneMat);
    m.position.set(x, 17.48, 7.3);
    palace.add(m);
  }
  group.add(palace);

  // 7. Monumental Lamassu Gate of All Nations flanking the east side (+X)
  const gate = new THREE.Group();
  gate.position.set(22.5, 0, -4.5);
  gate.rotation.y = -Math.PI * 0.42;

  for (const side of [-1, 1]) {
    const pier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 9.8, 3.8)), stoneMat);
    pier.position.set(side * 4.1, 4.9, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    gate.add(pier);

    // Winged bull guardian relief block projecting forward
    const bullBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 2.8, 3.9)), paleStoneMat);
    bullBody.position.set(side * 3.1, 2.2, 1.6);
    bullBody.castShadow = true;
    gate.add(bullBody);

    const bullWing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 2.2, 2.6)), goldMat);
    bullWing.position.set(side * 2.25, 2.75, 1.3);
    gate.add(bullWing);

    const bullHead = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.58, 0.62, 1.35, 10)), paleStoneMat);
    bullHead.position.set(side * 3.1, 4.05, 3.1);
    gate.add(bullHead);
  }
  const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.2, 1.6, 4.1)), stoneMat);
  lintel.position.set(0, 10.4, 0);
  lintel.castShadow = true;
  gate.add(lintel);
  const gateFrieze = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.3, 0.9, 0.25)), friezeMat);
  gateFrieze.position.set(0, 10.4, 2.08);
  gate.add(gateFrieze);
  group.add(gate);

  // 8. Tall ceremonial Persian banners (crimson, lapis blue, ochre gold)
  const bannerSpecs: Array<{ x: number; z: number; yaw: number; tex: THREE.CanvasTexture; h: number }> = [
    { x: -12.6, z: -4.2, yaw: 0.45, tex: textures.bannerCrimson, h: 4.4 },
    { x: 12.6, z: -4.2, yaw: -0.45, tex: textures.bannerLapis, h: 4.4 },
    { x: -11.4, z: 7.4, yaw: 2.35, tex: textures.bannerOchre, h: 4.1 },
    { x: 11.4, z: 7.4, yaw: -2.35, tex: textures.bannerCrimson, h: 4.1 },
    { x: -7.2, z: -13.2, yaw: 0.15, tex: textures.bannerLapis, h: 5.0 },
    { x: 7.2, z: -13.2, yaw: -0.15, tex: textures.bannerOchre, h: 5.0 },
  ];
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 5.8, 8));
  const finialGeo = trackGeo(new THREE.OctahedronGeometry(0.24, 0));

  for (let i = 0; i < bannerSpecs.length; i++) {
    const spec = bannerSpecs[i];
    const bGroup = new THREE.Group();
    bGroup.position.set(spec.x, 0, spec.z);
    bGroup.rotation.y = spec.yaw;

    const pole = new THREE.Mesh(poleGeo, bronzeMat);
    pole.position.y = 2.9;
    pole.castShadow = true;
    bGroup.add(pole);

    const bar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 1.45, 8)), goldMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = 5.42;
    bGroup.add(bar);

    const finial = new THREE.Mesh(finialGeo, goldMat);
    finial.position.y = 5.95;
    bGroup.add(finial);

    const clothGeo = trackGeo(new THREE.PlaneGeometry(1.26, spec.h * 0.65, 6, 12));
    const clothMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: spec.tex,
        roughness: 0.85,
        metalness: 0.04,
        side: THREE.DoubleSide,
      }),
    );
    const cloth = new THREE.Mesh(clothGeo, clothMat);
    cloth.position.y = 5.38 - (spec.h * 0.65) / 2;
    cloth.castShadow = true;
    bGroup.add(cloth);
    banners.push({ mesh: cloth, phase: i * 1.4 });
    group.add(bGroup);
  }

  // 9. Distant stratified sandstone cliffs (Kuh-e Rahmat mountain backdrop)
  const cliffMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc09868,
      roughness: 0.94,
      metalness: 0.0,
    }),
  );
  const cliffSpecs = [
    { x: -36, z: -64, sx: 48, sy: 26, sz: 22, ry: 0.14 },
    { x: 10, z: -72, sx: 58, sy: 34, sz: 24, ry: -0.06 },
    { x: 54, z: -58, sx: 44, sy: 23, sz: 22, ry: -0.35 },
    { x: -64, z: -26, sx: 36, sy: 18, sz: 28, ry: 0.95 },
    { x: 68, z: -18, sx: 38, sy: 17, sz: 26, ry: -1.0 },
  ];
  for (const cs of cliffSpecs) {
    const geo = trackGeo(new THREE.DodecahedronGeometry(1, 1));
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vy = pos.getY(i);
      const flatTop = vy > 0.35 ? 0.35 + (vy - 0.35) * 0.35 : vy;
      const noise = 1 + Math.sin(pos.getX(i) * 4.2 + pos.getZ(i) * 3.1) * 0.12;
      pos.setXYZ(i, pos.getX(i) * cs.sx * 0.55 * noise, Math.max(0, (flatTop + 0.55) * cs.sy * 0.8), pos.getZ(i) * cs.sz * 0.55 * noise);
    }
    geo.computeVertexNormals();
    const cliff = new THREE.Mesh(geo, cliffMat);
    cliff.position.set(cs.x, -1.5, cs.z);
    cliff.rotation.y = cs.ry;
    cliff.receiveShadow = true;
    group.add(cliff);
  }

  // 10. Instanced Cypress Trees framing the garden oasis around the arena
  const cypressCount = 28;
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.24, 1.8, 7));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c432b, roughness: 0.95 }));
  const canopyGeo = trackGeo(new THREE.ConeGeometry(1.15, 7.6, 8));
  const canopyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b5835, roughness: 0.88 }));

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, cypressCount);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, cypressCount);
  trunks.castShadow = true;
  canopies.castShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < cypressCount; i++) {
    const a = (i / cypressCount) * Math.PI * 2 + (i % 2) * 0.08;
    const dist = 24 + (i % 4) * 5.2;
    const tx = Math.sin(a) * dist;
    const tz = Math.cos(a) * dist;
    // Keep front camera clear & palace terrace unobstructed
    if (tz < -14 && Math.abs(tx) < 19) {
      dummy.position.set(tx < 0 ? -24 - (i % 3) * 3 : 24 + (i % 3) * 3, 0, tz);
    } else if (tz > 16 && Math.abs(tx) < 8) {
      dummy.position.set(tx < 0 ? -16 : 16, 0, tz);
    } else {
      dummy.position.set(tx, 0, tz);
    }
    const sc = 0.82 + (i % 5) * 0.12;
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.y = 4.2 * sc;
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.28 + (i % 3) * 0.02, 0.28, 0.26 + (i % 4) * 0.04);
    canopies.setColorAt(i, tint);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  group.add(trunks, canopies);

  // 11. Floating golden afternoon dust motes drifting across the sand ring
  const dustCount = 110;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const r = Math.random() * 14;
    const a = Math.random() * Math.PI * 2;
    dustPos[i * 3] = Math.cos(a) * r;
    dustPos[i * 3 + 1] = 0.4 + Math.random() * 4.6;
    dustPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xf7e1a8,
      size: 0.09,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  const dust = new THREE.Points(dustGeo, dustMat);
  group.add(dust);

  // Gentle vertex cloth flutter for banners & flame flicker
  const update = (elapsedSec: number) => {
    for (let i = 0; i < banners.length; i++) {
      const b = banners[i];
      const pos = b.mesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        const y = pos.getY(v);
        const drop = THREE.MathUtils.clamp((1.6 - y) / 3.2, 0, 1);
        const wave = Math.sin(elapsedSec * 2.8 + b.phase + y * 1.6) * 0.18 * drop;
        pos.setZ(v, wave);
      }
      pos.needsUpdate = true;
    }

    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      const flicker = 0.9 + Math.sin(elapsedSec * 14 + f.phase) * 0.14 + Math.cos(elapsedSec * 23 + f.phase) * 0.08;
      f.mesh.scale.set(0.95 + Math.sin(elapsedSec * 11 + f.phase) * 0.08, flicker, 0.95);
      f.mesh.position.y = f.baseY + (flicker - 1) * 0.25;
    }

    dust.rotation.y = elapsedSec * 0.03;
  };

  return {
    group,
    update,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
