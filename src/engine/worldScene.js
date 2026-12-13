import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SHADERS } from '../shaders/nebulaShaders.js';
import {
  CONFIG,
  MINERAL_TYPES,
  SHIP_CLASSES,
  TRAIL_COLORS,
  STATE,
  SCRATCH,
  SpatialHashGrid,
  ORION_LORE_FRAGMENTS,
  getCargoTotal,
  getConstructedSegments,
  persistProfiles,
  advanceContract,
  advanceOnboardingStep,
  computeMiningYieldPerSec,
  computeMagnetarCycleState,
  computeCometTransitState,
  detectSectorRegion,
  emitStateChange
} from '../state/gameState.js';
import { sessionMode } from '../state/sessionMode.js';
import {
  resolveSphereContacts,
  resolveRingBreachContacts,
  resolveObbStrutContacts,
  checkSphereListHit
} from './worldGeometry.js';

const ARC_SPARK_COLOR = new THREE.Color(0x00f5d4);
const COMET_SPARK_COLOR = new THREE.Color(0x88f5ff);
const BEACON_SPARK_COLOR = new THREE.Color(0xfca311);

function createSeededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function valueNoise3D(x, y, z) {
  const hash = (a, b, c) => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const nx00 = hash(ix, iy, iz) + (hash(ix + 1, iy, iz) - hash(ix, iy, iz)) * ux;
  const nx10 = hash(ix, iy + 1, iz) + (hash(ix + 1, iy + 1, iz) - hash(ix, iy + 1, iz)) * ux;
  const nx01 = hash(ix, iy, iz + 1) + (hash(ix + 1, iy, iz + 1) - hash(ix, iy, iz + 1)) * ux;
  const nx11 = hash(ix, iy + 1, iz + 1) + (hash(ix + 1, iy + 1, iz + 1) - hash(ix, iy + 1, iz + 1)) * ux;
  return (nx00 + (nx10 - nx00) * uy) + ((nx01 + (nx11 - nx01) * uy) - (nx00 + (nx10 - nx00) * uy)) * uz;
}

