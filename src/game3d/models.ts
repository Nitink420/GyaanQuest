import * as THREE from 'three';
import {
  createContactShadowTexture,
  createCourtyardRoughnessTexture,
  createCourtyardTileTexture,
  createPlaqueTexture,
} from './textures';

export interface RoverRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  turbine: THREE.Group;
  thrusterGlows: THREE.Mesh[];
  hullMaterial: THREE.MeshStandardMaterial;
}

export interface BeaconRig {
  root: THREE.Group;
  crystal: THREE.Mesh;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  plaqueMesh: THREE.Mesh;
  optionIndex: number;
  baseX: number;
  baseZ: number;
}

export interface SentinelRig {
  root: THREE.Group;
  body: THREE.Group;
  spikesRing: THREE.Mesh;
  telegraphRing: THREE.Mesh;
  telegraphMat: THREE.MeshBasicMaterial;
  patrolCenter: THREE.Vector2;
  patrolRadius: number;
  patrolSpeed: number;
  phase: number;
  dashTimer: number;
  dashState: 'patrol' | 'windup' | 'dash';
  dashDir: THREE.Vector2;
}

export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  if (dist <= 23.5) return 0;
  const blend = Math.min(1, (dist - 23.5) / 28);
  const hill =
    Math.sin(x * 0.09) * Math.cos(z * 0.08) * 3.8 +
    Math.sin((x + z) * 0.05) * 2.4 +
    Math.max(0, (dist - 36) * 0.16);
  return Math.max(0, hill * blend);
}

/**
 * 9-Part Composite Hero Model: GyaanQuest Knowledge Rover / Wind-Glider
 */
