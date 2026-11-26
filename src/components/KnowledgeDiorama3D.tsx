import { Pause, Play, RotateCw, Sparkles } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Lang } from '../lib/i18n';
import { SafeImage } from './SafeImage';

export type DioramaVariant = 'auth' | 'dashboard' | 'island';
export type DioramaSubjectKey = 'math' | 'science' | 'logic' | 'trophy';

interface KnowledgeDiorama3DProps {
  variant?: DioramaVariant;
  lang?: Lang;
  accentHex?: string;
  className?: string;
  fallbackImage?: string;
  fallbackAlt?: string;
  onSelectSubject?: (subjectKey: DioramaSubjectKey) => void;
  children?: React.ReactNode;
}

// Pre-allocated scratch helpers (zero GC inside render loop)
const _dummy = new THREE.Object3D();
const _targetColor = new THREE.Color();
const _vecA = new THREE.Vector3();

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

interface SatelliteEntry {
  key: DioramaSubjectKey;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  orbitRadius: number;
  orbitSpeed: number;
  phase: number;
  heightBase: number;
  labelEn: string;
  labelHi: string;
}

interface StardustMote {
  radius: number;
  angle: number;
  y: number;
  speed: number;
  bobPhase: number;
  scale: number;
}

export const KnowledgeDiorama3D: React.FC<KnowledgeDiorama3DProps> = ({
  variant = 'dashboard',
  lang = 'en',
  accentHex = '#5146E5',
  className = '',
  fallbackImage = '/src/assets/images/hero_learning_adventure_1795416849901.jpg',
  fallbackAlt = 'GyaanQuest 3D Knowledge Sanctuary',
  onSelectSubject,
  children,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);

  const [prefersReduced, setPrefersReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [motionPaused, setMotionPaused] = useState<boolean>(false);
  const [webglFailed, setWebglFailed] = useState<boolean>(false);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);

  const accentRef = useRef<string>(accentHex);
  accentRef.current = accentHex;

  const langRef = useRef<Lang>(lang);
  langRef.current = lang;

  const pausedRef = useRef<boolean>(motionPaused || prefersReduced);
  pausedRef.current = motionPaused || prefersReduced;

  const onSelectRef = useRef(onSelectSubject);
  onSelectRef.current = onSelectSubject;

  const spinBoostRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    const wrapper = wrapperRef.current;
    if (!container || !wrapper) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = false;

    const initW = Math.max(1, container.clientWidth || 420);
    const initH = Math.max(1, container.clientHeight || 300);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.1, 100);
    if (variant === 'auth') {
      camera.position.set(0, 2.35, 6.2);
    } else if (variant === 'island') {
      camera.position.set(0, 2.15, 5.75);
    } else {
      camera.position.set(0, 2.25, 5.9);
    }
    camera.lookAt(0, 0.45, 0);

    // 3-Point Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xc7d2fe, 0x26294a, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4dd, 2.3);
    keyLight.position.set(5.5, 8.5, 6.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8065f5, 1.55);
    rimLight.position.set(-6.0, 4.0, -5.0);
    scene.add(rimLight);

    const corePointLight = new THREE.PointLight(0xffc857, 2.2, 8);
    corePointLight.position.set(0, 1.05, 0);
    scene.add(corePointLight);

    // Root Diorama Stage (tilts smoothly toward pointer)
    const stageGroup = new THREE.Group();
    stageGroup.position.y = variant === 'auth' ? 0.12 : 0.0;
    scene.add(stageGroup);

    // 1. Floating Knowledge Sanctuary Island (Composite 6-part pedestal)
    const islandGroup = new THREE.Group();
    stageGroup.add(islandGroup);

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x2a2f52,
      roughness: 0.72,
      metalness: 0.14,
    });
    const creamMat = new THREE.MeshStandardMaterial({
      color: 0xf4efe6,
      roughness: 0.56,
      metalness: 0.08,
    });
    const energyRingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentRef.current),
      emissive: new THREE.Color(accentRef.current),
      emissiveIntensity: 0.75,
      roughness: 0.3,
      metalness: 0.35,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffc857,
      roughness: 0.28,
      metalness: 0.82,
    });
    const spireMat = new THREE.MeshStandardMaterial({
      color: 0x3b3872,
      roughness: 0.45,
      metalness: 0.25,
    });

    const baseDisk = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.45, 0.26, 8), stoneMat);
    baseDisk.position.y = -0.35;
    islandGroup.add(baseDisk);

    const topDeck = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.52, 0.14, 8), creamMat);
    topDeck.position.y = -0.15;
    islandGroup.add(topDeck);

    const innerPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 0.16, 8), stoneMat);
    innerPlinth.position.y = -0.02;
    islandGroup.add(innerPlinth);

    const rimTorus = new THREE.Mesh(new THREE.TorusGeometry(1.56, 0.036, 10, 48), energyRingMat);
    rimTorus.rotation.x = Math.PI / 2;
    rimTorus.position.y = -0.22;
    islandGroup.add(rimTorus);

    const underSpire = new THREE.Mesh(new THREE.ConeGeometry(1.36, 1.05, 8), spireMat);
    underSpire.rotation.x = Math.PI;
    underSpire.position.y = -1.0;
    islandGroup.add(underSpire);

    // Corner golden pillars on the octagonal terrace
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.32, 6), goldMat);
      pillar.position.set(Math.cos(a) * 1.24, 0.04, Math.sin(a) * 1.24);
      islandGroup.add(pillar);

      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), energyRingMat);
      cap.position.set(Math.cos(a) * 1.24, 0.27, Math.sin(a) * 1.24);
      islandGroup.add(cap);
    }

    // 2. Central Kinetic Knowledge Prism & Gyroscopic Rings (Composite 7-part hero core)
    const coreGroup = new THREE.Group();
    coreGroup.position.y = 0.92;
    stageGroup.add(coreGroup);

    const prismMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(accentRef.current),
      emissive: new THREE.Color(accentRef.current),
      emissiveIntensity: 0.38,
      roughness: 0.16,
      metalness: 0.18,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    });
    const prismMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.56, 0), prismMat);
    prismMesh.scale.set(0.92, 1.25, 0.92);
    coreGroup.add(prismMesh);

    const innerCoreGold = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), goldMat);
    coreGroup.add(innerCoreGold);

    const gyroOuter = new THREE.Group();
    coreGroup.add(gyroOuter);
    const outerRingMesh = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.032, 12, 56), goldMat);
    gyroOuter.add(outerRingMesh);
    for (let i = 0; i < 2; i++) {
      const node = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), energyRingMat);
      node.position.set(i === 0 ? 0.88 : -0.88, 0, 0);
      gyroOuter.add(node);
    }

    const gyroInner = new THREE.Group();
    gyroInner.rotation.z = Math.PI / 3;
    coreGroup.add(gyroInner);
    const innerRingMat = new THREE.MeshStandardMaterial({
      color: 0xa5b4fc,
      emissive: 0x5146e5,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.7,
    });
    const innerRingMesh = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.024, 12, 48), innerRingMat);
    gyroInner.add(innerRingMesh);

    // 3. Ripple Ring on Click
    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0xffc857,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const rippleMesh = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.86, 40), rippleMat);
    rippleMesh.rotation.x = Math.PI / 2;
    rippleMesh.position.y = 0.05;
    stageGroup.add(rippleMesh);

    // 4. Orbiting Composite Subject Satellites (4 interactive props)
    const satellites: SatelliteEntry[] = [];
    const hitTargets: THREE.Mesh[] = [];
    const hitGeo = new THREE.SphereGeometry(0.45, 10, 10);
    const invisibleHitMat = new THREE.MeshBasicMaterial({ visible: false });

    function makeSatellite(
      key: DioramaSubjectKey,
      colorHex: number,
      orbitRadius: number,
      orbitSpeed: number,
      phase: number,
      heightBase: number,
      labelEn: string,
      labelHi: string,
    ) {
      const group = new THREE.Group();
      const coreMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.3,
        roughness: 0.28,
        metalness: 0.35,
      });

      if (key === 'math') {
        const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), coreMat);
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.024, 10, 32), goldMat);
        halo.rotation.x = Math.PI / 2.6;
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.64, 8), goldMat);
        group.add(body, halo, rod);
      } else if (key === 'science') {
        const nucleus = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), coreMat);
        const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.02, 8, 32), goldMat);
        ringA.rotation.set(Math.PI / 3, 0.3, 0);
        const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.02, 8, 32), energyRingMat);
        ringB.rotation.set(-Math.PI / 3, -0.3, 0);
        const electron = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), goldMat);
        electron.position.set(0.32, 0, 0);
        ringA.add(electron);
        group.add(nucleus, ringA, ringB);
      } else if (key === 'logic') {
        const cube = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), coreMat);
        const frame = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.025, 8, 4), goldMat);
        frame.rotation.x = Math.PI / 2;
        const topPin = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 6), goldMat);
        topPin.position.y = 0.24;
        group.add(cube, frame, topPin);
      } else {
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.23, 0), coreMat);
        const crown = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.03, 10, 24), goldMat);
        crown.rotation.x = Math.PI / 2;
        crown.position.y = -0.05;
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.12, 6), stoneMat);
        base.position.y = -0.22;
        group.add(gem, crown, base);
      }

      const hitMesh = new THREE.Mesh(hitGeo, invisibleHitMat);
      hitMesh.userData.subjectKey = key;
      hitMesh.userData.labelEn = labelEn;
      hitMesh.userData.labelHi = labelHi;
      group.add(hitMesh);
      hitTargets.push(hitMesh);

      stageGroup.add(group);
      satellites.push({
        key,
        group,
        hitMesh,
        coreMat,
        orbitRadius,
        orbitSpeed,
        phase,
        heightBase,
        labelEn,
        labelHi,
      });
    }

    makeSatellite('math', 0x5146e5, 2.05, 0.55, 0.2, 0.88, 'Mathematics Island', 'गणित द्वीप');
    makeSatellite('science', 0x36b879, 2.18, 0.55, 1.77, 1.18, 'Science Lab Island', 'विज्ञान द्वीप');
    makeSatellite('logic', 0x8065f5, 2.05, 0.55, 3.34, 0.78, 'Tech & AI Logic', 'तर्क और AI');
    makeSatellite('trophy', 0xffc857, 2.15, 0.55, 4.91, 1.08, 'XP Mastery Quest', 'XP महारत');

    // 5. Instanced Stardust Motes (28 rising sparkles)
    const moteCount = 28;
    const moteGeo = new THREE.OctahedronGeometry(0.045, 0);
    const moteMat = new THREE.MeshStandardMaterial({
      color: 0xffdf8e,
      emissive: 0xffc857,
      emissiveIntensity: 0.7,
      roughness: 0.35,
      metalness: 0.4,
    });
    const motesMesh = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    const motesData: StardustMote[] = [];
    for (let i = 0; i < moteCount; i++) {
      motesData.push({
        radius: 1.3 + ((i * 7) % 13) * 0.14,
        angle: (i / moteCount) * Math.PI * 2,
        y: -0.25 + ((i * 5) % 11) * 0.24,
        speed: 0.22 + (i % 4) * 0.08,
        bobPhase: i * 0.7,
        scale: 0.65 + (i % 5) * 0.18,
      });
    }
    stageGroup.add(motesMesh);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Interactive Pointer State
    let pointerNormX = 0;
    let pointerNormY = 0;
    let pointerInside = false;
    let hoveredKey: DioramaSubjectKey | null = null;
    let spinImpulse = 0;
    let rippleProgress = 0;
    let rippleActive = false;

    const raycaster = new THREE.Raycaster();
    const pointerVec = new THREE.Vector2();
    let lastRaycastMs = 0;

    const updatePointerFromEvent = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointerNormX = THREE.MathUtils.clamp(nx, -1, 1);
      pointerNormY = THREE.MathUtils.clamp(ny, -1, 1);
      pointerVec.set(pointerNormX, pointerNormY);
      pointerInside = true;

      const now = performance.now();
      if (now - lastRaycastMs > 45) {
        lastRaycastMs = now;
        raycaster.setFromCamera(pointerVec, camera);
        const hits = raycaster.intersectObjects(hitTargets, false);
        if (hits.length > 0) {
          const hit = hits[0].object;
          const key = hit.userData.subjectKey as DioramaSubjectKey;
          hoveredKey = key;
          renderer.domElement.style.cursor = 'pointer';
          const lbl = langRef.current === 'hi' ? hit.userData.labelHi : hit.userData.labelEn;
          setHoveredLabel(lbl || null);
        } else if (hoveredKey !== null) {
          hoveredKey = null;
          renderer.domElement.style.cursor = 'grab';
          setHoveredLabel(null);
        } else {
          renderer.domElement.style.cursor = 'grab';
        }
      }
    };

    const handlePointerLeave = () => {
      pointerInside = false;
      pointerNormX = 0;
      pointerNormY = 0;
      hoveredKey = null;
      renderer.domElement.style.cursor = 'default';
      setHoveredLabel(null);
    };

    const triggerSpinImpulse = (clickedSubject?: DioramaSubjectKey) => {
      spinImpulse = Math.min(spinImpulse + 5.8, 12.0);
      rippleActive = true;
      rippleProgress = 0;
      if (clickedSubject && onSelectRef.current) {
        onSelectRef.current(clickedSubject);
      }
    };
    spinBoostRef.current = () => triggerSpinImpulse();

    const handleClick = (e: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerVec.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointerVec, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      const key = hits.length > 0 ? (hits[0].object.userData.subjectKey as DioramaSubjectKey) : undefined;
      triggerSpinImpulse(key);
    };

    renderer.domElement.addEventListener('pointermove', updatePointerFromEvent);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);
    renderer.domElement.addEventListener('click', handleClick);

    // Visibility + Context Handling
    let contextLost = false;
    let isVisible = true;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 },
    );
    intersectionObserver.observe(wrapper);

    // Render Loop with Software-WebGL Pacing
    let disposed = false;
    let frameId = 0;
    let simTime = 0;
    let lastTimeMs = performance.now();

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

    function updateScene(dt: number) {
      const activeMotion = !pausedRef.current;

      if (activeMotion) {
        simTime += dt;
      }

      // Smoothly update dynamic accent color (useful for AdventureMap island switches!)
      _targetColor.set(accentRef.current);
      prismMat.color.lerp(_targetColor, Math.min(1, dt * 5.5));
      prismMat.emissive.lerp(_targetColor, Math.min(1, dt * 5.5));
      energyRingMat.color.lerp(_targetColor, Math.min(1, dt * 5.5));
      energyRingMat.emissive.lerp(_targetColor, Math.min(1, dt * 5.5));

      // Decay click spin impulse
      spinImpulse = THREE.MathUtils.damp(spinImpulse, 0, 3.2, dt);

      // Smooth pointer parallax tilt on stage
      const targetRotY = pointerInside ? pointerNormX * 0.28 : Math.sin(simTime * 0.35) * 0.08;
      const targetRotX = pointerInside ? -pointerNormY * 0.14 : 0.04;
      stageGroup.rotation.y = THREE.MathUtils.damp(stageGroup.rotation.y, targetRotY, 5.5, dt);
      stageGroup.rotation.x = THREE.MathUtils.damp(stageGroup.rotation.x, targetRotX, 5.5, dt);

      // Gentle Island Levitation
      const floatY = activeMotion ? Math.sin(simTime * 1.4) * 0.075 : 0;
      islandGroup.position.y = floatY;
      coreGroup.position.y = 0.92 + (activeMotion ? Math.sin(simTime * 1.9 + 0.6) * 0.11 : 0);

      // Kinetic Prism & Gyroscopes
      const rotDelta = (activeMotion ? dt * 0.9 : 0) + spinImpulse * dt;
      prismMesh.rotation.y += rotDelta;
      innerCoreGold.rotation.y -= rotDelta * 1.6;
      gyroOuter.rotation.y += rotDelta * 0.75;
      gyroOuter.rotation.x = Math.sin(simTime * 0.85) * 0.48;
      gyroInner.rotation.x -= rotDelta * 1.25;
      gyroInner.rotation.y += rotDelta * 0.55;

      // Orbiting Satellites + Hover Highlight
      for (const sat of satellites) {
        const angle = sat.phase + simTime * sat.orbitSpeed + spinImpulse * 0.18;
        sat.group.position.set(
          Math.cos(angle) * sat.orbitRadius,
          sat.heightBase + Math.sin(simTime * 2.1 + sat.phase) * 0.12,
          Math.sin(angle) * sat.orbitRadius,
        );
        sat.group.rotation.y += (activeMotion ? dt * 1.15 : 0) + spinImpulse * dt * 0.7;

        const isHovered = hoveredKey === sat.key;
        const targetScale = isHovered ? 1.26 : 1.0;
        const nextScale = THREE.MathUtils.damp(sat.group.scale.x, targetScale, 10, dt);
        sat.group.scale.setScalar(nextScale);
        sat.coreMat.emissiveIntensity = THREE.MathUtils.damp(
          sat.coreMat.emissiveIntensity,
          isHovered ? 0.85 : 0.3,
          10,
          dt,
        );
      }

      // Click Ripple Ring
      if (rippleActive) {
        rippleProgress += dt * 1.85;
        if (rippleProgress >= 1) {
          rippleActive = false;
          rippleMat.opacity = 0;
        } else {
          const s = 0.6 + rippleProgress * 2.2;
          rippleMesh.scale.setScalar(s);
          rippleMat.opacity = (1 - rippleProgress) * 0.65;
        }
      }

      // Update Instanced Stardust Motes
      for (let i = 0; i < motesData.length; i++) {
        const m = motesData[i];
        const a = m.angle + simTime * m.speed;
        const y = m.y + Math.sin(simTime * 1.7 + m.bobPhase) * 0.18;
        _dummy.position.set(Math.cos(a) * m.radius, y, Math.sin(a) * m.radius);
        _dummy.rotation.set(simTime + m.bobPhase, simTime * 1.2, 0);
        const pulse = m.scale * (0.85 + Math.sin(simTime * 2.5 + m.bobPhase) * 0.25);
        _dummy.scale.setScalar(pulse);
        _dummy.updateMatrix();
        motesMesh.setMatrixAt(i, _dummy.matrix);
      }
      motesMesh.instanceMatrix.needsUpdate = true;

      // Subtle camera breathing
      if (activeMotion && !pointerInside) {
        _vecA.set(Math.sin(simTime * 0.32) * 0.24, 0, 0);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _vecA.x, 3, dt);
      } else {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, pointerNormX * 0.35, 4, dt);
      }
      camera.lookAt(0, 0.45, 0);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTimeMs) / 1000));
      lastTimeMs = now;

      if (!contextLost && isVisible && !document.hidden) {
        updateScene(dt);
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    // Initial render + start loop
    updateScene(0.016);
    renderer.render(scene, camera);
    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', updatePointerFromEvent);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      renderer.domElement.removeEventListener('click', handleClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.InstancedMesh).isInstancedMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => mat?.dispose());
        }
      });
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [variant]);

  if (webglFailed) {
    return (
      <div className={`relative overflow-hidden ${className}`}>
        <SafeImage
          src={fallbackImage}
          alt={fallbackAlt}
          className="w-full h-full object-cover"
          fallbackLabel={fallbackAlt}
        />
        {children}
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className={`relative overflow-hidden select-none bg-gradient-to-br from-[#171B34] via-[#242152] to-[#3B2F87] ${className}`}
    >
      {/* Subtle non-interactive depth glow backdrop behind canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-16 w-64 h-64 rounded-full opacity-40"
        style={{
          background: `radial-gradient(circle, ${accentHex}66 0%, transparent 70%)`,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -left-16 w-64 h-64 rounded-full opacity-30"
        style={{
          background: 'radial-gradient(circle, #FFC85755 0%, transparent 70%)',
        }}
      />

      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top-right lightweight 3D motion controls (no backdrop-blur over WebGL) */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
        {hoveredLabel && (
          <span className="rounded-lg bg-[#14172B]/90 border border-white/15 px-2.5 py-1 text-[11px] font-bold text-[#FFC857]">
            {hoveredLabel}
          </span>
        )}
        <button
          type="button"
          onClick={() => spinBoostRef.current()}
          title={lang === 'hi' ? '3D घुमाएँ' : 'Spin 3D Sanctuary'}
          className="inline-flex items-center gap-1 rounded-lg bg-[#14172B]/85 border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white/90 hover:bg-[#1E2340] transition-colors"
        >
          <RotateCw className="w-3 h-3 text-[#FFC857]" />
          <span className="hidden sm:inline">{lang === 'hi' ? 'घुमाएँ' : 'Spin'}</span>
        </button>
        <button
          type="button"
          onClick={() => setMotionPaused((v) => !v)}
          aria-label={motionPaused ? 'Resume 3D motion' : 'Pause 3D motion'}
          className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#14172B]/85 border border-white/15 text-white/90 hover:bg-[#1E2340] transition-colors"
        >
          {pausedRef.current ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
        </button>
      </div>

      {/* Subtle bottom-right interactive hint when no custom overlay obscures it */}
      {!children && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-lg bg-[#14172B]/80 border border-white/12 px-2.5 py-1 text-[11px] font-medium text-white/85">
          <Sparkles className="w-3 h-3 text-[#FFC857]" />
          <span>
            {lang === 'hi' ? '3D द्वीप · घुमाने के लिए क्लिक करें' : 'Interactive 3D · Hover or click to spin'}
          </span>
        </div>
      )}

      {children}
    </div>
  );
};
