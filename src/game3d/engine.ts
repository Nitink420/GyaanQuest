import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gameAudio } from './audio';
import {
  buildArenaEnvironment,
  buildKnowledgeBeacon,
  buildKnowledgeRover,
  buildSentinelHazard,
  type BeaconRig,
  type RoverRig,
  type SentinelRig,
} from './models';
import { pickQuestRun, type GameQuestItem } from './questions';

export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';
export type CameraPreset = 'chase' | 'overhead' | 'orbit';
export type AtmospherePreset = 'dawn' | 'twilight' | 'courtyard';

export interface GameHudSnapshot {
  phase: GamePhase;
  stage: number;
  totalStages: number;
  score: number;
  combo: number;
  maxCombo: number;
  shields: number;
  maxShields: number;
  correctCount: number;
  attemptsCount: number;
  boostReadyPct: number;
  currentQuest: GameQuestItem | null;
  feedbackBanner: { textEn: string; textHi: string; tone: 'success' | 'danger' | 'info' } | null;
  cameraPreset: CameraPreset;
  atmosphere: AtmospherePreset;
  contextLost: boolean;
}

export interface Gyaan3DEngineHandle {
  startGame: () => void;
  togglePause: () => void;
  resumeGame: () => void;
  returnToTitle: () => void;
  setCameraPreset: (preset: CameraPreset) => void;
  cycleCameraPreset: () => void;
  setAtmosphere: (preset: AtmospherePreset) => void;
  setVirtualMove: (x: number, y: number) => void;
  triggerBoost: () => void;
  setLanguage: (lang: 'en' | 'hi') => void;
  dispose: () => void;
}

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _camDesiredPos = new THREE.Vector3();
const _camDesiredTarget = new THREE.Vector3();
const _dummy = new THREE.Object3D();

const ATMOSPHERES: Record<
  AtmospherePreset,
  {
    skyHex: number;
    fogDensity: number;
    keyHex: number;
    keyIntensity: number;
    hemiSkyHex: number;
    hemiGroundHex: number;
    hemiIntensity: number;
    rimHex: number;
  }