export function buildKnowledgeRover(
  isSoftwareGl: boolean,
  shadowTex: THREE.Texture,
): RoverRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.85;
  root.add(bodyGroup);

  // Materials with >=0.25 roughness separation & distinct metalness
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x5146e5,
    roughness: 0.34,
    metalness: 0.25,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xffc857,
    roughness: 0.16,
    metalness: 0.88,
  });
  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x20243a,
    roughness: 0.62,
    metalness: 0.55,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: 0x8065f5,
    roughness: 0.45,
    metalness: 0.2,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff6ff,
    roughness: 0.06,
    metalness: 0.05,
    clearcoat: 1.0,
    ior: 1.5,
    thickness: 0.6,
    transmission: isSoftwareGl ? 0 : 0.72,
    transparent: true,
    opacity: isSoftwareGl ? 0.42 : 1.0,
    depthWrite: false,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x36b879,
    emissive: 0x269e63,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.1,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffc857,
    emissive: 0xff9f1c,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.1,
  });

  // 1. Primary Silhouette: Beveled delta glider chassis (ExtrudeGeometry)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 1.35);
  hullShape.lineTo(1.05, -0.75);
  hullShape.lineTo(0.45, -1.05);
  hullShape.lineTo(-0.45, -1.05);
  hullShape.lineTo(-1.05, -0.75);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.08,
    bevelSegments: 3,
  });
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.center();
  const hullMesh = new THREE.Mesh(hullGeo, hullMat);
  hullMesh.castShadow = !isSoftwareGl;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  // 2. Brass nose crest & spine trim
  const noseGeo = new THREE.ConeGeometry(0.24, 0.75, 6);
  noseGeo.rotateX(-Math.PI / 2);
  const noseMesh = new THREE.Mesh(noseGeo, brassMat);
  noseMesh.position.set(0, 0.05, -1.22);
  noseMesh.castShadow = !isSoftwareGl;
  bodyGroup.add(noseMesh);

  // 3. Cockpit collar ring (Torus)
  const collarGeo = new THREE.TorusGeometry(0.42, 0.06, 12, 28);
  collarGeo.rotateX(Math.PI / 2);
  const collarMesh = new THREE.Mesh(collarGeo, brassMat);
  collarMesh.position.set(0, 0.22, -0.1);
  bodyGroup.add(collarMesh);

  // 4. Inner glowing pilot energy gyro
  const coreGeo = new THREE.OctahedronGeometry(0.2, 1);
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.position.set(0, 0.34, -0.1);
  bodyGroup.add(coreMesh);

  // 5. Outer optical canopy dome
  const canopyGeo = new THREE.SphereGeometry(0.4, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.65);
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  canopyMesh.position.set(0, 0.22, -0.1);
  canopyMesh.renderOrder = 2;
  bodyGroup.add(canopyMesh);

  // 6 & 7. Port & Starboard LatheGeometry wing-mounted thruster pods + glow rings
  const podProfile = [
    new THREE.Vector2(0.01, -0.52),
    new THREE.Vector2(0.16, -0.45),
    new THREE.Vector2(0.2, 0.05),
    new THREE.Vector2(0.15, 0.45),
    new THREE.Vector2(0.11, 0.52),
  ];
  const podGeo = new THREE.LatheGeometry(podProfile, 16);
  podGeo.rotateX(Math.PI / 2);

  const glowGeo = new THREE.TorusGeometry(0.12, 0.035, 10, 20);
  const thrusterGlows: THREE.Mesh[] = [];

  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(podGeo, gunmetalMat);
    pod.position.set(side * 0.78, -0.04, 0.35);
    pod.castShadow = !isSoftwareGl;
    bodyGroup.add(pod);

    const glow = new THREE.Mesh(glowGeo, glowMat);
    glow.position.set(side * 0.78, -0.04, 0.88);
    bodyGroup.add(glow);
    thrusterGlows.push(glow);
  }

  // 8. Dorsal stabilizer tail fin
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.42, 0);
  finShape.lineTo(0.55, 0.46);
  finShape.lineTo(0.22, 0.46);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  finGeo.rotateY(Math.PI / 2);
  finGeo.center();
  const finMesh = new THREE.Mesh(finGeo, finMat);
  finMesh.position.set(0, 0.36, 0.68);
  bodyGroup.add(finMesh);

  // 9. Spinning brass rear wind-turbine rotor
  const turbine = new THREE.Group();
  turbine.position.set(0, 0.05, 1.06);
  const hubGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.14, 12);
  hubGeo.rotateX(Math.PI / 2);
  turbine.add(new THREE.Mesh(hubGeo, brassMat));

  const bladeGeo = new THREE.BoxGeometry(0.06, 0.36, 0.025);
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(bladeGeo, brassMat);
    const angle = (i * Math.PI * 2) / 3;
    blade.position.set(Math.cos(angle) * 0.18, Math.sin(angle) * 0.18, 0);
    blade.rotation.z = angle + Math.PI / 2;
    blade.rotation.x = 0.25;
    turbine.add(blade);
  }
  bodyGroup.add(turbine);

  // Soft grounded radial contact shadow at y = 0.02
  const shadowGeo = new THREE.PlaneGeometry(2.6, 2.6);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  return {
    root,
    bodyGroup,
    turbine,
    thrusterGlows,
    hullMaterial: hullMat,
  };
}

/**
 * 5-Part Composite Collectible Beacon: Stone pedestal + Crystal + Astrolabe Rings + Crisp Plaque
 */