function createLowPolyRockGeometry(seed) {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const sOff = seed * 31.7;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(0.72 + valueNoise3D(v.x * 1.8 + sOff, v.y * 1.8 + sOff, v.z * 1.8) * 0.52);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createWorldScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const BOOT_FOG_DENSITY = 0.026;
  scene.fog = new THREE.FogExp2(0x050c19, BOOT_FOG_DENSITY);
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.25, 2900);

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.40, 0.65, 0.72);
  const screenPulsePass = new ShaderPass(SHADERS.screenPulseShader);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(screenPulsePass);
  composer.addPass(outputPass);

  scene.add(new THREE.HemisphereLight(0x284d85, 0x050811, 0.8));
  const blueGiantLight = new THREE.DirectionalLight(0xa3e4ff, 2.5);
  blueGiantLight.position.copy(CONFIG.world.blueGiantDir).multiplyScalar(550);
  blueGiantLight.castShadow = true;
  blueGiantLight.shadow.mapSize.set(1024, 1024);
  scene.add(blueGiantLight);

  const amberBounceLight = new THREE.DirectionalLight(0xfca311, 0.45);
  amberBounceLight.position.set(-0.6, -0.5, 0.5);
  scene.add(amberBounceLight);

  // Beat 1: Pulsing #FF2A54 crimson emergency light illuminating foreground dust & silhouettes
  const emergencyLight = new THREE.PointLight(0xff2a54, 0, 150, 1.35);
  scene.add(emergencyLight);

  // Skybox & Blue-Giant Star Corona
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uStarDir: { value: CONFIG.world.blueGiantDir },
      uCamPos: { value: new THREE.Vector3() },
      uOctaves: { value: 4 }
    },
    vertexShader: SHADERS.skyVertex,
    fragmentShader: SHADERS.noise3D + SHADERS.skyFragment
  });
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(2200, 48, 32), skyMat);
  scene.add(skyMesh);

  const blueGiantCoronaMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: SHADERS.coronaVertex,
    fragmentShader: SHADERS.coronaFragment
  });
  const blueGiantCorona = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), blueGiantCoronaMat);
  blueGiantCorona.position.copy(CONFIG.world.blueGiantDir).multiplyScalar(CONFIG.world.blueGiantDistance);
  scene.add(blueGiantCorona);

  // Nebula Cloud Pockets
  const cloudMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uOctaves: { value: 4 }, uEmergencyPulse: { value: 1.0 } },
    vertexShader: SHADERS.cloudVertex,
    fragmentShader: SHADERS.noise3D + SHADERS.cloudFragment
  });
  const nebulaClouds = new THREE.InstancedMesh(new THREE.PlaneGeometry(240, 240), cloudMat, CONFIG.world.nebulaCloudMax);
  {
    const rng = createSeededRng(4049);
    const d = SCRATCH.dummy;
    for (let i = 0; i < CONFIG.world.nebulaCloudMax; i++) {
      const ang = rng() * Math.PI * 2, dist = 80 + rng() * 540;
      d.position.set(Math.cos(ang) * dist, (rng() - 0.5) * 260, Math.sin(ang) * dist - 180);
      d.rotation.set((rng() - 0.5) * 1.4, rng() * Math.PI * 2, (rng() - 0.5) * 1.4);
      d.scale.setScalar(0.75 + rng() * 1.35);
      d.updateMatrix();
      nebulaClouds.setMatrixAt(i, d.matrix);
    }
    nebulaClouds.instanceMatrix.needsUpdate = true;
    scene.add(nebulaClouds);
  }

  // Volumetric God-Rays
  const godRayGeo = new THREE.ConeGeometry(1, 1, 24, 1, true);
  godRayGeo.translate(0, -0.5, 0);
  godRayGeo.rotateX(Math.PI * 0.5);
  const godRayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uBlueGiant: { value: new THREE.Color(0x7ad7ff) },
      uAmber: { value: new THREE.Color(0xfca311) }
    },
    vertexShader: SHADERS.godRayVertex,
    fragmentShader: SHADERS.godRayFragment
  });
  const godRays = new THREE.InstancedMesh(godRayGeo, godRayMat, CONFIG.world.godRayMax);
  {
    const rng = createSeededRng(8812);
    const d = SCRATCH.dummy;
    const target = new THREE.Vector3();
    for (let i = 0; i < CONFIG.world.godRayMax; i++) {
      const origin = CONFIG.world.blueGiantDir.clone().multiplyScalar(860);
      origin.x += (rng() - 0.5) * 280;
      origin.y += (rng() - 0.5) * 220;
      if (i < 6) target.set(-48 + (rng() - 0.5) * 90, 18 + (rng() - 0.5) * 40, -305 + (rng() - 0.5) * 240);
      else target.set((rng() - 0.5) * 440, (rng() - 0.5) * 260, (rng() - 0.5) * 380);
      d.position.copy(origin);
      d.lookAt(target);
      const len = 980 + rng() * 540, rad = 46 + rng() * 90;
      d.scale.set(rad, rad, len);
      d.updateMatrix();
      godRays.setMatrixAt(i, d.matrix);
    }
    godRays.instanceMatrix.needsUpdate = true;
    scene.add(godRays);
  }

  // GPU Toroidal Dust Motes
  const dustGeo = new THREE.BufferGeometry();
  {
    const pos = new Float32Array(CONFIG.world.dustMax * 3);
    const seeds = new Float32Array(CONFIG.world.dustMax * 3);
    const rng = createSeededRng(9137);
    const box = CONFIG.world.dustBoxSize;
    for (let i = 0; i < CONFIG.world.dustMax; i++) {
      pos[i * 3 + 0] = (rng() - 0.5) * box;
      pos[i * 3 + 1] = (rng() - 0.5) * box;
      pos[i * 3 + 2] = (rng() - 0.5) * box;
      seeds[i * 3 + 0] = rng();
      seeds[i * 3 + 1] = rng() * Math.PI * 2;
      seeds[i * 3 + 2] = rng();
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  }
  const dustMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uBoxSize: { value: CONFIG.world.dustBoxSize },
      uPixelRatio: { value: 1 },
      uEmergencyPulse: { value: 1.0 },
      uWarpOffset: { value: 0 },
      uWarpDir: { value: new THREE.Vector3(0, 0, 1) },
      uWarpFactor: { value: 0 }
    },
    vertexShader: SHADERS.dustVertex,
    fragmentShader: SHADERS.dustFragment
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  scene.add(dustPoints);

  // Velocity-linked GPU Star-Streak Stretch Lines during Shift boost
  const STREAK_COUNT = 220;
  const streakGeo = new THREE.BufferGeometry();
  {
    const sPos = new Float32Array(STREAK_COUNT * 2 * 3);
    const sSeed = new Float32Array(STREAK_COUNT * 2 * 3);
    const sTip = new Float32Array(STREAK_COUNT * 2);
    const rngS = createSeededRng(7331);
    const box = CONFIG.world.dustBoxSize;
    for (let i = 0; i < STREAK_COUNT; i++) {
      const px = (rngS() - 0.5) * box;
      const py = (rngS() - 0.5) * box;
      const pz = (rngS() - 0.5) * box;
      const s0 = rngS(), s1 = rngS() * Math.PI * 2, s2 = rngS();
      for (let v = 0; v < 2; v++) {
        const idx = i * 2 + v;
        sPos[idx * 3 + 0] = px;
        sPos[idx * 3 + 1] = py;
        sPos[idx * 3 + 2] = pz;
        sSeed[idx * 3 + 0] = s0;
        sSeed[idx * 3 + 1] = s1;
        sSeed[idx * 3 + 2] = s2;
        sTip[idx] = v;
      }
    }
    streakGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    streakGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 3));
    streakGeo.setAttribute('aTip', new THREE.BufferAttribute(sTip, 1));
  }
  const streakMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uBoxSize: { value: CONFIG.world.dustBoxSize },
      uBoostDir: { value: new THREE.Vector3(0, 0, -1) },
      uBoostIntensity: { value: 0 },
      uWarpOffset: { value: 0 }
    },
    vertexShader: SHADERS.starStreakVertex,
    fragmentShader: SHADERS.starStreakFragment
  });
  const starStreakLines = new THREE.LineSegments(streakGeo, streakMat);
  starStreakLines.frustumCulled = false;
  scene.add(starStreakLines);

  // Central Star-Forge Orbital Ring (12 Constructible Segments)
  const starForgeGroup = new THREE.Group();
  starForgeGroup.position.copy(CONFIG.world.starForgePos);
  starForgeGroup.rotation.set(0.22, -0.36, 0.14);
  scene.add(starForgeGroup);
  starForgeGroup.updateMatrixWorld(true);
  const starForgeInvMatrix = new THREE.Matrix4().copy(starForgeGroup.matrixWorld).invert();
  const forgeSegments = [];
  const forgeEnergyArcs = [];
  const forgeStrutColliders = [];
  let forgeCore = null;
  let forgeLight = null;
  let forgeArcLight = null;
  {
    const scaffoldMat = new THREE.MeshBasicMaterial({ color: 0x3b5998, wireframe: true, transparent: true, opacity: 0.38 });
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x14213d, roughness: 0.38, metalness: 0.84, flatShading: true });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xe5e5e5, roughness: 0.32, metalness: 0.9 });

    const segs = CONFIG.world.starForgeSegments;
    const rad = CONFIG.world.starForgeRadius;
    const arcGeo = new THREE.BoxGeometry(17.5, 4.8, 7.2);
    const pylonGeo = new THREE.BoxGeometry(2.6, 10.5, 3.4);
    const conduitGeo = new THREE.BoxGeometry(16.8, 1.2, 8.2);
    const bridgeGeo = new THREE.CylinderGeometry(0.42, 0.42, (Math.PI * 2 * rad) / segs * 0.62, 8);
    const conduitGlowMat = new THREE.MeshStandardMaterial({ color: 0xfca311, emissive: 0xfca311, emissiveIntensity: 2.2 });

    for (let i = 0; i < segs; i++) {
      const theta = (i / segs) * Math.PI * 2;
      const holder = new THREE.Group();
      holder.position.set(Math.cos(theta) * rad, Math.sin(theta) * rad, 0);
      holder.rotation.z = theta + Math.PI * 0.5;
      starForgeGroup.add(holder);

      const scaffold = new THREE.Mesh(arcGeo, scaffoldMat);
      holder.add(scaffold);

      const solidGroup = new THREE.Group();
      solidGroup.visible = false;
      solidGroup.add(new THREE.Mesh(arcGeo, armorMat));
      solidGroup.add(new THREE.Mesh(pylonGeo, trimMat));
      solidGroup.add(new THREE.Mesh(conduitGeo, conduitGlowMat));
      holder.add(solidGroup);

      // Pulsing golden-amber (#FCA311) plasma conduit arc bridging adjacent locked segments
      const nextTheta = ((i + 0.5) / segs) * Math.PI * 2;
      const arcMatBridge = new THREE.MeshBasicMaterial({
        color: 0xfca311,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending
      });
      const arcBridge = new THREE.Mesh(bridgeGeo, arcMatBridge);
      arcBridge.position.set(Math.cos(nextTheta) * rad, Math.sin(nextTheta) * rad, 0);
      arcBridge.rotation.z = nextTheta;
      arcBridge.visible = false;
      starForgeGroup.add(arcBridge);

      forgeSegments.push({ scaffold, solidGroup, built: false });
      forgeEnergyArcs.push({ mesh: arcBridge, mat: arcMatBridge, basePhase: i * 0.52 });
      forgeStrutColliders.push({
        cx: holder.position.x,
        cy: holder.position.y,
        cz: 0,
        rotZ: holder.rotation.z,
        halfX: 8.75,
        halfY: 3.2,
        halfZ: 4.1
      });
    }

    starForgeGroup.add(new THREE.Mesh(
      new THREE.TorusGeometry(13.5, 0.45, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0xfca311, transparent: true, opacity: 0.7 })
    ));
    forgeCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(3.8, 0),
      new THREE.MeshStandardMaterial({ color: 0xe5e5e5, emissive: 0xfca311, emissiveIntensity: 1.8, wireframe: true })
    );
    starForgeGroup.add(forgeCore);
    forgeLight = new THREE.PointLight(0xfca311, 180, 180, 1.4);
    forgeArcLight = new THREE.PointLight(0xfca311, 0, 120, 1.4);
    forgeArcLight.position.set(0, 0, 12);
    starForgeGroup.add(forgeLight, forgeArcLight);
  }

  // Region 2: Crystalline Kelp Nebula Tendrils
  {
    const kelpCount = 72;
    const kelpGeo = new THREE.CylinderGeometry(0.18, 1.4, 28, 6);
    const kelpMat = new THREE.MeshStandardMaterial({
      color: 0x0b2a38,
      emissive: 0x00f5d4,
      emissiveIntensity: 0.9,
      roughness: 0.4,
      metalness: 0.6,
      flatShading: true
    });
    const kelpMesh = new THREE.InstancedMesh(kelpGeo, kelpMat, kelpCount);
    const rngK = createSeededRng(3141);
    const dK = SCRATCH.dummy;
    for (let i = 0; i < kelpCount; i++) {
      const ang = rngK() * Math.PI * 2;
      const rad = 18 + rngK() * (CONFIG.world.kelpNebulaRadius - 25);
      dK.position.set(
        CONFIG.world.kelpNebulaPos.x + Math.cos(ang) * rad,
        CONFIG.world.kelpNebulaPos.y + (rngK() - 0.5) * 140,
        CONFIG.world.kelpNebulaPos.z + Math.sin(ang) * rad
      );
      dK.rotation.set((rngK() - 0.5) * 0.5, rngK() * Math.PI * 2, (rngK() - 0.5) * 0.5);
      dK.scale.setScalar(0.8 + rngK() * 1.4);
      dK.updateMatrix();
      kelpMesh.setMatrixAt(i, dK.matrix);
    }
    kelpMesh.instanceMatrix.needsUpdate = true;
    scene.add(kelpMesh);
  }

  // Region 3: Leviathan Derelict Graveyard Arc-Discharge Bolt Pool
  const ARC_VERTS = 10;
  const arcPositions = new Float32Array(ARC_VERTS * 3);
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));
  const arcMat = new THREE.LineBasicMaterial({
    color: 0x00f5d4,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending
  });
  const arcBoltLine = new THREE.Line(arcGeo, arcMat);
  arcBoltLine.frustumCulled = false;
  scene.add(arcBoltLine);
  let arcFlashTimer = 0;

  function triggerArcDischargeVisual(originWorld, targetWorld) {
    for (let i = 0; i < ARC_VERTS; i++) {
      const t = i / (ARC_VERTS - 1);
      const jitter = (i > 0 && i < ARC_VERTS - 1) ? 4.5 : 0;
      arcPositions[i * 3 + 0] = originWorld.x + (targetWorld.x - originWorld.x) * t + (Math.random() - 0.5) * jitter;
      arcPositions[i * 3 + 1] = originWorld.y + (targetWorld.y - originWorld.y) * t + (Math.random() - 0.5) * jitter;
      arcPositions[i * 3 + 2] = originWorld.z + (targetWorld.z - originWorld.z) * t + (Math.random() - 0.5) * jitter;
    }
    arcGeo.attributes.position.needsUpdate = true;
    arcFlashTimer = 0.35;
    arcMat.opacity = 1.0;
    spawnSparks(targetWorld, ARC_SPARK_COLOR, 14);
  }

  // Dynamic Sector Anomalies: Rogue Cryo-Comet & Derelict Black-Box Signal Flare
  const cometCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-110, 52, -30),
    new THREE.Vector3(35, 34, -105),
    new THREE.Vector3(175, 24, -185),
    new THREE.Vector3(295, 12, -265)
  ]);
  const cryoCometGroup = new THREE.Group();
  cryoCometGroup.visible = false;
  {
    const cometCore = new THREE.Mesh(
      new THREE.IcosahedronGeometry(3.2, 1),
      new THREE.MeshStandardMaterial({ color: 0xe5e5e5, emissive: 0x00f5d4, emissiveIntensity: 2.2, flatShading: true })
    );
    const cometTail = new THREE.Mesh(
      new THREE.ConeGeometry(4.2, 26, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x00f5d4, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    cometTail.rotation.x = Math.PI * 0.5;
    cometTail.position.z = 14;
    const cometLight = new THREE.PointLight(0x00f5d4, 90, 120, 1.4);
    cryoCometGroup.add(cometCore, cometTail, cometLight);
  }
  scene.add(cryoCometGroup);
  let cometShedTimer = 0;

  const blackBoxLocations = [
    new THREE.Vector3(-24, 10, -210),
    new THREE.Vector3(-56, 20, -320),
    new THREE.Vector3(-84, 30, -415)
  ];
  const blackBoxBeaconGroup = new THREE.Group();
  const blackBoxMat = new THREE.MeshBasicMaterial({ color: 0xfca311, wireframe: true, transparent: true, opacity: 0.9 });
  {
    const boxMesh = new THREE.Mesh(new THREE.OctahedronGeometry(2.1, 0), blackBoxMat);
    const ringMesh = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.22, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0x00f5d4, transparent: true, opacity: 0.7 })
    );
    blackBoxBeaconGroup.add(boxMesh, ringMesh);
  }
  blackBoxBeaconGroup.position.copy(blackBoxLocations[0]);
  scene.add(blackBoxBeaconGroup);

  // Region 4: Abyssal Magnetar Trench Core & Accretion Rings
  const magnetarGroup = new THREE.Group();
  magnetarGroup.position.copy(CONFIG.world.magnetarPos);
  scene.add(magnetarGroup);
  let magRing1Mat = null;
  let magRing2Mat = null;
  {
    const magCore = new THREE.Mesh(
      new THREE.SphereGeometry(7.5, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0x00f5d4 })
    );
    magRing1Mat = new THREE.MeshStandardMaterial({ color: 0x14213d, emissive: 0xfca311, emissiveIntensity: 2.1 });
    const magRing1 = new THREE.Mesh(new THREE.TorusGeometry(24, 1.35, 8, 48), magRing1Mat);
    magRing1.rotation.x = Math.PI * 0.38;
    magRing2Mat = new THREE.MeshBasicMaterial({ color: 0xff2a54, wireframe: true, transparent: true, opacity: 0.6 });
    const magRing2 = new THREE.Mesh(new THREE.TorusGeometry(34, 0.85, 8, 48), magRing2Mat);
    magRing2.rotation.y = Math.PI * 0.3;
    const magLight = new THREE.PointLight(0x00f5d4, 240, 260, 1.3);
    magnetarGroup.add(magCore, magRing1, magRing2, magLight);
  }

  function syncStarForgeVisuals(builtCount) {
    for (let i = 0; i < forgeSegments.length; i++) {
      const isBuilt = i < builtCount;
      forgeSegments[i].built = isBuilt;
      forgeSegments[i].solidGroup.visible = isBuilt;
      forgeSegments[i].scaffold.visible = !isBuilt;

      const nextBuilt = ((i + 1) % forgeSegments.length) < builtCount;
      if (forgeEnergyArcs[i]) {
        forgeEnergyArcs[i].mesh.visible = isBuilt && (nextBuilt || builtCount === 1);
      }
    }
    if (forgeLight) forgeLight.intensity = 160 + builtCount * 42;
    if (forgeArcLight) forgeArcLight.intensity = builtCount * 18;
  }

  // Hollow Derelict Megaship Rib-Cage (TITAN-IX) + Stark #000000 Silhouette Mode
  const silhouetteBlackMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const megashipGroup = new THREE.Group();
  megashipGroup.position.copy(CONFIG.world.megashipPos);
  megashipGroup.rotation.set(0.11, 0.34, -0.21);
  scene.add(megashipGroup);
  megashipGroup.updateMatrixWorld(true);
  const megashipInvMatrix = new THREE.Matrix4().copy(megashipGroup.matrixWorld).invert();
  const shipRingColliders = [];
  const shipBoxColliders = [];
  const megashipLitSwaps = [];
  let megashipConduitMat = null;
  let megashipReactorMat = null;
  let silhouetteModeActive = true;
  {
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x2a3950, roughness: 0.65, metalness: 0.78, flatShading: true });
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x162032, roughness: 0.78, metalness: 0.65, flatShading: true });
    const conduitMat = new THREE.MeshStandardMaterial({ color: 0x14213d, emissive: 0x00f5d4, emissiveIntensity: 1.7 });
    megashipConduitMat = conduitMat;

    const rng = createSeededRng(2077);
    const halfLen = CONFIG.world.megashipHalfLen;
    const ringRadius = 36;
    const d = SCRATCH.dummy;

    const ribMats = [];
    for (let r = 0; r < 15; r++) {
      const z = -halfLen + (r / 14) * (halfLen * 2);
      const rad = ringRadius * (1.0 - 0.18 * Math.pow(Math.abs(z) / halfLen, 1.8));
      const breachCenter = (r % 3 === 1) ? rng() * Math.PI * 2 : -99;
      shipRingColliders.push({ z, innerR: rad - 3.0, outerR: rad + 3.4, halfThick: 3.6, breachCenter, breachHalf: 0.58 });
      for (let s = 0; s < 20; s++) {
        const theta = (s / 20) * Math.PI * 2;
        if (breachCenter > -10) {
          let diff = Math.abs(theta - breachCenter);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          if (diff < 0.58) continue;
        }
        d.position.set(Math.cos(theta) * rad, Math.sin(theta) * rad, z);
        d.rotation.set(0, 0, theta + Math.PI * 0.5);
        d.scale.set(0.92 + rng() * 0.16, 1, 1);
        d.updateMatrix();
        ribMats.push(d.matrix.clone());
      }
    }
    const ribMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(11.5, 5.2, 6.5), ribMat, ribMats.length);
    ribMats.forEach((m, i) => ribMesh.setMatrixAt(i, m));
    ribMesh.instanceMatrix.needsUpdate = true;
    megashipGroup.add(ribMesh);
    megashipLitSwaps.push({ mesh: ribMesh, litMat: ribMat });

    // Broken cylindrical torus hull ribs framing the derelict silhouette
    const torusConfigs = [
      { z: -135, arc: Math.PI * 1.25, rotZ: 0.45, rad: 38.5, tube: 1.5 },
      { z: -42,  arc: Math.PI * 0.92, rotZ: -1.15, rad: 39.2, tube: 1.65 },
      { z: 54,   arc: Math.PI * 1.18, rotZ: 1.9, rad: 38.8, tube: 1.5 },
      { z: 142,  arc: Math.PI * 0.85, rotZ: -0.35, rad: 37.2, tube: 1.4 }
    ];
    for (const tc of torusConfigs) {
      const tMesh = new THREE.Mesh(new THREE.TorusGeometry(tc.rad, tc.tube, 8, 28, tc.arc), ribMat);
      tMesh.position.set(0, 0, tc.z);
      tMesh.rotation.z = tc.rotZ;
      megashipGroup.add(tMesh);
      megashipLitSwaps.push({ mesh: tMesh, litMat: ribMat });
    }

    // Prominent dorsal fin assembly along top spine
    const finMain = new THREE.Mesh(new THREE.BoxGeometry(4.2, 26, 92), hullMat);
    finMain.position.set(0, ringRadius + 13, -18);
    finMain.rotation.x = -0.22;
    megashipGroup.add(finMain);
    megashipLitSwaps.push({ mesh: finMain, litMat: hullMat });

    const finSpire = new THREE.Mesh(new THREE.BoxGeometry(2.6, 18, 42), ribMat);
    finSpire.position.set(0, ringRadius + 24, -44);
    finSpire.rotation.x = -0.38;
    megashipGroup.add(finSpire);
    megashipLitSwaps.push({ mesh: finSpire, litMat: ribMat });

    const girderGeo = new THREE.BoxGeometry(5.5, 5.5, halfLen * 2 + 20);
    for (const ang of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
      const gx = Math.cos(ang) * (ringRadius + 1.5), gy = Math.sin(ang) * (ringRadius + 1.5);
      const gMesh = new THREE.Mesh(girderGeo, ribMat);
      gMesh.position.set(gx, gy, 0);
      megashipGroup.add(gMesh);
      megashipLitSwaps.push({ mesh: gMesh, litMat: ribMat });
      shipBoxColliders.push({ minX: gx - 3.2, maxX: gx + 3.2, minY: gy - 3.2, maxY: gy + 3.2, minZ: -halfLen - 10, maxZ: halfLen + 10 });
    }

    const plateMats = [];
    for (let z = -halfLen + 18; z <= halfLen - 18; z += 36) {
      const rad = (ringRadius + 4.2) * (1.0 - 0.18 * Math.pow(Math.abs(z) / halfLen, 1.8));
      for (let k = 0; k < 10; k++) {
        if (rng() < 0.45) continue;
        const theta = (k / 10) * Math.PI * 2 + z * 0.005;
        d.position.set(Math.cos(theta) * rad, Math.sin(theta) * rad, z + (rng() - 0.5) * 6);
        d.rotation.set((rng() - 0.5) * 0.14, (rng() - 0.5) * 0.1, theta + Math.PI * 0.5);
        d.scale.set(0.85 + rng() * 0.35, 1, 0.8 + rng() * 0.4);
        d.updateMatrix();
        plateMats.push(d.matrix.clone());
      }
    }
    const plateMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(18, 2.2, 34), hullMat, plateMats.length);
    plateMats.forEach((m, i) => plateMesh.setMatrixAt(i, m));
    plateMesh.instanceMatrix.needsUpdate = true;
    megashipGroup.add(plateMesh);
    megashipLitSwaps.push({ mesh: plateMesh, litMat: hullMat });

    const railGeo = new THREE.CylinderGeometry(0.55, 0.55, halfLen * 1.85, 8);
    railGeo.rotateX(Math.PI * 0.5);
    for (const ang of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
      const rail = new THREE.Mesh(railGeo, conduitMat);
      rail.position.set(Math.cos(ang) * 29.5, Math.sin(ang) * 29.5, 0);
      megashipGroup.add(rail);
    }

    megashipReactorMat = new THREE.MeshStandardMaterial({ color: 0x20152d, emissive: 0xfca311, emissiveIntensity: 2.2 });
    const reactorRing = new THREE.Mesh(
      new THREE.TorusGeometry(23, 2.1, 10, 32, Math.PI * 1.65),
      megashipReactorMat
    );
    reactorRing.position.set(0, 0, -14);
    reactorRing.rotation.z = 0.55;
    megashipGroup.add(reactorRing);
  }

  function setSilhouetteMode(active) {
    silhouetteModeActive = active;
    for (let i = 0; i < megashipLitSwaps.length; i++) {
      const entry = megashipLitSwaps[i];
      entry.mesh.material = active ? silhouetteBlackMat : entry.litMat;
    }
    if (megashipConduitMat) megashipConduitMat.emissiveIntensity = active ? 0.0 : 1.7;
    if (megashipReactorMat) megashipReactorMat.emissiveIntensity = active ? 0.0 : 2.2;
  }
  setSilhouetteMode(true);

  // Beat 2: Procedural 3D Zero-G Tethered Astronaut + Damaged Spherical Drone Pod (Pure #000000 Silhouettes)
  const silhouetteSetpieceGroup = new THREE.Group();
  silhouetteSetpieceGroup.position.set(-10.5, 16.2, -46);
  scene.add(silhouetteSetpieceGroup);
  {
    const astro = new THREE.Group();
    astro.position.set(-1.7, 0.75, 0.3);
    astro.rotation.set(0.28, -0.45, 0.34);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), silhouetteBlackMat);
    helmet.position.set(0, 0.78, 0);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.84, 0.42), silhouetteBlackMat);
    torso.position.set(0, 0.14, 0);
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.68, 0.34), silhouetteBlackMat);
    pack.position.set(0, 0.18, 0.34);

    const armGeo = new THREE.CylinderGeometry(0.11, 0.10, 0.72, 8);
    const armL = new THREE.Mesh(armGeo, silhouetteBlackMat);
    armL.position.set(-0.46, 0.34, -0.18);
    armL.rotation.set(0.65, 0, 0.62);
    const armR = new THREE.Mesh(armGeo, silhouetteBlackMat);
    armR.position.set(0.45, 0.22, -0.12);
    armR.rotation.set(0.42, 0, -0.52);

    const legGeo = new THREE.CylinderGeometry(0.13, 0.11, 0.86, 8);
    const legL = new THREE.Mesh(legGeo, silhouetteBlackMat);
    legL.position.set(-0.20, -0.62, 0.12);
    legL.rotation.set(-0.34, 0, 0.16);
    const legR = new THREE.Mesh(legGeo, silhouetteBlackMat);
    legR.position.set(0.22, -0.58, -0.14);
    legR.rotation.set(0.28, 0, -0.22);

    astro.add(helmet, torso, pack, armL, armR, legL, legR);
    silhouetteSetpieceGroup.add(astro);

    const pod = new THREE.Group();
    pod.position.set(1.85, -0.55, -0.45);
    pod.rotation.set(-0.22, 0.35, -0.26);

    const podSphere = new THREE.Mesh(new THREE.SphereGeometry(1.18, 14, 12), silhouetteBlackMat);
    const podRing = new THREE.Mesh(new THREE.TorusGeometry(1.26, 0.14, 6, 18, Math.PI * 1.4), silhouetteBlackMat);
    podRing.rotation.set(0.7, 0.3, 0.5);
    const antGeo = new THREE.CylinderGeometry(0.035, 0.05, 1.45, 6);
    const ant1 = new THREE.Mesh(antGeo, silhouetteBlackMat);
    ant1.position.set(0.42, 1.28, 0.15);
    ant1.rotation.set(0.2, 0, -0.35);
    const ant2 = new THREE.Mesh(antGeo, silhouetteBlackMat);
    ant2.position.set(-0.68, 0.92, -0.25);
    ant2.rotation.set(-0.35, 0, 0.58);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 0.65), silhouetteBlackMat);
    fin.position.set(0.85, -0.65, 0.1);
    fin.rotation.set(0.15, 0.25, -0.5);
    pod.add(podSphere, podRing, ant1, ant2, fin);
    silhouetteSetpieceGroup.add(pod);

    const tetherCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.42, 0.84, 0.65),
      new THREE.Vector3(-0.65, 0.15, 1.15),
      new THREE.Vector3(0.42, -0.75, 0.45),
      new THREE.Vector3(1.18, -0.58, -0.25)
    ]);
    const umbilical = new THREE.Mesh(
      new THREE.TubeGeometry(tetherCurve, 24, 0.055, 6, false),
      silhouetteBlackMat
    );
    silhouetteSetpieceGroup.add(umbilical);
  }

  // 420 Instanced Asteroids (Titanium, Helium-3, Aether Crystals)
  const asteroidShaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOctaves: { value: 4 },
      uStarDir: { value: CONFIG.world.blueGiantDir },
      uFogDensity: { value: BOOT_FOG_DENSITY },
      uShipPos: { value: new THREE.Vector3() },
      uShipDir: { value: new THREE.Vector3(0, 0, -1) },
      uFloodOn: { value: 1.0 },
      uScannerPulse: { value: -9999.0 },
      uScannerMax: { value: 315.0 },
      uScanHighlight: { value: 0.0 }
    },
    vertexShader: SHADERS.asteroidVertex,
    fragmentShader: SHADERS.noise3D + SHADERS.asteroidFragment
  });

  const VARIANTS = CONFIG.world.asteroidVariants;
  const PER_VARIANT = Math.ceil(CONFIG.world.asteroidCount / VARIANTS);
  const asteroidMeshes = [];
  const asteroids = [];
  const heroAsteroids = [];
  const asteroidSpatialGrid = new SpatialHashGrid(120);
  const localQueryBuffer = [];
  const rayQueryBuffer = [];
  const sonarQueryBuffer = [];
  {
    const rng = createSeededRng(5510);
    const localCheck = new THREE.Vector3();
    const d = SCRATCH.dummy;
    const launchEntryPoint = new THREE.Vector3(0, 0, 185).applyMatrix4(megashipGroup.matrixWorld);
    const launchStartRef = new THREE.Vector3(-14, 10, -28);
    const launchSeg = new THREE.Line3(launchStartRef, launchEntryPoint);
    const closestOnLaunch = new THREE.Vector3();
    const heroSpecs = [
      { pos: new THREE.Vector3(17, 5, -66), mineralType: 2, scale: 5.4 },
      { pos: new THREE.Vector3(-4, 19, -88), mineralType: 1, scale: 6.1 },
      { pos: new THREE.Vector3(21, 14, -78), mineralType: 0, scale: 5.0 }
    ];
    for (let v = 0; v < VARIANTS; v++) {
      const geo = createLowPolyRockGeometry(v + 1.3);
      const instAttr = new Float32Array(PER_VARIANT * 4);
      geo.setAttribute('aMineralData', new THREE.InstancedBufferAttribute(instAttr, 4));
      const mesh = new THREE.InstancedMesh(geo, asteroidShaderMat, PER_VARIANT);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      for (let i = 0; i < PER_VARIANT; i++) {
        const isHero = v === 0 && i < heroSpecs.length;
        const pos = new THREE.Vector3();
        if (isHero) {
          pos.copy(heroSpecs[i].pos);
        } else {
          let valid = false;
          for (let tries = 0; tries < 30 && !valid; tries++) {
            const ang = rng() * Math.PI * 2, rad = 54 + Math.pow(rng(), 0.72) * 560;
            pos.set(Math.cos(ang) * rad, (rng() - 0.5) * 240, Math.sin(ang) * rad - 160);
            if (pos.length() < 42 || pos.distanceTo(CONFIG.world.starForgePos) < 56) continue;
            if (pos.distanceTo(launchStartRef) < 32) continue;
            launchSeg.closestPointToPoint(pos, true, closestOnLaunch);
            if (pos.distanceTo(closestOnLaunch) < 22) continue;
            localCheck.copy(pos).applyMatrix4(megashipInvMatrix);
            if (Math.abs(localCheck.z) < 260 && Math.hypot(localCheck.x, localCheck.y) < 46) continue;
            valid = true;
          }
        }
        const scale = isHero ? heroSpecs[i].scale : (2.8 + Math.pow(rng(), 1.55) * 11.5);
        const mRoll = rng();
        const mineralType = isHero
          ? heroSpecs[i].mineralType
          : (pos.distanceTo(CONFIG.world.megashipPos) < 190
            ? (mRoll < 0.55 ? 2 : 1)
            : (mRoll < 0.48 ? 0 : (mRoll < 0.82 ? 1 : 2)));
        const maxOre = Math.round(scale * (mineralType === 2 ? 12 : 16));
        const rec = {
          astId: asteroids.length,
          variant: v,
          instanceId: i,
          position: pos,
          scale,
          radius: scale * 1.05,
          quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 6.28, rng() * 6.28, rng() * 6.28)),
          rotAxis: new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(),
          rotSpeed: (0.06 + rng() * 0.24) * (rng() < 0.5 ? 1 : -1),
          seed: rng() * 100,
          mineralType,
          ore: maxOre,
          maxOre,
          hitFlash: 0,
          chunkAccum: 0,
          respawnTimer: 0
        };
        asteroids.push(rec);
        asteroidSpatialGrid.insert(rec, rec.position);
        if (isHero) heroAsteroids.push(rec);

        instAttr[i * 4 + 0] = rec.seed;
        instAttr[i * 4 + 1] = rec.mineralType;
        instAttr[i * 4 + 2] = 1.0;
        instAttr[i * 4 + 3] = 0.0;

        d.position.copy(rec.position);
        d.quaternion.copy(rec.quaternion);
        d.scale.setScalar(rec.scale);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      scene.add(mesh);
      asteroidMeshes.push(mesh);
    }
  }

  // Player Ship Rig, Exterior Ship (Menu Orbit), Cockpit, Floodlight, Beams, Sparks, Ore & Trails
  const shipGroup = new THREE.Group();
  shipGroup.position.set(-14, 10, -28);
  scene.add(shipGroup);
  shipGroup.add(camera);

  // Translucent Hexagonal / Fresnel Energy Shield-Impact Flash Bubble
  const shieldBubbleGeo = new THREE.IcosahedronGeometry(3.2, 2);
  const shieldBubbleMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uColorA: { value: new THREE.Color(0x00f5d4) },
      uColorB: { value: new THREE.Color(0xfca311) }
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlash;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        if (uFlash <= 0.005) discard;
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 2.2);
        float hexWave = abs(sin(vLocalPos.x * 4.5 + uTime * 8.0) * sin(vLocalPos.y * 4.5 - uTime * 6.0) * sin(vLocalPos.z * 4.5));
        float grid = smoothstep(0.08, 0.35, hexWave);
        vec3 col = mix(uColorA, uColorB, 1.0 - uFlash);
        float alpha = uFlash * (0.28 + 0.58 * rim + 0.32 * grid);
        gl_FragColor = vec4(col * (1.2 + uFlash), clamp(alpha, 0.0, 0.85));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const shieldBubbleMesh = new THREE.Mesh(shieldBubbleGeo, shieldBubbleMat);
  shieldBubbleMesh.visible = false;
  shipGroup.add(shieldBubbleMesh);

  const rigAccentMat = new THREE.MeshBasicMaterial({ color: 0x00f5d4 });
  const cockpitRig = new THREE.Group();
  camera.add(cockpitRig);
  {
    const armMat = new THREE.MeshStandardMaterial({ color: 0x14213d, roughness: 0.45, metalness: 0.85 });
    const armGeo = new THREE.BoxGeometry(0.11, 0.09, 0.92);
    const tipGeo = new THREE.CylinderGeometry(0.025, 0.045, 0.24, 8);
    tipGeo.rotateX(Math.PI * 0.5);
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(armGeo, armMat);
      arm.position.set(side * 0.54, -0.35, -0.52);
      arm.rotation.set(0.08, side * -0.14, 0);
      cockpitRig.add(arm);
      const tip = new THREE.Mesh(tipGeo, rigAccentMat);
      tip.position.set(side * 0.58, -0.32, -0.95);
      cockpitRig.add(tip);
    }
  }

  // Distinct 3-Class Procedural Ship Hulls + Wireframe Materialize + Thruster Glow & Launch Plumes
  const SHIP_THRUSTER_HEX = {
    vanguard: 0x00f5d4,
    titan: 0xfca311,
    specter: 0xff2a54
  };
  const SHOWCASE_SHIP_DIST = {
    vanguard: 12.6,
    titan: 16.0,
    specter: 11.6
  };
  const SHOWCASE_FOV = 50;
  const FLIGHT_FOV = 65;

  const shipExterior = new THREE.Group();
  shipGroup.add(shipExterior);
  const hullExtMat = new THREE.MeshStandardMaterial({ color: 0x14213d, roughness: 0.34, metalness: 0.88, flatShading: true });
  const trimExtMat = new THREE.MeshStandardMaterial({ color: 0xe5e5e5, roughness: 0.28, metalness: 0.92 });
  const thrusterGlowMat = new THREE.MeshBasicMaterial({
    color: SHIP_THRUSTER_HEX[STATE.shipClass] || 0x00f5d4
  });
  const showcaseThrusterLight = new THREE.PointLight(SHIP_THRUSTER_HEX[STATE.shipClass] || 0x00f5d4, 9, 20, 1.5);
  showcaseThrusterLight.position.set(0, 0, 3.8);
  shipExterior.add(showcaseThrusterLight);

  // Studio-grade 3-point rim lighting rig around the entry showcase hull
  const showcaseKeyLight = new THREE.PointLight(0x4cc9f0, 44, 42, 1.35);
  showcaseKeyLight.position.set(7.2, 5.4, 7.2);
  const showcaseRimLight = new THREE.PointLight(0xfca311, 72, 46, 1.35);
  showcaseRimLight.position.set(-8.4, 4.4, -7.8);
  const showcaseFillLight = new THREE.PointLight(0x14213d, 18, 34, 1.4);
  showcaseFillLight.position.set(-6.0, -4.6, 8.4);
  shipGroup.add(showcaseKeyLight, showcaseRimLight, showcaseFillLight);

  // Holographic wireframe overlay + 0.45s laser scanline sweep plane
  const holoWireMat = new THREE.MeshBasicMaterial({
    color: 0xfca311,
    wireframe: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const holoScanGroup = new THREE.Group();
  holoScanGroup.visible = false;
  const holoScanRingGeo = new THREE.TorusGeometry(2.95, 0.055, 8, 44);
  const holoScanRingMat = new THREE.MeshBasicMaterial({
    color: 0x00f5d4,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const holoScanDiscGeo = new THREE.CircleGeometry(2.92, 36);
  const holoScanDiscMat = new THREE.MeshBasicMaterial({
    color: 0xfca311,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  holoScanGroup.add(new THREE.Mesh(holoScanRingGeo, holoScanRingMat), new THREE.Mesh(holoScanDiscGeo, holoScanDiscMat));
  shipExterior.add(holoScanGroup);

  const plumeMat = new THREE.MeshBasicMaterial({
    color: SHIP_THRUSTER_HEX[STATE.shipClass] || 0x00f5d4,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  const hullVariants = {};
  const launchPlumes = [];
  let activeHullKey = STATE.shipClass || 'vanguard';
  let materializeTimer = 0;
  let showcaseSpinKick = 0;
  let showcaseCamDist = SHOWCASE_SHIP_DIST[activeHullKey] || 12.6;

  function addHullPart(parent, wireParent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.scale.set(scale[0], scale[1], scale[2]);
    parent.add(mesh);

    const wMesh = new THREE.Mesh(geo, holoWireMat);
    wMesh.position.copy(mesh.position);
    wMesh.rotation.copy(mesh.rotation);
    wMesh.scale.copy(mesh.scale).multiplyScalar(1.03);
    wireParent.add(wMesh);
    return mesh;
  }

  {
    const plumeGeo = new THREE.ConeGeometry(0.45, 3.8, 10);
    plumeGeo.rotateX(Math.PI * 0.5);
    plumeGeo.translate(0, 0, 1.9);
    const nozzleGlowGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.28, 10);
    nozzleGlowGeo.rotateX(Math.PI * 0.5);

    const makeVariant = (key, builder) => {
      const root = new THREE.Group();
      const solid = new THREE.Group();
      const wire = new THREE.Group();
      const plumes = new THREE.Group();
      plumes.visible = false;
      builder(solid, wire, plumes);
      root.add(solid, wire, plumes);
      root.visible = key === activeHullKey;
      shipExterior.add(root);
      hullVariants[key] = { root, solid, wire, plumes };
    };

    // 1. Vanguard Scout: Sleek twin-nacelle reconnaissance hull
    const vBodyGeo = new THREE.CylinderGeometry(0.55, 0.95, 4.8, 8);
    vBodyGeo.rotateX(Math.PI * 0.5);
    const vNoseGeo = new THREE.ConeGeometry(0.6, 2.4, 8);
    vNoseGeo.rotateX(-Math.PI * 0.5);
    const vWingGeo = new THREE.BoxGeometry(5.6, 0.16, 1.5);
    const vNacelleGeo = new THREE.CylinderGeometry(0.36, 0.42, 3.2, 8);
    vNacelleGeo.rotateX(Math.PI * 0.5);
    const vCanopyGeo = new THREE.BoxGeometry(0.82, 0.48, 1.9);
    makeVariant('vanguard', (s, w, p) => {
      addHullPart(s, w, vBodyGeo, hullExtMat, [0, 0, 0]);
      addHullPart(s, w, vNoseGeo, trimExtMat, [0, 0, -3.5]);
      addHullPart(s, w, vWingGeo, hullExtMat, [0, -0.08, 0.55]);
      addHullPart(s, w, vCanopyGeo, rigAccentMat, [0, 0.52, -0.8]);
      for (const side of [-1, 1]) {
        addHullPart(s, w, vNacelleGeo, trimExtMat, [side * 2.1, 0.05, 0.9]);
        addHullPart(s, w, nozzleGlowGeo, thrusterGlowMat, [side * 2.1, 0.05, 2.52]);
        const pm = new THREE.Mesh(plumeGeo, plumeMat);
        pm.position.set(side * 2.1, 0.05, 2.55);
        p.add(pm);
        launchPlumes.push(pm);
      }
    });

    // 2. Titan Hauler: Heavy industrial multi-pod ore carrier
    const tSpineGeo = new THREE.BoxGeometry(2.3, 1.35, 6.2);
    const tProwGeo = new THREE.BoxGeometry(3.2, 1.5, 1.4);
    const tStrutGeo = new THREE.BoxGeometry(7.2, 0.35, 1.1);
    const tPodGeo = new THREE.CylinderGeometry(0.82, 0.82, 2.5, 8);
    tPodGeo.rotateX(Math.PI * 0.5);
    const tBridgeGeo = new THREE.BoxGeometry(1.6, 0.85, 1.7);
    makeVariant('titan', (s, w, p) => {
      addHullPart(s, w, tSpineGeo, hullExtMat, [0, 0, 0]);
      addHullPart(s, w, tProwGeo, trimExtMat, [0, -0.1, -3.2]);
      addHullPart(s, w, tStrutGeo, trimExtMat, [0, 0, -0.8]);
      addHullPart(s, w, tStrutGeo, trimExtMat, [0, 0, 1.6]);
      addHullPart(s, w, tBridgeGeo, rigAccentMat, [0, 0.95, -1.8]);
      for (const side of [-1, 1]) {
        addHullPart(s, w, tPodGeo, trimExtMat, [side * 2.8, -0.15, -0.8]);
        addHullPart(s, w, tPodGeo, hullExtMat, [side * 2.8, -0.15, 1.6]);
        addHullPart(s, w, nozzleGlowGeo, thrusterGlowMat, [side * 0.85, 0, 3.12], [0, 0, 0], [1.45, 1.45, 1.0]);
        const pm = new THREE.Mesh(plumeGeo, plumeMat);
        pm.position.set(side * 0.85, 0, 3.1);
        pm.scale.set(1.3, 1.3, 1.1);
        p.add(pm);
        launchPlumes.push(pm);
      }
    });

    // 3. Specter Interceptor: Angular delta-wing precision hull
    const sCoreGeo = new THREE.ConeGeometry(0.95, 6.4, 4);
    sCoreGeo.rotateX(-Math.PI * 0.5);
    const sDeltaGeo = new THREE.ConeGeometry(2.7, 4.4, 4);
    sDeltaGeo.rotateX(-Math.PI * 0.5);
    const sFinGeo = new THREE.BoxGeometry(0.14, 1.25, 1.6);
    const sCanopyGeo = new THREE.BoxGeometry(0.65, 0.38, 2.1);
    makeVariant('specter', (s, w, p) => {
      addHullPart(s, w, sCoreGeo, hullExtMat, [0, 0, -0.8], [0, 0, Math.PI * 0.25]);
      addHullPart(s, w, sDeltaGeo, hullExtMat, [0, -0.05, 0.8], [0, 0, Math.PI * 0.25], [1.65, 0.16, 1.0]);
      addHullPart(s, w, sCanopyGeo, rigAccentMat, [0, 0.42, -1.1]);
      addHullPart(s, w, nozzleGlowGeo, thrusterGlowMat, [0, 0, 2.48], [0, 0, 0], [1.25, 1.25, 1.1]);
      for (const side of [-1, 1]) {
        addHullPart(s, w, sFinGeo, trimExtMat, [side * 1.4, 0.45, 1.5], [0, 0, side * -0.45]);
      }
      const pm = new THREE.Mesh(plumeGeo, plumeMat);
      pm.position.set(0, 0, 2.5);
      pm.scale.set(1.15, 1.15, 1.3);
      p.add(pm);
      launchPlumes.push(pm);
    });
  }

  function triggerHullMaterialize(shipKey = STATE.shipClass) {
    const key = hullVariants[shipKey] ? shipKey : 'vanguard';
    activeHullKey = key;
    for (const k of Object.keys(hullVariants)) {
      hullVariants[k].root.visible = k === key;
    }
    materializeTimer = 0.45;
    showcaseSpinKick += 0.72;
    const tHex = SHIP_THRUSTER_HEX[key] || 0x00f5d4;
    thrusterGlowMat.color.setHex(tHex);
    showcaseThrusterLight.color.setHex(tHex);
    plumeMat.color.setHex(tHex);
    holoWireMat.color.setHex(tHex);
    holoScanRingMat.color.setHex(tHex);
  }

  const floodLight = new THREE.SpotLight(0xdaf4ff, 180, 260, Math.PI * 0.24, 0.55, 1.35);
  floodLight.position.set(0, -0.2, -0.6);
  const floodTarget = new THREE.Object3D();
  floodTarget.position.set(0, 0, -40);
  camera.add(floodLight, floodTarget);
  floodLight.target = floodTarget;

  const sonarSphere = new THREE.Mesh(
    new THREE.SphereGeometry(1, 36, 24),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color(0xfca311) } },
      vertexShader: SHADERS.sonarVertex,
      fragmentShader: SHADERS.sonarFragment
    })
  );
  sonarSphere.visible = false;
  scene.add(sonarSphere);

  const beamGeo = new THREE.CylinderGeometry(0.055, 0.08, 1, 8, 1, true);
  beamGeo.translate(0, 0.5, 0);
  beamGeo.rotateX(Math.PI * 0.5);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfca311,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const beamLeft = new THREE.Mesh(beamGeo, beamMat);
  const beamRight = new THREE.Mesh(beamGeo, beamMat);
  beamLeft.visible = false;
  beamRight.visible = false;
  scene.add(beamLeft, beamRight);

  // Pooled Impact Sparks, Collectible Ore Chunks, Tractor Lines & Thruster Trails
  const SPARK_POOL = 220;
  const sparkPos = new Float32Array(SPARK_POOL * 3);
  const sparkVel = new Float32Array(SPARK_POOL * 3);
  const sparkLife = new Float32Array(SPARK_POOL);
  const sparkCol = new Float32Array(SPARK_POOL * 3);
  let sparkCursor = 0;
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
  const sparkPoints = new THREE.Points(
    sparkGeo,
    new THREE.PointsMaterial({ size: 0.9, vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  sparkPoints.frustumCulled = false;
  scene.add(sparkPoints);

  function spawnSparks(origin, color, count = 6) {
    for (let i = 0; i < count; i++) {
      const idx = sparkCursor;
      sparkCursor = (sparkCursor + 1) % SPARK_POOL;
      sparkPos[idx * 3 + 0] = origin.x;
      sparkPos[idx * 3 + 1] = origin.y;
      sparkPos[idx * 3 + 2] = origin.z;
      sparkVel[idx * 3 + 0] = (Math.random() - 0.5) * 22;
      sparkVel[idx * 3 + 1] = (Math.random() - 0.5) * 22;
      sparkVel[idx * 3 + 2] = (Math.random() - 0.5) * 22;
      sparkCol[idx * 3 + 0] = color.r;
      sparkCol[idx * 3 + 1] = color.g;
      sparkCol[idx * 3 + 2] = color.b;
      sparkLife[idx] = 0.35 + Math.random() * 0.35;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.color.needsUpdate = true;
  }

  const ORE_POOL = 90;
  const oreInstanced = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.58, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), ORE_POOL);
  oreInstanced.frustumCulled = false;
  scene.add(oreInstanced);
  const orePool = [];
  for (let i = 0; i < ORE_POOL; i++) {
    orePool.push({ index: i, active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), type: 0, rot: Math.random() * 6.28, life: 0 });
    SCRATCH.dummy.position.set(0, -99999, 0);
    SCRATCH.dummy.scale.setScalar(0.001);
    SCRATCH.dummy.updateMatrix();
    oreInstanced.setMatrixAt(i, SCRATCH.dummy.matrix);
    oreInstanced.setColorAt(i, MINERAL_TYPES[0].color);
  }
  oreInstanced.instanceMatrix.needsUpdate = true;
  let oreCursor = 0;

  const ANCIENT_SHARD_COLOR = new THREE.Color(0xff5e7e);

  function spawnOreChunk(worldPos, mineralType) {
    const slot = orePool[oreCursor];
    oreCursor = (oreCursor + 1) % ORE_POOL;
    slot.active = true;
    slot.pos.copy(worldPos);
    slot.vel.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
    slot.type = mineralType;
    slot.life = 30;
    const col = mineralType === 3 ? ANCIENT_SHARD_COLOR : (MINERAL_TYPES[mineralType]?.color || MINERAL_TYPES[0].color);
    oreInstanced.setColorAt(slot.index, col);
    if (oreInstanced.instanceColor) oreInstanced.instanceColor.needsUpdate = true;
  }

  const tractorLinePos = new Float32Array(ORE_POOL * 2 * 3);
  const tractorLineGeo = new THREE.BufferGeometry();
  tractorLineGeo.setAttribute('position', new THREE.BufferAttribute(tractorLinePos, 3));
  const tractorLines = new THREE.LineSegments(
    tractorLineGeo,
    new THREE.LineBasicMaterial({ color: 0xfca311, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending })
  );
  tractorLines.frustumCulled = false;
  scene.add(tractorLines);

  const THRUSTER_POOL = 140;
  const trailPos = new Float32Array(THRUSTER_POOL * 3);
  const trailVel = new Float32Array(THRUSTER_POOL * 3);
  const trailLife = new Float32Array(THRUSTER_POOL);
  for (let i = 0; i < THRUSTER_POOL; i++) trailPos[i * 3 + 1] = -99999;
  let trailCursor = 0;
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  const trailMat = new THREE.PointsMaterial({ size: 0.72, color: 0xfca311, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const thrusterTrails = new THREE.Points(trailGeo, trailMat);
  thrusterTrails.frustumCulled = false;
  scene.add(thrusterTrails);

  function spawnThrusterTrail(origin, dirBack, boost) {
    const idx = trailCursor;
    trailCursor = (trailCursor + 1) % THRUSTER_POOL;
    trailPos[idx * 3 + 0] = origin.x + (Math.random() - 0.5) * 0.25;
    trailPos[idx * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.25;
    trailPos[idx * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.25;
    const spd = boost ? 26 : 12;
    trailVel[idx * 3 + 0] = dirBack.x * spd + (Math.random() - 0.5) * 2.5;
    trailVel[idx * 3 + 1] = dirBack.y * spd + (Math.random() - 0.5) * 2.5;
    trailVel[idx * 3 + 2] = dirBack.z * spd + (Math.random() - 0.5) * 2.5;
    trailLife[idx] = boost ? 0.55 : 0.35;
  }

  function applyQualityPreset(level) {
    const p = CONFIG.qualityPresets[level] || CONFIG.qualityPresets.high;
    STATE.quality = CONFIG.qualityPresets[level] ? level : 'high';
    const dpr = Math.min(window.devicePixelRatio || 1, p.maxDpr);
    STATE.appliedDpr = dpr;

    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = p.shadows;
    blueGiantLight.castShadow = p.shadows;

    composer.setPixelRatio(dpr);
    composer.setSize(window.innerWidth, window.innerHeight);
    bloomPass.enabled = p.bloom;
    bloomPass.strength = p.bloomStrength;
    bloomPass.setSize(window.innerWidth, window.innerHeight);

    dustMat.uniforms.uPixelRatio.value = dpr;
    dustGeo.setDrawRange(0, p.dust);
    nebulaClouds.count = p.clouds;
    godRays.count = p.rays;
    skyMat.uniforms.uOctaves.value = p.octaves;
    cloudMat.uniforms.uOctaves.value = p.octaves;
    asteroidShaderMat.uniforms.uOctaves.value = p.octaves;

    emitStateChange('qualityChanged', { level: STATE.quality, label: p.label });
  }

  function evaluateAutoAdaptiveScaler(now, rawMs) {
    STATE.avgFrameMs = STATE.avgFrameMs * 0.9 + rawMs * 0.1;
    STATE.fps = Math.round(1000 / Math.max(1, STATE.avgFrameMs));
    if (!STATE.autoQuality || now - STATE.bootTime < CONFIG.adaptiveScaler.graceMs) return;

    if (rawMs > CONFIG.adaptiveScaler.frameBudgetMs) STATE.overBudgetCount++;
    else STATE.overBudgetCount = Math.max(0, STATE.overBudgetCount - 1);

    if (now - STATE.lastScalerEval >= CONFIG.adaptiveScaler.checkIntervalMs) {
      STATE.lastScalerEval = now;
      if (STATE.overBudgetCount >= CONFIG.adaptiveScaler.overBudgetThreshold) {
        STATE.overBudgetCount = 0;
        if (STATE.quality === 'high') applyQualityPreset('medium');
        else if (STATE.quality === 'medium') applyQualityPreset('low');
      }
    }
  }

  function handleViewportResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    applyQualityPreset(STATE.quality);
  }

  let orientTimer = null;
  const onOrientation = () => {
    clearTimeout(orientTimer);
    orientTimer = setTimeout(handleViewportResize, 100);
  };
  window.addEventListener('resize', handleViewportResize);
  window.addEventListener('orientationchange', onOrientation);

  function syncProgressionVisuals() {
    const cls = SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard;
    rigAccentMat.color.setHex(cls.accentHex);
    if (STATE.shipClass !== activeHullKey) {
      triggerHullMaterialize(STATE.shipClass);
    }
    const tHex = SHIP_THRUSTER_HEX[STATE.shipClass] || 0x00f5d4;
    const tc = TRAIL_COLORS[STATE.thrusterTrail] || TRAIL_COLORS.amber;
    trailMat.color.setHex(tc.hex);
    const activeGlowHex = (sessionMode.isInSortie() || sessionMode.isDrydockOpen()) ? tc.hex : tHex;
    thrusterGlowMat.color.setHex(activeGlowHex);
    showcaseThrusterLight.color.setHex(activeGlowHex);
    plumeMat.color.setHex(activeGlowHex);
    asteroidShaderMat.uniforms.uScannerMax.value = STATE.scannerRange;
    syncStarForgeVisuals(getConstructedSegments());
  }

  // Beat 2 Pointer Parallax + Beat 3 TITAN-IX Rib-Cage Dive Spline
  let pointerTargetX = 0;
  let pointerTargetY = 0;
  let pointerX = 0;
  let pointerY = 0;
  const onPointerMoveParallax = (e) => {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    pointerTargetX = (e.clientX / vw) * 2 - 1;
    pointerTargetY = (e.clientY / vh) * 2 - 1;
  };
  window.addEventListener('pointermove', onPointerMoveParallax, { passive: true });

  const launchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-14, 10, -28),
    new THREE.Vector3(-14, 10, -40),
    new THREE.Vector3(-14, 10, -52),
    new THREE.Vector3(-14, 10, -64)
  ]);
  const launchPointScratch = new THREE.Vector3();
  const launchTangentScratch = new THREE.Vector3();
  let dustWarpOffset = 0;
  let currentEmergencyPulse = 1.0;

  let camOrbitInitialized = false;
  let drydockCamActive = false;

  function restoreCockpitCamera() {
    drydockCamActive = false;
    camOrbitInitialized = false;
    showcaseKeyLight.visible = false;
    showcaseRimLight.visible = false;
    showcaseFillLight.visible = false;
    floodLight.intensity = STATE.floodLightOn ? 180 : 0;
    shipExterior.visible = false;
    shipExterior.position.set(0, 0, 0);
    shipExterior.rotation.set(0, 0, 0);
    const activeVariant = hullVariants[activeHullKey] || hullVariants.vanguard;
    if (activeVariant) activeVariant.plumes.visible = false;
    cockpitRig.visible = true;
    camera.position.set(0, 0, 0);
    camera.quaternion.identity();
    camera.fov = FLIGHT_FOV;
    camera.updateProjectionMatrix();
  }

  function resetToDrydock() {
    drydockCamActive = false;
    shipGroup.position.set(-14, 10, -28);
    shipGroup.quaternion.identity();
    STATE.velocity.set(0, 0, 0);
    STATE.angVel.set(0, 0, 0);
    shipExterior.rotation.set(0, 0, 0);
    shipExterior.position.set(0, 0, 0);
    camOrbitInitialized = false;
    showcaseKeyLight.visible = true;
    showcaseRimLight.visible = true;
    showcaseFillLight.visible = true;
    dustMat.uniforms.uWarpFactor.value = 0;
    camera.fov = SHOWCASE_FOV;
    camera.updateProjectionMatrix();
    setSilhouetteMode(true);
  }

  function updateCinematicCamera(dt, rawDt, elapsed, phase, callbacks = {}) {
    shipGroup.updateMatrixWorld();

    // Smoothly damp pointer parallax
    pointerX += (pointerTargetX - pointerX) * Math.min(1, dt * 5.2);
    pointerY += (pointerTargetY - pointerY) * Math.min(1, dt * 5.2);
    showcaseSpinKick *= Math.exp(-4.5 * dt);

    // Beat 1: FogExp2 rack-focus reveal + pulsing #FF2A54 crimson emergency light
    const isIntro = phase === 'BOOT_BLACKOUT' || phase === 'ORION_REBOOT';
    const targetFog = phase === 'BOOT_BLACKOUT'
      ? 0.022
      : (phase === 'ORION_REBOOT' ? 0.0085 : CONFIG.world.fogDensity);
    const fogLerpSpeed = isIntro ? 1.8 : 4.2;
    scene.fog.density += (targetFog - scene.fog.density) * Math.min(1, dt * fogLerpSpeed);
    asteroidShaderMat.uniforms.uFogDensity.value = scene.fog.density;

    const targetEmerg = isIntro ? (0.48 + 0.52 * (0.5 + 0.5 * Math.sin(elapsed * 8.2))) : 0.0;
    currentEmergencyPulse += (targetEmerg - currentEmergencyPulse) * Math.min(1, dt * (isIntro ? 12.0 : 5.5));
    cloudMat.uniforms.uEmergencyPulse.value = currentEmergencyPulse;
    dustMat.uniforms.uEmergencyPulse.value = currentEmergencyPulse;
    emergencyLight.intensity = currentEmergencyPulse * 260;
    emergencyLight.position.set(
      shipGroup.position.x - 4.5,
      shipGroup.position.y + 3.2,
      shipGroup.position.z + 6.0
    );

    if (materializeTimer > 0) {
      materializeTimer = Math.max(0, materializeTimer - dt);
      const t = materializeTimer / 0.45;
      const progress = 1.0 - t;
      holoWireMat.opacity = Math.min(0.92, Math.sin(t * Math.PI) * 1.15);
      const pop = 1.0 - t * 0.08;
      shipExterior.scale.setScalar(pop);
      holoScanGroup.visible = true;
      holoScanGroup.position.z = -4.2 + progress * 8.4;
      const pulse = Math.sin(progress * Math.PI);
      holoScanRingMat.opacity = pulse * 0.95;
      holoScanDiscMat.opacity = pulse * 0.24;
    } else {
      holoWireMat.opacity = 0;
      holoScanGroup.visible = false;
      holoScanRingMat.opacity = 0;
      holoScanDiscMat.opacity = 0;
      shipExterior.scale.setScalar(1.0);
    }

    const activeVariant = hullVariants[activeHullKey] || hullVariants.vanguard;
    if (phase === 'DRYDOCK_INSPECT') {
      if (silhouetteModeActive) setSilhouetteMode(false);
      if (!drydockCamActive) {
        drydockCamActive = true;
        camOrbitInitialized = false;
      }
      showcaseKeyLight.visible = true;
      showcaseRimLight.visible = true;
      showcaseFillLight.visible = true;
      floodLight.intensity = 0;
      cockpitRig.visible = false;
      shipExterior.visible = true;
      shipExterior.position.y = Math.sin(elapsed * 1.35) * 0.18;
      shipExterior.rotation.y = elapsed * 0.24 + showcaseSpinKick;
      shipExterior.rotation.z = Math.sin(elapsed * 0.8) * 0.03;

      const tc = TRAIL_COLORS[STATE.thrusterTrail] || TRAIL_COLORS.amber;
      plumeMat.color.setHex(tc.hex);
      thrusterGlowMat.color.setHex(tc.hex);
      showcaseThrusterLight.color.setHex(tc.hex);

      if (activeVariant) activeVariant.plumes.visible = true;
      const idleGlow = 0.42 + 0.14 * Math.sin(elapsed * 20.0);
      plumeMat.opacity = idleGlow;
      showcaseThrusterLight.intensity = 6.5 + idleGlow * 8.0;
      for (let i = 0; i < launchPlumes.length; i++) {
        launchPlumes[i].scale.z = 0.72 + 0.14 * Math.sin(elapsed * 26.0 + i * 1.4);
      }

      // Compute camera framing looking past the docked hull toward Star-Forge inside open Right 42% viewport
      SCRATCH.rayDir.subVectors(CONFIG.world.starForgePos, shipGroup.position);
      if (SCRATCH.rayDir.lengthSq() < 1) SCRATCH.rayDir.set(0, 0, -1);
      SCRATCH.rayDir.normalize();
      SCRATCH.rayOrigin.crossVectors(SCRATCH.rayDir, SCRATCH.axisY);
      if (SCRATCH.rayOrigin.lengthSq() < 0.001) SCRATCH.rayOrigin.set(1, 0, 0);
      SCRATCH.rayOrigin.normalize();

      const swayX = -1.8 + Math.sin(elapsed * 0.28) * 1.1 + pointerX * 1.2;
      SCRATCH.menuCamWorld
        .copy(shipGroup.position)
        .addScaledVector(SCRATCH.rayDir, -11.5)
        .addScaledVector(SCRATCH.rayOrigin, swayX);
      SCRATCH.menuCamWorld.y += 2.6 - pointerY * 0.8;

      const isSplitDesktop = window.innerWidth > 980;
      SCRATCH.hitPoint.copy(shipGroup.position).lerp(CONFIG.world.starForgePos, 0.36);
      SCRATCH.hitPoint.y += 0.3;
      if (isSplitDesktop) {
        // Shift look target left so docked hull + Star-Forge Ring center in open Right 42% Bay Viewport
        SCRATCH.hitPoint.addScaledVector(SCRATCH.rayOrigin, -5.2);
      }

      SCRATCH.menuLookMat.lookAt(SCRATCH.menuCamWorld, SCRATCH.hitPoint, SCRATCH.axisY);
      SCRATCH.menuCamQuat.setFromRotationMatrix(SCRATCH.menuLookMat);
      SCRATCH.invShipMat.copy(shipGroup.matrixWorld).invert();
      SCRATCH.invQuat.copy(shipGroup.quaternion).invert();

      SCRATCH.localShip.copy(SCRATCH.menuCamWorld).applyMatrix4(SCRATCH.invShipMat);
      SCRATCH.rotQuat.copy(SCRATCH.invQuat).multiply(SCRATCH.menuCamQuat);

      if (Math.abs(camera.fov - 56) > 0.05) {
        camera.fov += (56 - camera.fov) * Math.min(1, dt * 4.5);
        camera.updateProjectionMatrix();
      }
      if (!camOrbitInitialized) {
        camera.position.copy(SCRATCH.localShip);
        camera.quaternion.copy(SCRATCH.rotQuat);
        camOrbitInitialized = true;
      } else {
        const alpha = 1 - Math.exp(-Math.min(1, dt * 5.0));
        camera.position.lerp(SCRATCH.localShip, alpha);
        camera.quaternion.slerp(SCRATCH.rotQuat, alpha);
      }
      return;
    }

    if (phase === 'LAUNCH_TRANSITION') {
      if (silhouetteModeActive) setSilhouetteMode(false);
      showcaseKeyLight.visible = true;
      showcaseRimLight.visible = true;
      showcaseFillLight.visible = true;
      floodLight.intensity = 0;
      cockpitRig.visible = false;
      shipExterior.visible = true;
      shipExterior.rotation.y *= Math.exp(-8.5 * dt);
      shipExterior.rotation.z *= Math.exp(-8.5 * dt);
      shipExterior.position.y *= Math.exp(-8.5 * dt);
      if (activeVariant) activeVariant.plumes.visible = true;

      STATE.launchProgress = Math.min(1, STATE.launchProgress + Math.min(0.12, rawDt) / 1.85);
      const t = STATE.launchProgress;
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      // Accelerate ship smoothly forward from orbital drydock toward sector center
      launchCurve.getPoint(ease, launchPointScratch);
      launchCurve.getTangent(ease, launchTangentScratch);
      shipGroup.position.copy(launchPointScratch);
      SCRATCH.menuLookMat.lookAt(SCRATCH.zeroVec, launchTangentScratch, SCRATCH.axisY);
      shipGroup.quaternion.setFromRotationMatrix(SCRATCH.menuLookMat);
      shipGroup.updateMatrixWorld();

      // Ignite full thruster plumes & exhaust trails
      plumeMat.opacity = Math.min(0.96, 0.38 + Math.sin(t * Math.PI) * 0.85);
      for (let i = 0; i < launchPlumes.length; i++) {
        launchPlumes[i].scale.z = 1.05 + Math.sin(elapsed * 48 + i) * 0.28 + t * 0.95;
      }
      if (t < 0.62) {
        SCRATCH.emitterWorld.copy(shipGroup.position).addScaledVector(launchTangentScratch, -3.2);
        spawnThrusterTrail(SCRATCH.emitterWorld, SCRATCH.toCenter.copy(launchTangentScratch).negate(), true);
      }

      // Sweep camera smoothly via Bezier arc: 3/4 hero profile -> behind thruster plumes -> cockpit (0,0,0)
      const camBlend = Math.min(1, t / 0.90);
      const camEase = camBlend < 0.5 ? 2 * camBlend * camBlend : 1 - Math.pow(-2 * camBlend + 2, 2) / 2;
      const oneMinus = 1 - camEase;
      SCRATCH.toCenter.set(0, 1.55, 11.4); // mid-arc anchor behind ignited thruster wash
      camera.position
        .copy(SCRATCH.launchStartPos)
        .multiplyScalar(oneMinus * oneMinus)
        .addScaledVector(SCRATCH.toCenter, 2 * oneMinus * camEase);

      SCRATCH.hitPoint.set(0, 0.15, -24);
      SCRATCH.menuLookMat.lookAt(camera.position, SCRATCH.hitPoint, SCRATCH.axisY);
      SCRATCH.menuCamQuat.setFromRotationMatrix(SCRATCH.menuLookMat);
      if (camEase < 0.48) {
        camera.quaternion.slerpQuaternions(SCRATCH.launchStartQuat, SCRATCH.menuCamQuat, camEase / 0.48);
      } else {
        camera.quaternion.slerpQuaternions(SCRATCH.menuCamQuat, SCRATCH.idQuat, (camEase - 0.48) / 0.52);
      }

      // Widen FOV from 50 deg showcase portrait lens -> 65 deg flight lens + accelerated dust stream
      const warpIntensity = Math.sin(Math.pow(t, 0.8) * Math.PI);
      dustWarpOffset += dt * (warpIntensity * 95.0);
      dustMat.uniforms.uWarpDir.value.copy(launchTangentScratch).negate();
      dustMat.uniforms.uWarpOffset.value = dustWarpOffset;
      dustMat.uniforms.uWarpFactor.value = warpIntensity;

      const targetFov = SHOWCASE_FOV + camEase * (FLIGHT_FOV - SHOWCASE_FOV) + warpIntensity * 3.5;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }

      if (t >= 0.62) {
        shipExterior.visible = false;
        if (activeVariant) activeVariant.plumes.visible = false;
        cockpitRig.visible = true;
      }
      if (t >= 0.88) {
        callbacks.onShowHud?.();
      }
      if (STATE.launchProgress >= 1) {
        showcaseKeyLight.visible = false;
        showcaseRimLight.visible = false;
        showcaseFillLight.visible = false;
        shipExterior.visible = false;
        if (activeVariant) activeVariant.plumes.visible = false;
        cockpitRig.visible = true;
        dustMat.uniforms.uWarpFactor.value = 0;
        const tc = TRAIL_COLORS[STATE.thrusterTrail] || TRAIL_COLORS.amber;
        plumeMat.color.setHex(tc.hex);
        STATE.velocity.copy(launchTangentScratch).multiplyScalar(18);
        camera.position.set(0, 0, 0);
        camera.quaternion.identity();
        camera.fov = FLIGHT_FOV;
        camera.updateProjectionMatrix();
        callbacks.onLaunchComplete?.(SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard);
      }
      return;
    }

    // Beat 1 / Beat 2 Drydock Stage Camera
    if (!silhouetteModeActive) setSilhouetteMode(true);
    showcaseKeyLight.visible = true;
    showcaseRimLight.visible = true;
    showcaseFillLight.visible = true;
    dustMat.uniforms.uWarpFactor.value = 0;
    cockpitRig.visible = false;
    shipExterior.visible = true;
    shipExterior.position.y = Math.sin(elapsed * 1.45) * 0.22;
    shipExterior.rotation.y = elapsed * 0.34 + showcaseSpinKick;
    shipExterior.rotation.z = Math.sin(elapsed * 0.9) * 0.038;

    // Volumetric thruster idle flicker + subtle thruster point-light hum
    if (activeVariant) activeVariant.plumes.visible = true;
    const idleFlicker = 0.14 + 0.05 * Math.sin(elapsed * 19.0) + 0.03 * Math.cos(elapsed * 31.0);
    plumeMat.opacity = idleFlicker;
    showcaseThrusterLight.intensity = 3.2 + idleFlicker * 6.0;
    for (let i = 0; i < launchPlumes.length; i++) {
      launchPlumes[i].scale.z = 0.36 + 0.07 * Math.sin(elapsed * 24.0 + i * 1.7);
    }

    // Per-hull camera focal distance + cursor parallax + left-rail right-stage framing
    const isDesktopLayout = window.innerWidth > 860;
    const desiredDist = SHOWCASE_SHIP_DIST[activeHullKey] || 12.6;
    showcaseCamDist += (desiredDist - showcaseCamDist) * Math.min(1, dt * 5.0);
    const f = SCRATCH.toCenter.copy(shipGroup.position);
    const orbitAng = -0.58 + Math.sin(elapsed * 0.22) * 0.10 + pointerX * 0.16;
    SCRATCH.menuCamWorld.set(
      f.x + Math.sin(orbitAng) * showcaseCamDist,
      f.y + 1.55 + Math.sin(elapsed * 0.35) * 0.38 - pointerY * 1.25,
      f.z + Math.cos(orbitAng) * showcaseCamDist
    );

    if (isDesktopLayout) {
      // Shift look target left of showcase ship so hero rig sits centered in open right 68% viewport
      SCRATCH.hitPoint.set(
        f.x - 3.6 + pointerX * 1.4,
        f.y + 0.35 - pointerY * 0.85,
        f.z - 2.4
      );
    } else {
      SCRATCH.hitPoint.set(f.x + pointerX * 1.4, f.y + 0.25 - pointerY * 0.85, f.z - 2.0);
    }

    SCRATCH.menuLookMat.lookAt(SCRATCH.menuCamWorld, SCRATCH.hitPoint, SCRATCH.axisY);
    SCRATCH.menuCamQuat.setFromRotationMatrix(SCRATCH.menuLookMat);
    SCRATCH.invShipMat.copy(shipGroup.matrixWorld).invert();
    SCRATCH.invQuat.copy(shipGroup.quaternion).invert();

    SCRATCH.localShip.copy(SCRATCH.menuCamWorld).applyMatrix4(SCRATCH.invShipMat);
    SCRATCH.rotQuat.copy(SCRATCH.invQuat).multiply(SCRATCH.menuCamQuat);

    // 50 deg portrait lens for Beat 2 showcase (56 deg gentle rack-focus start in Beat 1)
    const targetBeatFov = phase === 'BOOT_BLACKOUT' ? 56 : SHOWCASE_FOV;
    if (Math.abs(camera.fov - targetBeatFov) > 0.05) {
      camera.fov += (targetBeatFov - camera.fov) * Math.min(1, dt * 3.2);
      camera.updateProjectionMatrix();
    }

    if (!camOrbitInitialized) {
      camera.position.copy(SCRATCH.localShip);
      camera.quaternion.copy(SCRATCH.rotQuat);
      camOrbitInitialized = true;
    } else {
      const alpha = 1 - Math.exp(-Math.min(1, dt * 4.5));
      camera.position.lerp(SCRATCH.localShip, alpha);
      camera.quaternion.slerp(SCRATCH.rotQuat, alpha);
    }
  }

  function toggleFloodlights() {
    STATE.floodLightOn = !STATE.floodLightOn;
    floodLight.intensity = STATE.floodLightOn ? 180 : 0;
    asteroidShaderMat.uniforms.uFloodOn.value = STATE.floodLightOn ? 1.0 : 0.0;
    emitStateChange('toast', { message: STATE.floodLightOn ? 'FLOODLIGHTS: ON' : 'FLOODLIGHTS: OFF' });
  }

  function triggerSonarWave(onBlackBoxScanned = null) {
    if (STATE.sonarCooldown > 0) return null;
    STATE.sonarRadius = 0;
    STATE.sonarCooldown = 3.2;
    STATE.scanHighlight = 1.0;
    sonarSphere.position.copy(shipGroup.position);
    sonarSphere.visible = true;
    emitStateChange('toast', { message: `3D SONAR SCAN • ${STATE.scannerRange}M` });
    advanceOnboardingStep(2);
    advanceContract('sonar', 1);

    // Check Derelict Black-Box Signal Flare within 80m
    if (STATE.blackBoxCooldown <= 0) {
      const bPos = blackBoxLocations[STATE.blackBoxIndex % blackBoxLocations.length];
      if (shipGroup.position.distanceTo(bPos) <= 80) {
        const fragIdx = STATE.blackBoxIndex % ORION_LORE_FRAGMENTS.length;
        STATE.credits += 220;
        if (!STATE.loreDiscovered.includes(fragIdx)) STATE.loreDiscovered.push(fragIdx);
        STATE.blackBoxIndex = (STATE.blackBoxIndex + 1) % blackBoxLocations.length;
        STATE.blackBoxCooldown = 18;
        blackBoxBeaconGroup.position.copy(blackBoxLocations[STATE.blackBoxIndex]);
        spawnSparks(bPos, BEACON_SPARK_COLOR, 28);
        persistProfiles();
        emitStateChange('hudUpdate');
        emitStateChange('toast', { message: `BLACK-BOX DECRYPTED (+220 CR): ${ORION_LORE_FRAGMENTS[fragIdx]}` });
        if (onBlackBoxScanned) onBlackBoxScanned();
      }
    }

    asteroidSpatialGrid.queryRadius(shipGroup.position, STATE.scannerRange, sonarQueryBuffer);
    const list = [];
    for (let i = 0; i < sonarQueryBuffer.length; i++) {
      const a = sonarQueryBuffer[i];
      if (a.respawnTimer > 0 || a.ore <= 0) continue;
      const d = shipGroup.position.distanceTo(a.position);
      if (d <= STATE.scannerRange) list.push({ name: MINERAL_TYPES[a.mineralType].name, d });
    }
    list.sort((a, b) => a.d - b.d);
    return list;
  }

  let oreComboTimer = 0;
  let oreComboStep = 0;
  let boostStreakFactor = 0;
  let streakWarpAccum = 0;

  function updateEnvironment(dt, elapsed) {
    skyMat.uniforms.uTime.value = elapsed;
    skyMat.uniforms.uCamPos.value.copy(shipGroup.position);
    skyMesh.position.copy(shipGroup.position);
    blueGiantCoronaMat.uniforms.uTime.value = elapsed;
    blueGiantCorona.lookAt(shipGroup.position);
    cloudMat.uniforms.uTime.value = elapsed;
    godRayMat.uniforms.uTime.value = elapsed;
    dustMat.uniforms.uTime.value = elapsed;
    dustMat.uniforms.uCamPos.value.copy(shipGroup.position);
    streakMat.uniforms.uTime.value = elapsed;
    streakMat.uniforms.uCamPos.value.copy(shipGroup.position);
    if (STATE.shieldFlashTimer > 0) {
      STATE.shieldFlashTimer = Math.max(0, STATE.shieldFlashTimer - dt);
      shieldBubbleMesh.visible = true;
      shieldBubbleMat.uniforms.uTime.value = elapsed;
      shieldBubbleMat.uniforms.uFlash.value = Math.min(1, STATE.shieldFlashTimer / 0.25);
    } else {
      shieldBubbleMesh.visible = false;
      shieldBubbleMat.uniforms.uFlash.value = 0;
    }
    if (forgeCore) {
      forgeCore.rotation.y = elapsed * 0.7;
      forgeCore.rotation.x = elapsed * 0.35;
    }

    // Dynamic Star-Forge plasma conduit arcs
    for (let i = 0; i < forgeEnergyArcs.length; i++) {
      const arc = forgeEnergyArcs[i];
      if (arc.mesh.visible) {
        arc.mat.opacity = 0.52 + 0.42 * Math.sin(elapsed * 4.5 + arc.basePhase);
      }
    }

    // Dynamic Sector Anomaly 1: Magnetar Surge Window (45s cyclic calm/surge)
    const magCycle = computeMagnetarCycleState(elapsed);
    STATE.magnetarCycle = magCycle;
    magnetarGroup.rotation.y = elapsed * (magCycle.phase === 'SURGE' ? 1.85 : 0.72);
    magnetarGroup.rotation.z = elapsed * 0.35;
    if (magRing1Mat && magRing2Mat) {
      magRing1Mat.emissive.setHex(magCycle.phase === 'SURGE' ? 0xff2a54 : 0xfca311);
      magRing1Mat.emissiveIntensity = magCycle.phase === 'SURGE' ? 3.2 : 1.6;
      magRing2Mat.color.setHex(magCycle.phase === 'SURGE' ? 0xff2a54 : 0x00f5d4);
      magRing2Mat.opacity = magCycle.phase === 'SURGE' ? 0.92 : 0.45;
    }

    // Dynamic Sector Anomaly 2: Derelict Black-Box Signal Flare
    if (STATE.blackBoxCooldown > 0) STATE.blackBoxCooldown = Math.max(0, STATE.blackBoxCooldown - dt);
    blackBoxBeaconGroup.visible = STATE.blackBoxCooldown <= 0;
    if (blackBoxBeaconGroup.visible) {
      blackBoxBeaconGroup.rotation.y = elapsed * 1.4;
      blackBoxBeaconGroup.rotation.x = elapsed * 0.8;
      blackBoxMat.opacity = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(elapsed * 6.0));
    }

    // Dynamic Sector Anomaly 3: Rogue Cryo-Comet Transit across Region 1/2
    const cometState = computeCometTransitState(elapsed);
    cryoCometGroup.visible = cometState.active;
    if (cometState.active) {
      cometCurve.getPoint(cometState.progress, SCRATCH.cometPos);
      cometCurve.getTangent(cometState.progress, SCRATCH.tangVec);
      cryoCometGroup.position.copy(SCRATCH.cometPos);
      SCRATCH.menuLookMat.lookAt(SCRATCH.zeroVec, SCRATCH.tangVec, SCRATCH.axisY);
      cryoCometGroup.quaternion.setFromRotationMatrix(SCRATCH.menuLookMat);
      if (sessionMode.isFlightActive() && cometState.shedding) {
        cometShedTimer -= dt;
        if (cometShedTimer <= 0) {
          cometShedTimer = 1.65;
          spawnSparks(SCRATCH.cometPos, COMET_SPARK_COLOR, 10);
          spawnOreChunk(SCRATCH.cometPos, Math.random() < 0.65 ? 1 : 0);
        }
      }
    }

    if (arcFlashTimer > 0) {
      arcFlashTimer = Math.max(0, arcFlashTimer - dt);
      arcMat.opacity = arcFlashTimer / 0.35;
    } else {
      arcMat.opacity = 0;
    }
    if (sessionMode.isFlightActive()) {
      cockpitRig.visible = true;
      shipExterior.visible = false;
      cockpitRig.position.x += (-STATE.angVel.y * 0.22 - cockpitRig.position.x) * Math.min(1, dt * 8);
      cockpitRig.position.y += (STATE.angVel.x * 0.22 - cockpitRig.position.y) * Math.min(1, dt * 8);
      STATE.currentRegion = detectSectorRegion(shipGroup.position);
      const kelpFog = STATE.currentRegion === 'KELP_NEBULA'
        ? Math.max(0.0036, 0.0076 - (STATE.upgrades.sonar - 1) * 0.0009)
        : CONFIG.world.fogDensity;
      scene.fog.density += (kelpFog - scene.fog.density) * Math.min(1, dt * 2.2);
      asteroidShaderMat.uniforms.uFogDensity.value = scene.fog.density;
      currentEmergencyPulse += (0 - currentEmergencyPulse) * Math.min(1, dt * 5.0);
      cloudMat.uniforms.uEmergencyPulse.value = currentEmergencyPulse;
      dustMat.uniforms.uEmergencyPulse.value = currentEmergencyPulse;
      emergencyLight.intensity = currentEmergencyPulse * 260;
    }

    // Screen-space chromatic / vignette distortion pulse
    const motionScale = STATE.reducedMotion ? 0.0 : 1.0;
    screenPulsePass.uniforms.uTime.value = elapsed;
    screenPulsePass.uniforms.uImpactFlash.value = STATE.damageFlash * motionScale;
    screenPulsePass.uniforms.uThermalPulse.value = (STATE.heat > 85 ? Math.min(1, (STATE.heat - 85) / 15) : 0) * motionScale;
    screenPulsePass.uniforms.uMagnetarPulse.value = STATE.magnetarShearRatio * motionScale;
    screenPulsePass.uniforms.uChromatic.value = Math.min(1, (STATE.damageFlash * 0.8 + STATE.magnetarShearRatio * 0.45) * motionScale);

    silhouetteSetpieceGroup.position.y = 16.2 + Math.sin(elapsed * 0.75) * 0.55;
    silhouetteSetpieceGroup.rotation.z = Math.sin(elapsed * 0.45) * 0.08;
    silhouetteSetpieceGroup.rotation.y = Math.cos(elapsed * 0.32) * 0.12;

    asteroidShaderMat.uniforms.uTime.value = elapsed;
    asteroidShaderMat.uniforms.uShipPos.value.copy(shipGroup.position);
    SCRATCH.fwd.set(0, 0, -1).applyQuaternion(shipGroup.quaternion);
    asteroidShaderMat.uniforms.uShipDir.value.copy(SCRATCH.fwd);

    // Frustum culling + distance-based LOD matrix updates for instanced asteroids
    camera.updateMatrixWorld();
    SCRATCH.projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    SCRATCH.frustum.setFromProjectionMatrix(SCRATCH.projScreenMat);
    const lodDistSq = 280 * 280;

    for (let v = 0; v < VARIANTS; v++) {
      const mesh = asteroidMeshes[v];
      const attr = mesh.geometry.attributes.aMineralData;
      let dirtyAttr = false;
      let dirtyMat = false;
      for (let i = 0; i < PER_VARIANT; i++) {
        const a = asteroids[v * PER_VARIANT + i];
        if (a.respawnTimer > 0) {
          a.respawnTimer -= dt;
          if (a.respawnTimer <= 0) {
            a.ore = a.maxOre;
            attr.array[i * 4 + 2] = 1.0;
            dirtyAttr = true;
            dirtyMat = true;
            SCRATCH.scaleVec.setScalar(a.scale);
            SCRATCH.mat4.compose(a.position, a.quaternion, SCRATCH.scaleVec);
            mesh.setMatrixAt(i, SCRATCH.mat4);
          }
          continue;
        }
        if (a.hitFlash > 0) {
          a.hitFlash = Math.max(0, a.hitFlash - dt * 3.5);
          attr.array[i * 4 + 3] = a.hitFlash;
          dirtyAttr = true;
        }
        const distSq = a.position.distanceToSquared(shipGroup.position);
        if (distSq > lodDistSq) continue;
        SCRATCH.cullSphere.set(a.position, a.radius * 1.15);
        if (!SCRATCH.frustum.intersectsSphere(SCRATCH.cullSphere)) continue;

        SCRATCH.rotQuat.setFromAxisAngle(a.rotAxis, a.rotSpeed * dt);
        a.quaternion.premultiply(SCRATCH.rotQuat).normalize();
        SCRATCH.scaleVec.setScalar(a.scale);
        SCRATCH.mat4.compose(a.position, a.quaternion, SCRATCH.scaleVec);
        mesh.setMatrixAt(i, SCRATCH.mat4);
        dirtyMat = true;
      }
      if (dirtyMat) mesh.instanceMatrix.needsUpdate = true;
      if (dirtyAttr) attr.needsUpdate = true;
    }
  }

  function updateCombatAndHarvest(dt, { isBoosting, wantsMining, onOreCollected }) {
    SCRATCH.rayOrigin.copy(shipGroup.position);
    SCRATCH.rayDir.copy(SCRATCH.fwd);
    const cls = SHIP_CLASSES[STATE.shipClass] || SHIP_CLASSES.vanguard;
    const maxBeamRange = 65 + 10 * STATE.upgrades.laser + 55;
    let bestDist = 260;
    let bestAst = null;

    // Spatial hash query along mining ray midpoint instead of scanning all 420 asteroids
    SCRATCH.hitPoint.copy(SCRATCH.rayOrigin).addScaledVector(SCRATCH.rayDir, maxBeamRange * 0.55);
    asteroidSpatialGrid.queryRadius(SCRATCH.hitPoint, maxBeamRange * 0.72 + 28, rayQueryBuffer);
    for (let i = 0; i < rayQueryBuffer.length; i++) {
      const a = rayQueryBuffer[i];
      if (a.respawnTimer > 0) continue;
      SCRATCH.toCenter.subVectors(a.position, SCRATCH.rayOrigin);
      const proj = SCRATCH.toCenter.dot(SCRATCH.rayDir);
      if (proj < 0 || proj > bestDist) continue;
      const perpSq = SCRATCH.toCenter.lengthSq() - proj * proj;
      if (perpSq <= a.radius * a.radius) {
        const t = proj - Math.sqrt(Math.max(0, a.radius * a.radius - perpSq));
        if (t > 0 && t < bestDist) {
          bestDist = t;
          bestAst = a;
        }
      }
    }

    let extracting = false;
    if (wantsMining && !STATE.thermalLockout) {
      STATE.energy = Math.max(0, STATE.energy - 13 * dt);
      const len = (bestAst && bestDist <= maxBeamRange) ? bestDist : maxBeamRange;
      SCRATCH.hitPoint.copy(SCRATCH.rayOrigin).addScaledVector(SCRATCH.rayDir, len);
      for (const [beam, ox] of [[beamLeft, -0.56], [beamRight, 0.56]]) {
        SCRATCH.emitterWorld.set(ox, -0.34, -0.82).applyQuaternion(shipGroup.quaternion).add(shipGroup.position);
        beam.position.copy(SCRATCH.emitterWorld);
        beam.lookAt(SCRATCH.hitPoint);
        beam.scale.set(1, 1, SCRATCH.emitterWorld.distanceTo(SCRATCH.hitPoint));
        beam.visible = true;
      }
      if (bestAst && bestDist <= maxBeamRange && bestAst.ore > 0) {
        const aetherBonus = (bestAst.mineralType === 2 && STATE.currentRegion === 'MAGNETAR_TRENCH')
          ? (STATE.magnetarCycle?.aetherYieldMult ?? 1.0)
          : 1.0;
        const yieldRate = computeMiningYieldPerSec(20, cls.laserMult, STATE.upgrades.laser, bestDist) * aetherBonus;
        if (yieldRate > 0) {
          extracting = true;
          STATE.shake = Math.max(STATE.shake, 0.055);
          const mined = Math.min(bestAst.ore, yieldRate * dt);
          bestAst.ore -= mined;
          bestAst.chunkAccum += mined;
          bestAst.hitFlash = 1.0;
          const mCol = MINERAL_TYPES[bestAst.mineralType].color;
          if (Math.random() < 0.78) spawnSparks(SCRATCH.hitPoint, mCol, 2);
          const attr = asteroidMeshes[bestAst.variant].geometry.attributes.aMineralData;
          attr.array[bestAst.instanceId * 4 + 2] = Math.max(0, bestAst.ore / bestAst.maxOre);
          attr.array[bestAst.instanceId * 4 + 3] = 1.0;
          attr.needsUpdate = true;
          if (bestAst.ore <= 0) {
            spawnSparks(bestAst.position, mCol, 24);
            bestAst.respawnTimer = 45;
            SCRATCH.scaleVec.setScalar(0.001);
            SCRATCH.mat4.compose(bestAst.position, bestAst.quaternion, SCRATCH.scaleVec);
            asteroidMeshes[bestAst.variant].setMatrixAt(bestAst.instanceId, SCRATCH.mat4);
            asteroidMeshes[bestAst.variant].instanceMatrix.needsUpdate = true;
          }
          while (bestAst.chunkAccum >= 6.5) {
            bestAst.chunkAccum -= 6.5;
            spawnOreChunk(SCRATCH.hitPoint, bestAst.mineralType);
          }
        }
      }
    } else {
      beamLeft.visible = false;
      beamRight.visible = false;
    }

    // Sparks update
    let sparksDirty = false;
    for (let i = 0; i < SPARK_POOL; i++) {
      if (sparkLife[i] > 0) {
        sparkLife[i] -= dt;
        sparkPos[i * 3 + 0] += sparkVel[i * 3 + 0] * dt;
        sparkPos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt;
        sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;
        if (sparkLife[i] <= 0) sparkPos[i * 3 + 1] = -99999;
        sparksDirty = true;
      }
    }
    if (sparksDirty) sparkGeo.attributes.position.needsUpdate = true;

    // Curved Tractor-Beam Loot Magnetism (45m base) + pitch-escalating combo timer
    if (oreComboTimer > 0) {
      oreComboTimer -= dt;
      if (oreComboTimer <= 0) oreComboStep = 0;
    }
    const magnetRange = 45 + (STATE.scannerLevel - 1) * 10;
    const holdFull = getCargoTotal() >= STATE.cargoCapacity;
    let oreDirty = false;
    let lineVerts = 0;
    SCRATCH.tractorOrigin.set(0, -0.42, -0.75).applyQuaternion(shipGroup.quaternion).add(shipGroup.position);
    for (let i = 0; i < ORE_POOL; i++) {
      const o = orePool[i];
      if (!o.active) continue;
      o.life -= dt;
      o.rot += dt * 3.2;
      SCRATCH.toCenter.subVectors(shipGroup.position, o.pos);
      const dist = SCRATCH.toCenter.length();
      if ((o.type === 3 || !holdFull) && dist < magnetRange) {
        SCRATCH.toCenter.divideScalar(Math.max(dist, 0.01));
        o.vel.addScaledVector(SCRATCH.toCenter, 44 * dt * 2.4);
        // Curved tangential magnetic trajectory
        if (dist > 6.0) {
          SCRATCH.tangVec.crossVectors(SCRATCH.toCenter, SCRATCH.up);
          if (SCRATCH.tangVec.lengthSq() > 0.0001) {
            SCRATCH.tangVec.normalize();
            const swirlFactor = Math.min(1, (dist - 6.0) / magnetRange);
            o.vel.addScaledVector(SCRATCH.tangVec, 22 * swirlFactor * dt);
          }
        }
        tractorLinePos[lineVerts * 3 + 0] = SCRATCH.tractorOrigin.x;
        tractorLinePos[lineVerts * 3 + 1] = SCRATCH.tractorOrigin.y;
        tractorLinePos[lineVerts * 3 + 2] = SCRATCH.tractorOrigin.z;
        tractorLinePos[(lineVerts + 1) * 3 + 0] = o.pos.x;
        tractorLinePos[(lineVerts + 1) * 3 + 1] = o.pos.y;
        tractorLinePos[(lineVerts + 1) * 3 + 2] = o.pos.z;
        lineVerts += 2;
      }
      o.vel.multiplyScalar(Math.exp(-1.1 * dt));
      o.pos.addScaledVector(o.vel, dt);
      if ((o.type === 3 || !holdFull) && dist < 4.4) {
        o.active = false;
        if (o.type === 3) {
          STATE.ancientShards = (STATE.ancientShards || 0) + 1;
          if (onOreCollected) onOreCollected(2, oreComboStep);
          emitStateChange('toast', { message: `SALVAGED ANCIENT CORE SHARD (${CONFIG.world.ancientShardValue} CR @ STATION)` });
        } else {
          STATE.cargo[o.type]++;
          STATE.currentMass = (SHIP_CLASSES[STATE.shipClass]?.hullMass || 10) + getCargoTotal() * 0.25;
          if (onOreCollected) onOreCollected(o.type, oreComboStep);
          if (o.type === 0 && !STATE.tourCompleted && STATE.tourStep === 3) {
            STATE.tourTitanium = (STATE.tourTitanium || 0) + 1;
          }
          if (STATE.cargo[0] >= 15 || STATE.tourTitanium >= 15) {
            advanceOnboardingStep(3);
          }
          advanceContract('mine', 1, o.type);
        }
        oreComboStep = Math.min(8, oreComboStep + 1);
        oreComboTimer = 2.0;
        emitStateChange('hudUpdate');
        persistProfiles();
        SCRATCH.dummy.position.set(0, -99999, 0);
        SCRATCH.dummy.scale.setScalar(0.001);
        SCRATCH.dummy.updateMatrix();
        oreInstanced.setMatrixAt(i, SCRATCH.dummy.matrix);
      } else if (o.life <= 0) {
        o.active = false;
        SCRATCH.dummy.position.set(0, -99999, 0);
        SCRATCH.dummy.scale.setScalar(0.001);
        SCRATCH.dummy.updateMatrix();
        oreInstanced.setMatrixAt(i, SCRATCH.dummy.matrix);
      } else {
        SCRATCH.dummy.position.copy(o.pos);
        SCRATCH.dummy.rotation.set(o.rot, o.rot * 0.7, 0);
        SCRATCH.dummy.scale.setScalar(1);
        SCRATCH.dummy.updateMatrix();
        oreInstanced.setMatrixAt(i, SCRATCH.dummy.matrix);
      }
      oreDirty = true;
    }
    if (oreDirty) oreInstanced.instanceMatrix.needsUpdate = true;
    tractorLineGeo.setDrawRange(0, lineVerts);
    tractorLineGeo.attributes.position.needsUpdate = true;

    // Velocity-linked GPU star-streak stretch lines during Shift boost
    const targetStreak = isBoosting ? 1.0 : 0.0;
    boostStreakFactor += (targetStreak - boostStreakFactor) * Math.min(1, dt * 7.5);
    streakMat.uniforms.uBoostIntensity.value = boostStreakFactor;
    if (boostStreakFactor > 0.01) {
      streakMat.uniforms.uBoostDir.value.copy(SCRATCH.fwd);
      streakWarpAccum += dt * (45 + boostStreakFactor * 85);
      streakMat.uniforms.uWarpOffset.value = streakWarpAccum;
    }

    // Thruster exhaust trails
    if (sessionMode.isFlightActive() && SCRATCH.thrust.lengthSq() > 0.001) {
      SCRATCH.emitterWorld.copy(shipGroup.position).addScaledVector(SCRATCH.fwd, -2.0).addScaledVector(SCRATCH.up, -0.5);
      spawnThrusterTrail(SCRATCH.emitterWorld, SCRATCH.toCenter.copy(SCRATCH.fwd).negate(), isBoosting);
    }
    let trailDirty = false;
    for (let i = 0; i < THRUSTER_POOL; i++) {
      if (trailLife[i] > 0) {
        trailLife[i] -= dt;
        trailPos[i * 3 + 0] += trailVel[i * 3 + 0] * dt;
        trailPos[i * 3 + 1] += trailVel[i * 3 + 1] * dt;
        trailPos[i * 3 + 2] += trailVel[i * 3 + 2] * dt;
        if (trailLife[i] <= 0) trailPos[i * 3 + 1] = -99999;
        trailDirty = true;
      }
    }
    if (trailDirty) trailGeo.attributes.position.needsUpdate = true;

    // Sonar pulse visual expansion
    if (STATE.sonarCooldown > 0) STATE.sonarCooldown = Math.max(0, STATE.sonarCooldown - dt);
    if (STATE.scanHighlight > 0) {
      STATE.scanHighlight = Math.max(0, STATE.scanHighlight - dt * 0.22);
    }
    if (STATE.sonarRadius >= 0) {
      STATE.sonarRadius += 210 * dt;
      sonarSphere.material.uniforms.uOpacity.value = Math.max(0, 0.75 * (1 - STATE.sonarRadius / STATE.scannerRange));
      sonarSphere.scale.setScalar(Math.max(1, STATE.sonarRadius));
      if (STATE.sonarRadius > STATE.scannerRange) {
        STATE.sonarRadius = -9999;
        sonarSphere.visible = false;
      }
    }
    asteroidShaderMat.uniforms.uScannerPulse.value = STATE.sonarRadius;
    asteroidShaderMat.uniforms.uScanHighlight.value = STATE.scanHighlight;

    const dForge = shipGroup.position.distanceTo(CONFIG.world.starForgePos);
    SCRATCH.localShip.copy(shipGroup.position).applyMatrix4(megashipInvMatrix);
    const inShip = Math.abs(SCRATCH.localShip.z) < 220 && Math.hypot(SCRATCH.localShip.x, SCRATCH.localShip.y) < 35;

    let bestAstSummary = null;
    if (bestAst) {
      bestTargetSummary.mineralType = bestAst.mineralType;
      bestTargetSummary.ore = bestAst.ore;
      bestTargetSummary.maxOre = bestAst.maxOre;
      bestAstSummary = bestTargetSummary;
    }

    return { bestAst: bestAstSummary, bestDist, extracting, dForge, inShip };
  }

  // Deep WorldStage seam operations & reusable zero-GC buffers
  const stageCollisionBuf = [];
  const stageRayBuf = [];
  const stageRadarBuf = [];
  const localBoxPtScratch = new THREE.Vector3();
  const localClosestScratch = new THREE.Vector3();
  const bestTargetSummary = { mineralType: 0, ore: 0, maxOre: 1 };

  function resolveHullContacts({ shipRadius, restitution, velocity, onImpact }) {
    const bounceFactor = 1 + restitution;
    const nearbyAsts = asteroidSpatialGrid.query3x3x3(shipGroup.position, stageCollisionBuf);
    resolveSphereContacts({
      position: shipGroup.position,
      velocity,
      shipRadius,
      bounceFactor,
      candidates: nearbyAsts,
      toCenterScratch: SCRATCH.toCenter,
      onImpact
    });

    resolveRingBreachContacts({
      position: shipGroup.position,
      velocity,
      shipRadius,
      bounceFactor,
      ringColliders: shipRingColliders,
      invMatrix: megashipInvMatrix,
      worldMatrix: megashipGroup.matrixWorld,
      localShipScratch: SCRATCH.localShip,
      localNormalScratch: SCRATCH.localNormal,
      worldNormalScratch: SCRATCH.worldNormal,
      onImpact
    });

    if (shipGroup.position.distanceTo(CONFIG.world.starForgePos) < 58) {
      resolveObbStrutContacts({
        position: shipGroup.position,
        velocity,
        shipRadius,
        bounceFactor,
        strutColliders: forgeStrutColliders,
        invMatrix: starForgeInvMatrix,
        worldMatrix: starForgeGroup.matrixWorld,
        localShipScratch: SCRATCH.localShip,
        localBoxPtScratch,
        localClosestScratch,
        localNormalScratch: SCRATCH.localNormal,
        worldNormalScratch: SCRATCH.worldNormal,
        onImpact
      });
    }
  }

  function resetShipToDockBay() {
    shipGroup.position.copy(CONFIG.world.dockingBayPos);
    shipGroup.quaternion.identity();
  }

  function getShipDistanceToForge() {
    return shipGroup.position.distanceTo(CONFIG.world.starForgePos);
  }

  function hitAsteroidAt(pos, padding = 0.5, sparkColor = null, sparkCount = 5) {
    asteroidSpatialGrid.queryRadius(pos, 18, stageRayBuf);
    const hitAst = checkSphereListHit(pos, stageRayBuf, padding);
    if (hitAst && sparkColor) {
      spawnSparks(pos, sparkColor, sparkCount);
    }
    return Boolean(hitAst);
  }

  function sampleTrenchAnchors(center, radius, limit = 16) {
    const out = [];
    const maxDist = radius * 0.82;
    for (let i = 0; i < asteroids.length && out.length < limit; i++) {
      const a = asteroids[i];
      if (a.mineralType === 2 && a.position.distanceTo(center) <= maxDist) {
        out.push(a.position.clone());
      }
    }
    return out;
  }

  function sampleRadarContacts(origin, range, outBatch) {
    const list = asteroidSpatialGrid.queryRadius(origin, range, stageRadarBuf);
    const rangeSq = range * range;
    let count = 0;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.respawnTimer > 0) continue;
      SCRATCH.radarLocal.subVectors(a.position, origin);
      if (SCRATCH.radarLocal.lengthSq() > rangeSq) continue;
      let slot = outBatch.slots[count];
      if (!slot) {
        slot = { position: new THREE.Vector3(), mineralType: 0 };
        outBatch.slots.push(slot);
      }
      slot.position.copy(a.position);
      slot.mineralType = a.mineralType;
      count++;
    }
    outBatch.count = count;
    return outBatch;
  }

  function sampleSonarTargets(origin, maxRange, outBatch) {
    const list = asteroidSpatialGrid.queryRadius(origin, maxRange, stageRayBuf);
    let count = 0;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.respawnTimer > 0 || a.ore <= 0) continue;
      const d = origin.distanceTo(a.position);
      if (d > maxRange) continue;
      let slot = outBatch.slots[count];
      if (!slot) {
        slot = { astId: 0, position: new THREE.Vector3(), mineralType: 0, dist: 0 };
        outBatch.slots.push(slot);
      }
      slot.astId = a.astId;
      slot.position.copy(a.position);
      slot.mineralType = a.mineralType;
      slot.dist = d;
      count++;
    }
    outBatch.count = count;
    return outBatch;
  }

  function isAsteroidActive(astId) {
    const a = asteroids[astId];
    return Boolean(a && a.respawnTimer <= 0 && a.ore > 0);
  }

  function getShowcaseOrePosition(outPos) {
    const heroAst = heroAsteroids[0];
    if (!heroAst || heroAst.ore <= 0) return false;
    outPos.copy(heroAst.position);
    return true;
  }

  function captureLaunchCameraPose() {
    SCRATCH.launchStartPos.copy(camera.position);
    SCRATCH.launchStartQuat.copy(camera.quaternion);
  }

  function getRenderStats() {
    return {
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles
    };
  }

  function getFogDensity() {
    return scene.fog ? scene.fog.density : CONFIG.world.fogDensity;
  }

  function render() {
    const pulseActive = !STATE.reducedMotion && (STATE.damageFlash > 0.01 || STATE.heat > 85 || STATE.magnetarShearRatio > 0.01);
    if (bloomPass.enabled || pulseActive) composer.render();
    else renderer.render(scene, camera);
  }

  function dispose() {
    window.removeEventListener('resize', handleViewportResize);
    window.removeEventListener('orientationchange', onOrientation);
    window.removeEventListener('pointermove', onPointerMoveParallax);
    clearTimeout(orientTimer);
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    for (let i = 0; i < megashipLitSwaps.length; i++) {
      megashipLitSwaps[i].litMat.dispose();
    }
    silhouetteBlackMat.dispose();
    composer.dispose();
    renderer.dispose();
  }

  return {
    scene,
    camera,
    shipGroup,
    resolveHullContacts,
    resetShipToDockBay,
    getShipDistanceToForge,
    hitAsteroidAt,
    sampleTrenchAnchors,
    sampleRadarContacts,
    sampleSonarTargets,
    isAsteroidActive,
    getShowcaseOrePosition,
    captureLaunchCameraPose,
    getRenderStats,
    getFogDensity,
    triggerArcDischargeVisual,
    applyQualityPreset,
    evaluateAutoAdaptiveScaler,
    handleViewportResize,
    syncProgressionVisuals,
    triggerHullMaterialize,
    resetToDrydock,
    restoreCockpitCamera,
    updateCinematicCamera,
    toggleFloodlights,
    triggerSonarWave,
    spawnSparks,
    spawnOreChunk,
    spawnForgeSparks: (mineralType, count = 18) => spawnSparks(CONFIG.world.starForgePos, MINERAL_TYPES[mineralType].color, count),
    updateEnvironment,
    updateCombatAndHarvest,
    render,
    dispose
  };
}