> = {
  dawn: {
    skyHex: 0xf4e3c8,
    fogDensity: 0.011,
    keyHex: 0xffe4b8,
    keyIntensity: 2.35,
    hemiSkyHex: 0x9ac6ff,
    hemiGroundHex: 0x5b4d3f,
    hemiIntensity: 0.95,
    rimHex: 0xffb36b,
  },
  twilight: {
    skyHex: 0x1d2342,
    fogDensity: 0.012,
    keyHex: 0xd9e4ff,
    keyIntensity: 2.0,
    hemiSkyHex: 0x6f7bf7,
    hemiGroundHex: 0x26293d,
    hemiIntensity: 0.9,
    rimHex: 0xffc857,
  },
  courtyard: {
    skyHex: 0xdcecfb,
    fogDensity: 0.009,
    keyHex: 0xfff5e0,
    keyIntensity: 2.5,
    hemiSkyHex: 0xaad4ff,
    hemiGroundHex: 0x686052,
    hemiIntensity: 1.05,
    rimHex: 0x8065f5,
  },
};

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl =
      (probe.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (probe.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

export function createGyaan3DEngine(
  container: HTMLElement,
  initialLang: 'en' | 'hi',
  onHudUpdate: (snapshot: GameHudSnapshot) => void,
): Gyaan3DEngineHandle {
  const isSoftwareGl = detectSoftwareWebGL();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(
    54,
    (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
    0.1,
    240,
  );
  camera.position.set(0, 7.5, 13.5);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.minDistance = 5;
  controls.maxDistance = 36;
  controls.enablePan = false;
  controls.target.set(0, 1.0, 0);

  let userControllingOrbit = false;
  const onControlsStart = () => {
    userControllingOrbit = true;
  };
  controls.addEventListener('start', onControlsStart);

  // 3-Point Studio Lighting Rig (1 shadow caster <= 3 limit)
  const keyLight = new THREE.DirectionalLight(0xffe4b8, 2.35);
  keyLight.position.set(18, 28, 16);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 75;
  keyLight.shadow.camera.left = -26;
  keyLight.shadow.camera.right = 26;
  keyLight.shadow.camera.top = 26;
  keyLight.shadow.camera.bottom = -26;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const hemiLight = new THREE.HemisphereLight(0x9ac6ff, 0x5b4d3f, 0.95);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0xffb36b, 0.9);
  rimLight.position.set(-16, 12, -18);
  scene.add(rimLight);

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const envRefs = buildArenaEnvironment(scene, maxAnisotropy, isSoftwareGl);
  const rover: RoverRig = buildKnowledgeRover(isSoftwareGl, envRefs.shadowTexture);
  scene.add(rover.root);

  // Pooled particle burst system (zero runtime allocations)
  const particlePool: BurstParticle[] = [];
  const pGeo = new THREE.OctahedronGeometry(0.18, 0);
  const pMatGold = new THREE.MeshBasicMaterial({ color: 0xffc857 });
  const pMatRed = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  for (let i = 0; i < 32; i++) {
    const mesh = new THREE.Mesh(pGeo, i % 2 === 0 ? pMatGold : pMatRed);
    mesh.visible = false;
    scene.add(mesh);
    particlePool.push({
      mesh,
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.6,
      active: false,
    });
  }

  // Mutable simulation state
  let currentLang: 'en' | 'hi' = initialLang;
  let phase: GamePhase = 'title';
  let atmosphere: AtmospherePreset = 'dawn';
  let cameraPreset: CameraPreset = 'chase';
  let contextLost = false;

  let quests: GameQuestItem[] = [];
  let stageIdx = 0;
  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let shields = 3;
  const maxShields = 3;
  let correctCount = 0;
  let attemptsCount = 0;

  let roverVelX = 0;
  let roverVelZ = 0;
  let roverYaw = Math.PI;
  let invulnTimer = 0;
  let boostActiveTimer = 0;
  let boostCooldownTimer = 0;
  let boostBufferTimer = 0;
  let hitstopTimer = 0;
  let shakeIntensity = 0;
  let flashTimer = 0;
  let feedbackTimer = 0;
  let feedbackBanner: GameHudSnapshot['feedbackBanner'] = null;
  let titleOrbitAngle = 0;

  let activeBeacons: BeaconRig[] = [];
  let activeSentinels: SentinelRig[] = [];

  const heldKeys = new Set<string>();
  let virtualMoveX = 0;
  let virtualMoveY = 0;

  function applyAtmosphere(preset: AtmospherePreset) {
    atmosphere = preset;
    const cfg = ATMOSPHERES[preset];
    scene.background = new THREE.Color(cfg.skyHex);
    scene.fog = new THREE.FogExp2(cfg.skyHex, cfg.fogDensity);
    keyLight.color.setHex(cfg.keyHex);
    keyLight.intensity = cfg.keyIntensity;
    hemiLight.color.setHex(cfg.hemiSkyHex);
    hemiLight.groundColor.setHex(cfg.hemiGroundHex);
    hemiLight.intensity = cfg.hemiIntensity;
    rimLight.color.setHex(cfg.rimHex);
  }
  applyAtmosphere('dawn');

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  function emitHud() {
    onHudUpdate({
      phase,
      stage: Math.min(quests.length || 5, stageIdx + 1),
      totalStages: quests.length || 5,
      score,
      combo,
      maxCombo,
      shields,
      maxShields,
      correctCount,
      attemptsCount,
      boostReadyPct:
        boostCooldownTimer <= 0 ? 100 : Math.max(0, Math.round((1 - boostCooldownTimer / 1.15) * 100)),
      currentQuest: quests[stageIdx] ?? null,
      feedbackBanner,
      cameraPreset,
      atmosphere,
      contextLost,
    });
  }

  function spawnParticleBurst(x: number, y: number, z: number, isSuccess: boolean) {
    let spawned = 0;
    for (const p of particlePool) {
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.45 + (spawned % 4) * 0.08;
      p.mesh.material = isSuccess ? pMatGold : pMatRed;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(1);
      p.mesh.visible = true;
      const angle = (spawned / 14) * Math.PI * 2;
      const speed = 4.5 + (spawned % 3) * 2.2;
      p.vel.set(Math.cos(angle) * speed, 3.8 + (spawned % 4) * 1.1, Math.sin(angle) * speed);
      spawned++;
      if (spawned >= 14) break;
    }
  }

  function clearStageEntities() {
    for (const b of activeBeacons) {
      scene.remove(b.root);
      b.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          const mat = m.material as THREE.Material;
          if ('map' in mat && (mat as THREE.MeshBasicMaterial).map && (mat as THREE.MeshBasicMaterial).map !== envRefs.shadowTexture) {
            (mat as THREE.MeshBasicMaterial).map?.dispose();
          }
          mat.dispose();
        }
      });
    }
    activeBeacons = [];

    for (const s of activeSentinels) {
      scene.remove(s.root);
      s.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
    }
    activeSentinels = [];
  }

  function spawnStage(index: number) {
    clearStageEntities();
    const q = quests[index];
    if (!q) return;

    const labels = currentLang === 'hi' ? q.optionsHi : q.optionsEn;
    const count = labels.length;
    const ringRadius = 13.8;
    let angleOffset = (index * Math.PI) / 5;
    // Choose an angular offset where no newly spawned beacon overlaps the rover's current position
    for (let tryIdx = 0; tryIdx < 8; tryIdx++) {
      const candidateOffset = (index * Math.PI) / 5 + (tryIdx * Math.PI) / 8;
      let minDist = Infinity;
      for (let i = 0; i < count; i++) {
        const a = candidateOffset + (i / count) * Math.PI * 2;
        const bx = Math.cos(a) * ringRadius;
        const bz = Math.sin(a) * ringRadius;
        const dist = Math.hypot(rover.root.position.x - bx, rover.root.position.z - bz);
        if (dist < minDist) minDist = dist;
      }
      if (minDist >= 4.8) {
        angleOffset = candidateOffset;
        break;
      }
    }

    for (let i = 0; i < count; i++) {
      const angle = angleOffset + (i / count) * Math.PI * 2;
      const bx = Math.cos(angle) * ringRadius;
      const bz = Math.sin(angle) * ringRadius;
      const beacon = buildKnowledgeBeacon(i, labels[i], maxAnisotropy, isSoftwareGl, envRefs.shadowTexture);
      beacon.baseX = bx;
      beacon.baseZ = bz;
      beacon.root.position.set(bx, 0, bz);
      scene.add(beacon.root);
      activeBeacons.push(beacon);
    }

    // Difficulty ramp: 2 sentinels in stages 1-2, 3 in stages 3-4, 4 in stage 5
    const sentinelCount = index >= 4 ? 4 : index >= 2 ? 3 : 2;
    for (let i = 0; i < sentinelCount; i++) {
      const s = buildSentinelHazard(isSoftwareGl, envRefs.shadowTexture);
      const pAngle = (i / sentinelCount) * Math.PI * 2 + 0.7;
      const centerDist = 7.5 + (i % 2) * 2.5;
      s.patrolCenter.set(Math.cos(pAngle) * centerDist, Math.sin(pAngle) * centerDist);
      s.patrolRadius = 4.2 + (i % 2) * 1.4;
      s.patrolSpeed = 1.15 + index * 0.18 + i * 0.1;
      s.phase = i * 1.7;
      s.dashTimer = 2.6 + i * 0.9;
      s.root.position.set(s.patrolCenter.x, 0, s.patrolCenter.y);
      scene.add(s.root);
      activeSentinels.push(s);
    }
  }

  function resetRoverToCenter() {
    rover.root.position.set(0, 0, 0);
    rover.root.rotation.set(0, Math.PI, 0);
    rover.bodyGroup.scale.set(1, 1, 1);
    rover.bodyGroup.rotation.set(0, 0, 0);
    roverVelX = 0;
    roverVelZ = 0;
    roverYaw = Math.PI;
  }

  function startGame() {
    quests = pickQuestRun(5);
    stageIdx = 0;
    score = 0;
    combo = 0;
    maxCombo = 0;
    shields = maxShields;
    correctCount = 0;
    attemptsCount = 0;
    invulnTimer = 1.0;
    boostActiveTimer = 0;
    boostCooldownTimer = 0;
    boostBufferTimer = 0;
    hitstopTimer = 0;
    shakeIntensity = 0;
    flashTimer = 0;
    feedbackBanner = {
      textEn: 'Fly to the glowing crystal with the right answer!',
      textHi: 'सही उत्तर वाले चमकते क्रिस्टल की ओर उड़ान भरें!',
      tone: 'info',
    };
    feedbackTimer = 3.2;

    resetRoverToCenter();
    spawnStage(0);
    phase = 'playing';
    userControllingOrbit = false;
    controls.enabled = cameraPreset === 'orbit';
    emitHud();
  }

  function returnToTitle() {
    clearStageEntities();
    resetRoverToCenter();
    phase = 'title';
    feedbackBanner = null;
    userControllingOrbit = false;
    controls.enabled = true;
    emitHud();
  }

  function togglePause() {
    if (phase === 'playing') {
      phase = 'paused';
      heldKeys.clear();
      emitHud();
    } else if (phase === 'paused') {
      phase = 'playing';
      emitHud();
    }
  }

  function resumeGame() {
    if (phase === 'paused') {
      phase = 'playing';
      emitHud();
    }
  }

  function setCameraPreset(preset: CameraPreset) {
    cameraPreset = preset;
    userControllingOrbit = false;
    controls.enabled = phase === 'title' || preset === 'orbit';
    emitHud();
  }

  function cycleCameraPreset() {
    const order: CameraPreset[] = ['chase', 'overhead', 'orbit'];
    const next = order[(order.indexOf(cameraPreset) + 1) % order.length];
    setCameraPreset(next);
  }

  function triggerBoost() {
    if (phase !== 'playing') return;
    boostBufferTimer = 0.14;
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (phase === 'playing' || phase === 'paused') {
        e.preventDefault();
        togglePause();
      }
      return;
    }
    if (e.code === 'Enter' && (phase === 'title' || phase === 'victory' || phase === 'gameover')) {
      e.preventDefault();
      startGame();
      return;
    }
    if (e.code === 'Space') {
      if (phase === 'title') {
        e.preventDefault();
        startGame();
        return;
      }
      if (phase === 'playing') {
        e.preventDefault();
        boostBufferTimer = 0.14;
        return;
      }
    }
    if (e.code === 'KeyC' && !e.repeat) {
      cycleCameraPreset();
      return;
    }
    heldKeys.add(e.code);
  }

  function handleKeyUp(e: KeyboardEvent) {
    heldKeys.delete(e.code);
  }

  function handleWindowBlur() {
    heldKeys.clear();
    virtualMoveX = 0;
    virtualMoveY = 0;
  }

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', handleWindowBlur);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    emitHud();
  };
  const onContextRestored = () => {
    contextLost = false;
    emitHud();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  const resizeObserver = new ResizeObserver(() => {
    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
  resizeObserver.observe(container);

  // Main Simulation & Render Loop
  const clock = new THREE.Clock();
  let frameId = 0;
  let disposed = false;
  let lastBoostHudEmit = 100;

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext | null;
    if (contextLost || !gl || typeof gl.fenceSync !== 'function' || gl.isContextLost()) {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed || contextLost) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function updateSimulation(dt: number, elapsed: number) {
    // Animate drifting golden motes
    for (let i = 0; i < envRefs.moteBase.length; i++) {
      const m = envRefs.moteBase[i];
      _dummy.position.set(
        m.x + Math.sin(elapsed * m.speed + m.phase) * 0.45,
        m.y + Math.cos(elapsed * (m.speed * 1.3) + m.phase) * 0.35,
        m.z + Math.cos(elapsed * m.speed + m.phase) * 0.45,
      );
      _dummy.rotation.set(elapsed + m.phase, elapsed * 0.8, 0);
      _dummy.scale.setScalar(0.85 + Math.sin(elapsed * 2 + m.phase) * 0.25);
      _dummy.updateMatrix();
      envRefs.motes.setMatrixAt(i, _dummy.matrix);
    }
    envRefs.motes.instanceMatrix.needsUpdate = true;

    // Update particle pool
    for (const p of particlePool) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 13.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += 6 * dt;
      p.mesh.rotation.y += 5 * dt;
      const scale = Math.max(0.01, 1 - p.life / p.maxLife);
      p.mesh.scale.setScalar(scale);
    }

    // Hover & turbine animation on Rover
    rover.turbine.rotation.z += dt * (boostActiveTimer > 0 ? 28 : 11);
    rover.bodyGroup.position.y = 0.85 + Math.sin(elapsed * 3.1) * 0.09;

    // Flash decay on damage
    if (flashTimer > 0) {
      flashTimer = Math.max(0, flashTimer - dt);
      const pulse = Math.sin(flashTimer * 35) > 0;
      rover.hullMaterial.emissive.setHex(pulse ? 0xf43f5e : 0x000000);
      rover.hullMaterial.emissiveIntensity = pulse ? 0.75 : 0;
    } else if (rover.hullMaterial.emissiveIntensity !== 0) {
      rover.hullMaterial.emissive.setHex(0x000000);
      rover.hullMaterial.emissiveIntensity = 0;
    }

    if (feedbackTimer > 0) {
      feedbackTimer = Math.max(0, feedbackTimer - dt);
      if (feedbackTimer === 0 && feedbackBanner) {
        feedbackBanner = null;
        emitHud();
      }
    }

    if (phase === 'title') {
      if (!userControllingOrbit) {
        titleOrbitAngle += dt * 0.28;
        _camDesiredPos.set(Math.sin(titleOrbitAngle) * 11.5, 5.2, Math.cos(titleOrbitAngle) * 11.5);
        camera.position.lerp(_camDesiredPos, 1 - Math.exp(-3.5 * dt));
        controls.target.set(0, 1.0, 0);
      }
      controls.update();
      return;
    }

    if (phase !== 'playing') {
      if (controls.enabled) controls.update();
      return;
    }

    // Hitstop freeze frames (30-80ms impact punch)
    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - dt);
      return;
    }

    if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
    if (boostCooldownTimer > 0) boostCooldownTimer = Math.max(0, boostCooldownTimer - dt);
    if (boostBufferTimer > 0) boostBufferTimer = Math.max(0, boostBufferTimer - dt);
    if (boostActiveTimer > 0) boostActiveTimer = Math.max(0, boostActiveTimer - dt);

    // Input buffer -> trigger boost
    if (boostBufferTimer > 0 && boostCooldownTimer <= 0) {
      boostActiveTimer = 0.28;
      boostCooldownTimer = 1.15;
      boostBufferTimer = 0;
      rover.bodyGroup.scale.set(0.84, 0.82, 1.32);
      gameAudio.playBoost();
    }

    // Smooth squash & stretch recovery
    const scaleDecay = 1 - Math.exp(-12 * dt);
    rover.bodyGroup.scale.lerp(_vec3A.set(1, 1, 1), scaleDecay);

    // Thruster glow scaling
    const glowScale = boostActiveTimer > 0 ? 1.55 : 1.0;
    for (const g of rover.thrusterGlows) {
      g.scale.setScalar(glowScale);
    }

    // Throttle HUD boost-meter refresh cleanly
    const currentBoostPct =
      boostCooldownTimer <= 0 ? 100 : Math.max(0, Math.round((1 - boostCooldownTimer / 1.15) * 100));
    if (Math.abs(currentBoostPct - lastBoostHudEmit) >= 15 || (currentBoostPct === 100 && lastBoostHudEmit < 100)) {
      lastBoostHudEmit = currentBoostPct;
      emitHud();
    }

    // Continuous held movement + virtual pad
    let ix = virtualMoveX;
    let iz = virtualMoveY;
    if (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft')) ix -= 1;
    if (heldKeys.has('KeyD') || heldKeys.has('ArrowRight')) ix += 1;
    if (heldKeys.has('KeyW') || heldKeys.has('ArrowUp')) iz -= 1;
    if (heldKeys.has('KeyS') || heldKeys.has('ArrowDown')) iz += 1;

    const mag = Math.hypot(ix, iz);
    if (mag > 1) {
      ix /= mag;
      iz /= mag;
    }

    const maxSpeed = boostActiveTimer > 0 ? 22.5 : 12.2;
    const accel = boostActiveTimer > 0 ? 75 : 42;
    const targetVx = ix * maxSpeed;
    const targetVz = iz * maxSpeed;
    const velAlpha = 1 - Math.exp(-(mag > 0.05 ? accel * 0.16 : 9.5) * dt);
    roverVelX = THREE.MathUtils.lerp(roverVelX, targetVx, velAlpha);
    roverVelZ = THREE.MathUtils.lerp(roverVelZ, targetVz, velAlpha);

    rover.root.position.x += roverVelX * dt;
    rover.root.position.z += roverVelZ * dt;

    // Soft circular courtyard containment (radius <= 20.6)
    const distFromCenter = Math.hypot(rover.root.position.x, rover.root.position.z);
    if (distFromCenter > 20.6) {
      const k = 20.6 / distFromCenter;
      rover.root.position.x *= k;
      rover.root.position.z *= k;
    }

    // Smooth yaw orientation & turn banking
    const speed = Math.hypot(roverVelX, roverVelZ);
    if (speed > 0.8) {
      const desiredYaw = Math.atan2(-roverVelX, -roverVelZ);
      let diff = desiredYaw - roverYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      roverYaw += diff * (1 - Math.exp(-12 * dt));
      rover.root.rotation.y = roverYaw;
      rover.bodyGroup.rotation.z = THREE.MathUtils.clamp(-diff * 0.45, -0.35, 0.35);
      rover.bodyGroup.rotation.x = THREE.MathUtils.lerp(
        rover.bodyGroup.rotation.x,
        boostActiveTimer > 0 ? -0.14 : -0.06,
        1 - Math.exp(-8 * dt),
      );
    } else {
      rover.bodyGroup.rotation.z = THREE.MathUtils.lerp(rover.bodyGroup.rotation.z, 0, 1 - Math.exp(-8 * dt));
      rover.bodyGroup.rotation.x = THREE.MathUtils.lerp(rover.bodyGroup.rotation.x, 0, 1 - Math.exp(-8 * dt));
    }

    // Animate Knowledge Beacons & Check Capture Collision
    const q = quests[stageIdx];
    for (let i = activeBeacons.length - 1; i >= 0; i--) {
      const b = activeBeacons[i];
      b.crystal.rotation.y += dt * 1.4;
      b.crystal.position.y = 1.65 + Math.sin(elapsed * 2.5 + b.optionIndex) * 0.14;
      b.outerRing.rotation.y += dt * 0.9;
      b.outerRing.rotation.x = Math.sin(elapsed * 1.1 + b.optionIndex) * 0.35;
      b.innerRing.rotation.z -= dt * 1.3;
      b.plaqueMesh.lookAt(camera.position.x, b.plaqueMesh.position.y + 0.5, camera.position.z);

      const d = Math.hypot(rover.root.position.x - b.baseX, rover.root.position.z - b.baseZ);
      if (d < 2.05 && q) {
        attemptsCount += 1;
        if (b.optionIndex === q.correctIndex) {
          // Correct Knowledge Beacon collected!
          correctCount += 1;
          combo += 1;
          maxCombo = Math.max(maxCombo, combo);
          const pts = 100 + (combo - 1) * 40 + (boostActiveTimer > 0 ? 25 : 0);
          score += pts;
          hitstopTimer = 0.05;
          shakeIntensity = 0.22;
          spawnParticleBurst(b.baseX, 1.6, b.baseZ, true);
          gameAudio.playCollectCorrect(combo);

          if (stageIdx + 1 >= quests.length) {
            phase = 'victory';
            feedbackBanner = {
              textEn: `Quest Complete! +${pts} pts`,
              textHi: `अभियान पूरा! +${pts} अंक`,
              tone: 'success',
            };
            clearStageEntities();
            gameAudio.playVictory();
            emitHud();
            return;
          } else {
            stageIdx += 1;
            feedbackBanner = {
              textEn: `Brilliant! +${pts} pts (${combo}x Combo)`,
              textHi: `शाबाश! +${pts} अंक (${combo}x कॉम्बो)`,
              tone: 'success',
            };
            feedbackTimer = 2.4;
            invulnTimer = Math.max(invulnTimer, 0.9);
            spawnStage(stageIdx);
            emitHud();
            return;
          }
        } else {
          // Wrong Answer Crystal
          combo = 0;
          shields -= 1;
          hitstopTimer = 0.055;
          shakeIntensity = 0.45;
          flashTimer = 0.65;
          invulnTimer = 1.2;
          spawnParticleBurst(b.baseX, 1.5, b.baseZ, false);
          scene.remove(b.root);
          activeBeacons.splice(i, 1);

          if (shields <= 0) {
            phase = 'gameover';
            feedbackBanner = {
              textEn: 'Shields depleted! Try another quest run.',
              textHi: 'शील्ड समाप्त! एक और प्रयास करें।',
              tone: 'danger',
            };
            clearStageEntities();
            gameAudio.playGameOver();
            emitHud();
            return;
          } else {
            feedbackBanner = {
              textEn: 'Wrong crystal! Check the hint if you need a clue.',
              textHi: 'गलत क्रिस्टल! ज़रूरत हो तो हिंट देखें।',
              tone: 'danger',
            };
            feedbackTimer = 2.5;
            gameAudio.playWrongHit();
            emitHud();
          }
        }
      }
    }

    // Update Sentinel Hazards (Patrol + Windup Telegraph + Dash)
    for (const s of activeSentinels) {
      s.phase += dt * s.patrolSpeed;
      s.spikesRing.rotation.z += dt * 3.2;
      s.dashTimer -= dt;

      if (s.dashState === 'patrol') {
        const tx = s.patrolCenter.x + Math.cos(s.phase) * s.patrolRadius;
        const tz = s.patrolCenter.y + Math.sin(s.phase * 1.15) * s.patrolRadius;
        s.root.position.x = THREE.MathUtils.lerp(s.root.position.x, tx, 1 - Math.exp(-4.5 * dt));
        s.root.position.z = THREE.MathUtils.lerp(s.root.position.z, tz, 1 - Math.exp(-4.5 * dt));
        s.telegraphMat.opacity = 0.25;
        s.telegraphRing.scale.setScalar(1.0);

        if (s.dashTimer <= 0) {
          s.dashState = 'windup';
          s.dashTimer = 0.85;
          _vec3B.set(
            rover.root.position.x - s.root.position.x,
            0,
            rover.root.position.z - s.root.position.z,
          );
          if (_vec3B.lengthSq() > 0.01) _vec3B.normalize();
          else _vec3B.set(1, 0, 0);
          s.dashDir.set(_vec3B.x, _vec3B.z);
          gameAudio.playHazardWarning();
        }
      } else if (s.dashState === 'windup') {
        const pulse = 1.0 + Math.sin(elapsed * 24) * 0.28;
        s.telegraphRing.scale.setScalar(pulse);
        s.telegraphMat.opacity = 0.88;
        if (s.dashTimer <= 0) {
          s.dashState = 'dash';
          s.dashTimer = 0.55;
        }
      } else {
        s.root.position.x += s.dashDir.x * 13.5 * dt;
        s.root.position.z += s.dashDir.y * 13.5 * dt;
        s.telegraphMat.opacity = 0.65;
        const dCenter = Math.hypot(s.root.position.x, s.root.position.z);
        if (dCenter > 19.5) {
          s.root.position.x *= 19.5 / dCenter;
          s.root.position.z *= 19.5 / dCenter;
        }
        if (s.dashTimer <= 0) {
          s.dashState = 'patrol';
          s.dashTimer = 2.8 + Math.random() * 1.4;
        }
      }

      // Face player slightly
      s.body.lookAt(rover.root.position.x, 1.1, rover.root.position.z);

      // Sentinel collision check
      if (invulnTimer <= 0) {
        const sd = Math.hypot(rover.root.position.x - s.root.position.x, rover.root.position.z - s.root.position.z);
        if (sd < 1.55) {
          shields -= 1;
          combo = 0;
          invulnTimer = 1.4;
          hitstopTimer = 0.06;
          shakeIntensity = 0.52;
          flashTimer = 0.75;
          spawnParticleBurst(rover.root.position.x, 1.1, rover.root.position.z, false);

          if (shields <= 0) {
            phase = 'gameover';
            feedbackBanner = {
              textEn: 'Hit by Sentinel Drone! Ready for a rematch?',
              textHi: 'सेंटिनल ड्रोन से टक्कर! दोबारा खेलें?',
              tone: 'danger',
            };
            clearStageEntities();
            gameAudio.playGameOver();
            emitHud();
            return;
          } else {
            feedbackBanner = {
              textEn: 'Watch the crimson windup rings! -1 Shield',
              textHi: 'लाल चेतावनी घेरे से बचें! -1 शील्ड',
              tone: 'danger',
            };
            feedbackTimer = 2.2;
            gameAudio.playWrongHit();
            emitHud();
          }
        }
      }
    }

    // Damped Camera Update
    if (cameraPreset === 'orbit') {
      controls.target.lerp(
        _camDesiredTarget.set(rover.root.position.x, 1.0, rover.root.position.z),
        1 - Math.exp(-8 * dt),
      );
      controls.update();
    } else if (cameraPreset === 'overhead') {
      _camDesiredPos.set(rover.root.position.x * 0.55, 29, rover.root.position.z * 0.55 + 15);
      _camDesiredTarget.set(rover.root.position.x * 0.4, 0.5, rover.root.position.z * 0.4);
      camera.position.lerp(_camDesiredPos, 1 - Math.exp(-6.5 * dt));
      camera.lookAt(_camDesiredTarget);
    } else {
      // Smooth 3rd-person Chase Cam behind Rover + slight velocity lead
      const behindX = Math.sin(roverYaw) * 9.5;
      const behindZ = Math.cos(roverYaw) * 9.5;
      _camDesiredPos.set(
        rover.root.position.x + behindX,
        5.8,
        rover.root.position.z + behindZ,
      );
      _camDesiredTarget.set(
        rover.root.position.x - Math.sin(roverYaw) * 3.0,
        1.4,
        rover.root.position.z - Math.cos(roverYaw) * 3.0,
      );
      camera.position.lerp(_camDesiredPos, 1 - Math.exp(-6.5 * dt));
      camera.lookAt(_camDesiredTarget);
    }

    // Decaying camera shake
    if (shakeIntensity > 0.005) {
      camera.position.x += (Math.random() - 0.5) * shakeIntensity;
      camera.position.y += (Math.random() - 0.5) * shakeIntensity * 0.6;
      shakeIntensity *= Math.exp(-11 * dt);
    }
  }

  function tick() {
    if (disposed) return;
    const rawDt = clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    const elapsed = clock.elapsedTime;

    if (!contextLost) {
      updateSimulation(dt, elapsed);
      renderer.render(scene, camera);
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  emitHud();
  if (isSoftwareGl) {
    renderer.render(scene, camera);
    afterDraw(tick);
  } else {
    frameId = requestAnimationFrame(tick);
  }

  return {
    startGame,
    togglePause,
    resumeGame,
    returnToTitle,
    setCameraPreset,
    cycleCameraPreset,
    setAtmosphere: applyAtmosphere,
    setVirtualMove: (x: number, y: number) => {
      virtualMoveX = x;
      virtualMoveY = y;
    },
    triggerBoost,
    setLanguage: (lang: 'en' | 'hi') => {
      currentLang = lang;
      if (phase === 'playing') {
        spawnStage(stageIdx);
      }
      emitHud();
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      clearStageEntities();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            if (!mat) return;
            for (const key of Object.keys(mat)) {
              const val = (mat as unknown as Record<string, unknown>)[key];
              if (val && typeof val === 'object' && 'isTexture' in val) {
                (val as THREE.Texture).dispose();
              }
            }
            mat.dispose();
          });
        }
      });
      envTex.dispose();
      envRefs.shadowTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