export function buildKnowledgeBeacon(
  optionIndex: number,
  label: string,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  shadowTex: THREE.Texture,
): BeaconRig {
  const root = new THREE.Group();

  const plinthProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(1.05, 0),
    new THREE.Vector2(0.92, 0.22),
    new THREE.Vector2(0.65, 0.34),
    new THREE.Vector2(0.75, 0.48),
    new THREE.Vector2(0, 0.48),
  ];
  const plinthGeo = new THREE.LatheGeometry(plinthProfile, 20);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0xd6cbb5,
    roughness: 0.85,
    metalness: 0.05,
  });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.castShadow = !isSoftwareGl;
  plinth.receiveShadow = true;
  root.add(plinth);

  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.75,
    roughness: 0.14,
    metalness: 0.25,
  });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.56, 0), crystalMat);
  crystal.position.y = 1.65;
  crystal.castShadow = !isSoftwareGl;
  root.add(crystal);

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffc857,
    roughness: 0.18,
    metalness: 0.88,
  });
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.05, 12, 32), ringMat);
  outerRing.position.y = 1.65;
  root.add(outerRing);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.035, 10, 28), ringMat);
  innerRing.position.y = 1.65;
  innerRing.rotation.x = Math.PI / 3;
  root.add(innerRing);

  const plaqueTex = createPlaqueTexture(label, maxAnisotropy);
  const plaqueMat = new THREE.MeshBasicMaterial({
    map: plaqueTex,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const plaqueMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 1.1), plaqueMat);
  plaqueMesh.position.y = 3.2;
  root.add(plaqueMesh);

  const shadowGeo = new THREE.PlaneGeometry(2.4, 2.4);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    }),
  );
  shadow.position.y = 0.025;
  root.add(shadow);

  return {
    root,
    crystal,
    outerRing,
    innerRing,
    plaqueMesh,
    optionIndex,
    baseX: 0,
    baseZ: 0,
  };
}

/**
 * 5-Part Sentinel Drone Hazard with Ground Windup Telegraph Ring
 */
export function buildSentinelHazard(
  isSoftwareGl: boolean,
  shadowTex: THREE.Texture,
): SentinelRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.1;
  root.add(body);

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x20243a,
    roughness: 0.35,
    metalness: 0.72,
  });
  const crimsonMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    emissive: 0x9f1239,
    emissiveIntensity: 0.65,
    roughness: 0.22,
    metalness: 0.8,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xffc857,
    emissive: 0xff6b35,
    emissiveIntensity: 1.5,
    roughness: 0.15,
    metalness: 0.1,
  });

  // 1. Obsidian core
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 0), coreMat);
  core.castShadow = !isSoftwareGl;
  body.add(core);

  // 2. Spiked rotating collar
  const spikesRing = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.08, 8, 24), crimsonMat);
  spikesRing.rotation.x = Math.PI / 2;
  body.add(spikesRing);

  // 3. 4 orbital guard fins around ring
  const vaneGeo = new THREE.ConeGeometry(0.14, 0.42, 4);
  for (let i = 0; i < 4; i++) {
    const vane = new THREE.Mesh(vaneGeo, crimsonMat);
    const a = (i * Math.PI) / 2;
    vane.position.set(Math.cos(a) * 0.96, 0, Math.sin(a) * 0.96);
    vane.rotation.z = -Math.PI / 2;
    vane.rotation.y = -a;
    spikesRing.add(vane);
  }

  // 4. Sensor eye
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), eyeMat);
  eye.position.set(0, 0.12, 0.52);
  body.add(eye);

  // 5. Ground Telegraph Ring (flashes brighter during windup before dash)
  const telegraphGeo = new THREE.RingGeometry(1.1, 1.38, 32);
  telegraphGeo.rotateX(-Math.PI / 2);
  const telegraphMat = new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const telegraphRing = new THREE.Mesh(telegraphGeo, telegraphMat);
  telegraphRing.position.y = 0.03;
  root.add(telegraphRing);

  const shadowGeo = new THREE.PlaneGeometry(2.1, 2.1);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  shadow.position.y = 0.02;
  root.add(shadow);

  return {
    root,
    body,
    spikesRing,
    telegraphRing,
    telegraphMat,
    patrolCenter: new THREE.Vector2(0, 0),
    patrolRadius: 6,
    patrolSpeed: 1.1,
    phase: 0,
    dashTimer: 3.5,
    dashState: 'patrol',
    dashDir: new THREE.Vector2(1, 0),
  };
}

/**
 * 5-Part Stylized Perimeter Tree (bottom-center pivot y=0)
 */
export function buildStylizedTree(
  scaleFactor: number,
  isSoftwareGl: boolean,
  shadowTex: THREE.Texture,
): THREE.Group {
  const tree = new THREE.Group();

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x6d4c3d,
    roughness: 0.9,
    metalness: 0.02,
  });
  const leafDarkMat = new THREE.MeshStandardMaterial({
    color: 0x2d6a4f,
    roughness: 0.78,
    metalness: 0.04,
  });
  const leafBrightMat = new THREE.MeshStandardMaterial({
    color: 0x40916c,
    roughness: 0.72,
    metalness: 0.05,
  });

  // 1. Lathe trunk
  const trunkProfile = [
    new THREE.Vector2(0.45, 0),
    new THREE.Vector2(0.32, 0.8),
    new THREE.Vector2(0.24, 2.2),
    new THREE.Vector2(0.16, 3.2),
  ];
  const trunk = new THREE.Mesh(new THREE.LatheGeometry(trunkProfile, 10), trunkMat);
  trunk.castShadow = !isSoftwareGl;
  tree.add(trunk);

  // 2. Side limb
  const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 1.5, 8), trunkMat);
  limb.position.set(0.5, 2.1, 0.15);
  limb.rotation.z = -0.58;
  tree.add(limb);

  // 3-5. Multi-crown foliage clusters
  const crownMain = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 1), leafDarkMat);
  crownMain.position.set(0, 3.8, 0);
  crownMain.scale.set(1.1, 0.85, 1.1);
  crownMain.castShadow = !isSoftwareGl;
  tree.add(crownMain);

  const crownRight = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 1), leafBrightMat);
  crownRight.position.set(0.95, 3.05, 0.25);
  tree.add(crownRight);

  const crownTop = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 1), leafBrightMat);
  crownTop.position.set(-0.45, 4.45, -0.2);
  tree.add(crownTop);

  const shadowGeo = new THREE.PlaneGeometry(3.4, 3.4);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    }),
  );
  shadow.position.y = 0.02;
  tree.add(shadow);

  tree.scale.setScalar(scaleFactor);
  return tree;
}

/**
 * 4-Part Carved Sandstone Archway Landmark
 */
export function buildStoneArchway(isSoftwareGl: boolean): THREE.Group {
  const arch = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd9cbb8,
    roughness: 0.82,
    metalness: 0.05,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xffc857,
    roughness: 0.2,
    metalness: 0.85,
  });

  const pillarProfile = [
    new THREE.Vector2(0.55, 0),
    new THREE.Vector2(0.55, 0.4),
    new THREE.Vector2(0.36, 0.55),
    new THREE.Vector2(0.32, 3.6),
    new THREE.Vector2(0.46, 3.9),
    new THREE.Vector2(0.46, 4.15),
  ];
  const pillarGeo = new THREE.LatheGeometry(pillarProfile, 12);

  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, stoneMat);
    pillar.position.set(side * 2.2, 0, 0);
    pillar.castShadow = !isSoftwareGl;
    pillar.receiveShadow = true;
    arch.add(pillar);
  }

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.65, 0.95), stoneMat);
  lintel.position.set(0, 4.45, 0);
  lintel.castShadow = !isSoftwareGl;
  arch.add(lintel);

  const medallion = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.08, 10, 24), trimMat);
  medallion.position.set(0, 5.15, 0);
  arch.add(medallion);

  return arch;
}

export interface EnvironmentRefs {
  motes: THREE.InstancedMesh;
  moteBase: Array<{ x: number; y: number; z: number; speed: number; phase: number }>;
  shadowTexture: THREE.Texture;
}

export function buildArenaEnvironment(
  scene: THREE.Scene,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): EnvironmentRefs {
  const shadowTexture = createContactShadowTexture();

  // 1. Extended rolling horizon terrain (no floating box walls)
  const terrainGeo = new THREE.PlaneGeometry(190, 190, 64, 64);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, groundHeightAt(x, z));
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0x7ba05b,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);

  // 2. Central Carved Sandstone Courtyard (radius 22.5, offset y = 0.02 to prevent Z-fighting)
  const tileColorTex = createCourtyardTileTexture(maxAnisotropy);
  const tileRoughTex = createCourtyardRoughnessTexture();
  const courtyardGeo = new THREE.CylinderGeometry(22.5, 23.0, 0.14, 64);
  const courtyardMat = new THREE.MeshStandardMaterial({
    map: tileColorTex,
    roughnessMap: tileRoughTex,
    roughness: 0.8,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const courtyard = new THREE.Mesh(courtyardGeo, courtyardMat);
  courtyard.position.y = -0.05;
  courtyard.receiveShadow = true;
  scene.add(courtyard);

  // Indigo & Brass Courtyard Border Ring
  const borderRing = new THREE.Mesh(
    new THREE.RingGeometry(21.4, 22.4, 64),
    new THREE.MeshStandardMaterial({
      color: 0x5146e5,
      roughness: 0.45,
      metalness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  borderRing.rotation.x = -Math.PI / 2;
  borderRing.position.y = 0.03;
  scene.add(borderRing);

  // 3. Four Monument Stone Archways at N, S, E, W perimeter
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const arch = buildStoneArchway(isSoftwareGl);
    arch.position.set(Math.cos(angle) * 23.8, 0, Math.sin(angle) * 23.8);
    arch.rotation.y = -angle + Math.PI / 2;
    scene.add(arch);
  }

  // 4. Natural Perimeter Ring of 16 Composite Trees
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 + 0.18;
    const radius = 27 + (i % 3) * 4.5;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const tree = buildStylizedTree(0.85 + (i % 4) * 0.15, isSoftwareGl, shadowTexture);
    tree.position.set(x, groundHeightAt(x, z), z);
    tree.rotation.y = i * 1.1;
    scene.add(tree);
  }

  // 5. InstancedMesh of 48 Sculpted Perimeter Boulders (±15% scale & tint variation)
  const rockGeo = new THREE.DodecahedronGeometry(0.9, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.06,
  });
  const rockCount = 48;
  const rockInstanced = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInstanced.castShadow = !isSoftwareGl;
  rockInstanced.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const rockColor = new THREE.Color();
  const palette = [0x9e9589, 0x878077, 0xb2a596, 0x7c7872];

  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + (i % 2) * 0.08;
    const radius = 24.4 + (i % 5) * 3.2;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = groundHeightAt(x, z);

    const sx = 0.85 + ((i * 19) % 30) / 100;
    const sy = 0.65 + ((i * 13) % 30) / 100;
    const sz = 0.85 + ((i * 23) % 30) / 100;

    dummy.position.set(x, y + sy * 0.45, z);
    dummy.rotation.set(i * 0.3, i * 0.7, i * 0.2);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInstanced.setMatrixAt(i, dummy.matrix);

    rockColor.setHex(palette[i % palette.length]);
    rockInstanced.setColorAt(i, rockColor);
  }
  rockInstanced.instanceMatrix.needsUpdate = true;
  if (rockInstanced.instanceColor) rockInstanced.instanceColor.needsUpdate = true;
  rockInstanced.computeBoundingSphere();
  scene.add(rockInstanced);

  // 6. InstancedMesh of 56 Ambient Golden Knowledge Motes
  const moteGeo = new THREE.OctahedronGeometry(0.11, 0);
  const moteMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.82,
  });
  const moteCount = 56;
  const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
  motes.frustumCulled = false;

  const moteBase: Array<{ x: number; y: number; z: number; speed: number; phase: number }> = [];
  for (let i = 0; i < moteCount; i++) {
    const angle = (i / moteCount) * Math.PI * 2;
    const radius = 4 + (i % 9) * 2.1;
    const item = {
      x: Math.cos(angle) * radius,
      y: 1.2 + (i % 6) * 0.65,
      z: Math.sin(angle) * radius,
      speed: 0.8 + (i % 5) * 0.25,
      phase: i * 0.7,
    };
    moteBase.push(item);
    dummy.position.set(item.x, item.y, item.z);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    motes.setMatrixAt(i, dummy.matrix);
  }
  motes.instanceMatrix.needsUpdate = true;
  scene.add(motes);

  return { motes, moteBase, shadowTexture };
}

export { createContactShadowTexture };
