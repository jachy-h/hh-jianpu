import * as THREE from 'three';
import { BeatEngine } from './beatEngine';
import { InstancedDecor } from './decor';
import { ImpactParticles } from './particles';
import { PlatformPool } from './platform';
import { PALETTE } from './palette';
import {
  BALL_RADIUS,
  clamp,
  damp,
  jumpVelocity,
  lerp,
  PLATFORM_SPACING,
  platformSpacingForBpm,
  smoothstep,
} from './math';
import {
  createBallPose,
  createPathSample,
  sampleBallPoseInto,
  samplePathInto,
} from './path';
import type { NoisePreset, PathStyle } from './types';

interface FloatingIsland {
  readonly group: THREE.Group;
  readonly baseY: number;
  readonly phase: number;
  screenX: number;
  readonly speed: number;
}

interface CloudCluster {
  screenX: number;
  readonly screenY: number;
  readonly z: number;
  readonly scale: number;
  readonly speed: number;
  readonly phase: number;
}

const CLOUD_BLOBS: readonly [number, number, number, number][] = [
  [-1.0, 0, 0, 0.78],
  [0, 0.3, 0, 1.05],
  [1.0, 0, 0, 0.78],
  [0.45, 0.55, 0.1, 0.6],
];

/** 装饰物统一从右向左飞过；离开左侧画面后从右侧循环进入。 */
const DECOR_DRIFT_SIGN = -1;

interface MistLayer {
  readonly sprite: THREE.Sprite;
  readonly z: number;
  readonly baseY: number;
}

const DEFAULT_CAMERA_OFFSET = new THREE.Vector3(12, 12, 12);
const WIDE_CAMERA_OFFSET = new THREE.Vector3(15, 10.5, 10.5);

/**
 * 三维微缩世界。球固定在局部空间，平台沿 -Z 循环滚动；
 * 每拍球落到正好抵达原点的平台上。
 */
export class MetronomeScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly pool: PlatformPool;
  private readonly decor: InstancedDecor;
  private readonly particles: ImpactParticles;
  private readonly ball: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshLambertMaterial>;
  private readonly ballShadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly sun: THREE.DirectionalLight;
  private readonly islands: FloatingIsland[] = [];
  private readonly clouds: CloudCluster[] = [];
  private readonly cloudMesh: THREE.InstancedMesh;
  private readonly cloudDummy = new THREE.Object3D();
  private readonly cameraRight = new THREE.Vector3();
  private readonly cameraUp = new THREE.Vector3();
  private readonly mistLayers: MistLayer[] = [];
  private readonly mistMaterials: THREE.SpriteMaterial[] = [];
  private readonly mistTexture: THREE.CanvasTexture | null;

  private readonly ballPose = createBallPose();
  private readonly fromSample = createPathSample();
  private readonly toSample = createPathSample();
  private readonly landingSample = createPathSample();
  private readonly cameraTarget = new THREE.Vector3();
  private readonly fadeVector = new THREE.Vector3();
  private readonly resizeObserver: ResizeObserver;

  private readonly reducedMotion: boolean;
  private readonly isMobile: boolean;
  private readonly density: number;
  private readonly cameraOffset: THREE.Vector3;
  private style: PathStyle = 'curve';
  private noisePreset: NoisePreset = 'wave';
  private running = true;
  private disposed = false;
  private frameId = 0;
  private lastTime = 0;
  private clockTime = 0;
  private lastBeat = 0;
  private landingImpact = 0;
  private shake = 0;
  private spacing = PLATFORM_SPACING;
  private readonly skyGeometries: THREE.BufferGeometry[] = [];
  private readonly skyMaterials: THREE.Material[] = [];
  private readonly skyTexture: THREE.CanvasTexture | null;

  constructor(
    private readonly container: HTMLElement,
    private readonly engine: BeatEngine,
    reducedMotion: boolean,
  ) {
    this.reducedMotion = reducedMotion;
    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);
    this.isMobile = width < 720;
    this.density = this.isMobile ? 0.65 : 1;
    this.cameraOffset = this.isMobile ? DEFAULT_CAMERA_OFFSET : WIDE_CAMERA_OFFSET;
    // 额外保留屏幕外的缓冲槽位，保证近端平台完全离开画面后才回收，同时远端仍有足够平台。
    const platformCount = 16;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isMobile;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.position = 'absolute';
    this.renderer.domElement.style.inset = '0';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(PALETTE.sky);
    this.scene.fog = new THREE.Fog(PALETTE.fog, 28, 72);
    this.skyTexture = this.createSkyTexture();
    if (this.skyTexture) this.scene.background = this.skyTexture;

    const aspect = width / height;
    const viewHeight = this.isMobile ? 20 : 22;
    this.spacing = platformSpacingForBpm(this.engine.bpm);
    this.camera = new THREE.OrthographicCamera(
      (-viewHeight * aspect) / 2,
      (viewHeight * aspect) / 2,
      viewHeight / 2,
      -viewHeight / 2,
      0.1,
      140,
    );

    const hemisphere = new THREE.HemisphereLight(0xfff3dd, 0x7d8f70, 1.5);
    this.scene.add(hemisphere);

    this.sun = new THREE.DirectionalLight(0xfff0d0, 2.35);
    this.sun.position.set(9, 15, 8);
    this.sun.castShadow = !this.isMobile;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -14;
    this.sun.shadow.camera.right = 14;
    this.sun.shadow.camera.top = 14;
    this.sun.shadow.camera.bottom = -14;
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = 48;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.055;
    this.scene.add(this.sun, this.sun.target);

    const fill = new THREE.DirectionalLight(0xcfe2ff, 0.45);
    fill.position.set(-8, 6, -6);
    this.scene.add(fill);

    this.pool = new PlatformPool(this.scene, platformCount, this.density);
    this.decor = new InstancedDecor(this.scene, platformCount);
    this.particles = new ImpactParticles(this.scene);

    const ballGeometry = new THREE.IcosahedronGeometry(BALL_RADIUS, 1);
    const ballMaterial = new THREE.MeshLambertMaterial({ color: PALETTE.ball, flatShading: true });
    this.ball = new THREE.Mesh(ballGeometry, ballMaterial);
    this.ball.castShadow = !this.isMobile;
    this.ball.receiveShadow = true;
    this.scene.add(this.ball);

    const glintGeometry = new THREE.IcosahedronGeometry(0.11, 0);
    const glintMaterial = new THREE.MeshBasicMaterial({ color: 0xfff1dc, toneMapped: false });
    const glint = new THREE.Mesh(glintGeometry, glintMaterial);
    glint.position.set(0.2, 0.2, 0.38);
    this.ball.add(glint);

    this.ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.46, 20),
      new THREE.MeshBasicMaterial({
        color: PALETTE.ballShadow,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.renderOrder = 1;
    this.scene.add(this.ballShadow);

    this.createFloatingIslands();
    this.cloudMesh = this.createCloudField();
    this.mistTexture = this.createMistTexture();
    this.createMistBank();

    const initial = sampleBallPoseInto(
      this.style,
      0,
      this.engine.bpm,
      this.ballPose,
      this.fromSample,
      this.toSample,
      this.noisePreset,
    );
    this.cameraTarget.set(initial.x, initial.y + 2.6, 0);
    this.camera.position.set(
      this.cameraTarget.x + this.cameraOffset.x,
      this.cameraTarget.y + this.cameraOffset.y,
      this.cameraOffset.z,
    );
    this.camera.lookAt(this.cameraTarget.x, this.cameraTarget.y + 0.6, -1.6);
    this.lastBeat = Math.floor(this.engine.positionBeats);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();

    this.lastTime = performance.now();
    this.frameId = requestAnimationFrame(this.tick);
  }

  setPathStyle(style: PathStyle): void {
    if (this.style === style) return;
    this.style = style;
    this.pool.resetFeedback();
    this.landingImpact = 0;
  }

  setNoisePreset(preset: NoisePreset): void {
    this.noisePreset = preset;
  }

  setRunning(running: boolean): void {
    if (this.running === running || this.disposed) return;
    this.running = running;
    if (running) {
      this.lastTime = performance.now();
      this.frameId = requestAnimationFrame(this.tick);
    } else {
      cancelAnimationFrame(this.frameId);
    }
  }

  resize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    const viewHeight = width < 720 ? 20 : 22;
    this.camera.left = (-viewHeight * aspect) / 2;
    this.camera.right = (viewHeight * aspect) / 2;
    this.camera.top = viewHeight / 2;
    this.camera.bottom = -viewHeight / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 720 ? 1.5 : 2));
    this.renderer.setSize(width, height, false);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect();
    this.pool.dispose();
    this.decor.dispose();
    this.particles.dispose();
    this.skyGeometries.forEach((geometry) => geometry.dispose());
    this.skyMaterials.forEach((material) => material.dispose());
    this.mistMaterials.forEach((material) => material.dispose());
    this.skyTexture?.dispose();
    this.mistTexture?.dispose();

    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((material) => materials.add(material));
      } else {
        materials.add(mesh.material);
      }
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());

    this.renderer.forceContextLoss();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private readonly tick = (now: number): void => {
    if (!this.running || this.disposed) return;
    this.frameId = requestAnimationFrame(this.tick);
    const dt = clamp((now - this.lastTime) / 1000, 0.001, 0.05);
    this.lastTime = now;
    this.clockTime += dt;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private update(dt: number): void {
    const positionBeats = this.engine.positionBeats;
    const playing = this.engine.status === 'playing';
    const bpm = this.engine.bpm;
    const beat = Math.floor(positionBeats);

    if (beat < this.lastBeat) this.lastBeat = beat;
    this.spacing = damp(this.spacing, platformSpacingForBpm(bpm), 3, dt);
    this.camera.updateMatrixWorld();
    const platforms = this.pool.update(
      positionBeats,
      this.style,
      this.noisePreset,
      dt,
      this.spacing,
      this.edgeFadeAt,
      this.isOffscreenAt,
    );

    if (playing && beat > this.lastBeat) {
      const slot = this.pool.land(beat);
      samplePathInto(this.style, beat, this.landingSample, this.noisePreset);
      const meter = this.engine.meterDefinition;
      const accent = meter.accentBeats.includes(beat % meter.beatsPerBar);
      if (!this.reducedMotion) {
        this.particles.burst(
          this.landingSample.x,
          this.landingSample.y - (slot?.sink ?? 0) + 0.03,
          0,
          accent,
        );
      }
      this.landingImpact = 1;
      this.shake = accent ? 0.075 : 0.04;
      this.lastBeat = beat;
    }

    const pose = sampleBallPoseInto(
      this.style,
      positionBeats,
      bpm,
      this.ballPose,
      this.fromSample,
      this.toSample,
      this.noisePreset,
    );
    const eased = smoothstep(pose.phase);
    const ground = lerp(this.fromSample.y, this.toSample.y, eased);
    const arc = pose.y - ground;
    const idle = playing ? 0 : Math.sin(this.clockTime * 1.7) * 0.014;
    const fromSlot = this.pool.get(pose.fromIndex);
    const toSlot = this.pool.get(pose.toIndex);
    const sink = lerp(fromSlot?.sink ?? 0, toSlot?.sink ?? 0, eased);

    this.ball.position.set(pose.x, ground + BALL_RADIUS + arc - sink + idle, 0);
    const lean = clamp((this.toSample.x - this.fromSample.x) * 0.12, -0.22, 0.22);
    this.ball.rotation.z = -Math.sin(pose.phase * Math.PI * 2) * 0.07 - lean * Math.sin(pose.phase * Math.PI);
    this.ball.rotation.y = Math.sin(this.clockTime * 0.35) * 0.12;

    this.landingImpact = Math.max(0, this.landingImpact - dt * 5.2);
    const takeoff = smoothstep(pose.phase / 0.22);
    const stretch = clamp(jumpVelocity(pose.phase, pose.height) * 0.045, -0.16, 0.16) * takeoff;
    const impact = this.landingImpact * (1 - smoothstep(pose.phase / 0.38));
    const scaleY = 1 + stretch - impact * 0.2;
    const scaleXZ = 1 - stretch * 0.55 + impact * 0.15;
    this.ball.scale.set(scaleXZ, scaleY, scaleXZ);

    const shadowLift = clamp(arc / Math.max(0.001, pose.height), 0, 1);
    this.ballShadow.position.set(pose.x, ground - sink + 0.012, 0);
    this.ballShadow.scale.setScalar(1 - shadowLift * 0.4);
    this.ballShadow.material.opacity = 0.2 * (1 - shadowLift * 0.62);

    const targetX = pose.x * 0.84;
    const targetY = ground + BALL_RADIUS + 0.7;
    this.cameraTarget.x = damp(this.cameraTarget.x, targetX, 2.4, dt);
    this.cameraTarget.y = damp(this.cameraTarget.y, targetY, 2.1, dt);
    this.cameraTarget.z = 0;

    this.shake = Math.max(0, this.shake - dt * 0.55);
    const shakeX = this.reducedMotion ? 0 : Math.sin(this.clockTime * 74) * this.shake * 0.22;
    const shakeY = this.reducedMotion ? 0 : Math.cos(this.clockTime * 61) * this.shake * 0.12;
    const idleX = this.reducedMotion ? 0 : Math.sin(this.clockTime * 0.3) * 0.045;
    this.camera.position.set(
      this.cameraTarget.x + this.cameraOffset.x + shakeX + idleX,
      this.cameraTarget.y + this.cameraOffset.y + shakeY,
      this.cameraOffset.z,
    );
    this.camera.lookAt(this.cameraTarget.x, this.cameraTarget.y + 0.6, -1.6);
    this.camera.updateMatrixWorld();
    this.cameraRight.setFromMatrixColumn(this.camera.matrixWorld, 0);
    this.cameraUp.setFromMatrixColumn(this.camera.matrixWorld, 1);

    this.sun.position.set(this.cameraTarget.x + 9, this.cameraTarget.y + 15, 8);
    this.sun.target.position.set(this.cameraTarget.x, this.cameraTarget.y - 1, -3);
    this.sun.target.updateMatrixWorld();

    const sway = this.reducedMotion ? 0.25 : 1 + this.landingImpact * 0.5;
    this.decor.update(platforms, this.clockTime, sway);
    this.particles.update(dt);
    this.updateIslands(dt);
    this.updateClouds(dt);
    this.updateMist();
  }

  private readonly edgeFadeAt = (x: number, y: number, z: number, radius: number): number => {
    const radiusInNdc = this.radiusInNdc(radius);
    this.fadeVector.set(x, y, z).project(this.camera);
    const edge = 1 - Math.max(Math.abs(this.fadeVector.x), Math.abs(this.fadeVector.y));
    // 平台边缘离视口边缘还差 10% 半屏时完全透明，避免被硬裁切。
    return clamp((edge - radiusInNdc) / 0.1, 0, 1);
  };

  private readonly isOffscreenAt = (x: number, y: number, z: number, radius: number): boolean => {
    this.fadeVector.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    if (this.fadeVector.z > -this.camera.near) return true;
    const radiusInNdc = this.radiusInNdc(radius);
    this.fadeVector.set(x, y, z).project(this.camera);
    const edge = 1 - Math.max(Math.abs(this.fadeVector.x), Math.abs(this.fadeVector.y));
    return edge + radiusInNdc < 0;
  };

  private radiusInNdc(radius: number): number {
    const halfHeight = Math.max(0.001, (this.camera.top - this.camera.bottom) * 0.5);
    const halfWidth = Math.max(0.001, (this.camera.right - this.camera.left) * 0.5);
    return radius / Math.min(halfWidth, halfHeight);
  }

  private createSkyTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context) return null;
    const gradient = context.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#e3f2f5');
    gradient.addColorStop(0.55, '#cfe4ea');
    gradient.addColorStop(1, '#c4dbe3');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 2, 256);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return texture;
  }

  private createMistTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.clearRect(0, 0, 256, 256);
    const blobs: readonly [number, number, number, number][] = [
      [128, 128, 128, 0.55],
      [78, 108, 76, 0.4],
      [182, 118, 82, 0.36],
      [118, 172, 72, 0.34],
      [192, 174, 58, 0.24],
      [56, 178, 52, 0.2],
    ];
    for (const [x, y, radius, alpha] of blobs) {
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, `rgba(241, 248, 250, ${alpha})`);
      gradient.addColorStop(0.55, `rgba(241, 248, 250, ${alpha * 0.55})`);
      gradient.addColorStop(1, 'rgba(241, 248, 250, 0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 256, 256);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return texture;
  }

  private createMistBank(): void {
    if (!this.mistTexture) return;
    const layers: readonly [number, number, number, number, number][] = [
      [-22, 3.4, 40, 18, 0.14],
      [-26, 4.2, 42, 20, 0.2],
      [-30, 3.8, 42, 20, 0.26],
      [-34, 4.8, 44, 22, 0.32],
      [8.8, -6.5, 28, 10, 0.12],
    ];
    for (const [z, baseY, scaleX, scaleY, opacity] of layers) {
      const material = new THREE.SpriteMaterial({
        map: this.mistTexture,
        color: 0xf2f8fa,
        transparent: true,
        opacity,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
        fog: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(0, baseY, z);
      sprite.scale.set(scaleX, scaleY, 1);
      sprite.renderOrder = 8;
      this.scene.add(sprite);
      this.mistMaterials.push(material);
      this.mistLayers.push({ sprite, z, baseY });
    }
  }

  private updateMist(): void {
    for (const layer of this.mistLayers) {
      layer.sprite.position.set(this.cameraTarget.x, this.cameraTarget.y + layer.baseY, layer.z);
    }
  }

  private createFloatingIslands(): void {
    const stoneGeometry = new THREE.CylinderGeometry(1.18, 0.32, 1.7, 6, 1);
    const grassGeometry = new THREE.CylinderGeometry(1.2, 1.22, 0.22, 6, 1);
    const trunkGeometry = new THREE.CylinderGeometry(0.055, 0.075, 0.62, 5, 1);
    const foliageGeometry = new THREE.ConeGeometry(0.46, 0.86, 6, 1);
    const rockGeometry = new THREE.DodecahedronGeometry(0.22, 0);
    this.skyGeometries.push(stoneGeometry, grassGeometry, trunkGeometry, foliageGeometry, rockGeometry);

    const stoneMaterial = new THREE.MeshLambertMaterial({ color: PALETTE.islandStone, flatShading: true });
    const grassMaterial = new THREE.MeshLambertMaterial({ color: PALETTE.grass[1], flatShading: true });
    const trunkMaterial = new THREE.MeshLambertMaterial({ color: PALETTE.trunk, flatShading: true });
    const foliageMaterial = new THREE.MeshLambertMaterial({ color: PALETTE.pine[1], flatShading: true });
    const rockMaterial = new THREE.MeshLambertMaterial({ color: PALETTE.stone[1], flatShading: true });
    this.skyMaterials.push(stoneMaterial, grassMaterial, trunkMaterial, foliageMaterial, rockMaterial);

    const desktopIslands: readonly [number, number, number, number, number, number][] = [
      [-0.2, 3.8, -13, 1.15, 0.3, 0.09],
      [0.35, 3.0, -16, 1.05, 1.9, 0.09],
    ];
    const mobileIslands: readonly [number, number, number, number, number, number][] = [
      [0.0, 3.8, -12, 1.0, 0.3, 0.09],
      [0.35, 4.4, -15, 1.1, 1.9, 0.09],
      [0.65, 4.9, -17, 0.9, 3.4, 0.09],
    ];
    const definitions = this.isMobile ? mobileIslands : desktopIslands;

    for (const [screenX, y, z, scale, phase, speed] of definitions) {
      const group = new THREE.Group();
      const stone = new THREE.Mesh(stoneGeometry, stoneMaterial);
      stone.position.y = -0.82;
      stone.castShadow = false;
      const grass = new THREE.Mesh(grassGeometry, grassMaterial);
      grass.position.y = 0.06;
      const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
      trunk.position.set(0.3, 0.44, 0.08);
      const foliage = new THREE.Mesh(foliageGeometry, foliageMaterial);
      foliage.position.set(0.3, 1.02, 0.08);
      const rock = new THREE.Mesh(rockGeometry, rockMaterial);
      rock.position.set(-0.48, 0.22, 0.25);
      rock.scale.set(1, 0.7, 1);
      group.add(stone, grass, trunk, foliage, rock);
      group.position.set(0, y, z);
      group.scale.setScalar(scale);
      this.scene.add(group);
      this.islands.push({ group, baseY: y, phase, screenX, speed });
    }
  }

  private createCloudField(): THREE.InstancedMesh {
    const clusters: CloudCluster[] = [
      { screenX: -1.05, screenY: 0.55, z: -18, scale: 1.5, speed: 0.15, phase: 0.4 },
      { screenX: -0.65, screenY: 0.35, z: -24, scale: 1.9, speed: 0.12, phase: 1.2 },
      { screenX: -0.25, screenY: 0.7, z: -30, scale: 2.2, speed: 0.14, phase: 2.1 },
      { screenX: 0.15, screenY: 0.25, z: -20, scale: 1.4, speed: 0.18, phase: 3.3 },
      { screenX: 0.55, screenY: 0.45, z: -27, scale: 1.8, speed: 0.13, phase: 4.2 },
      { screenX: 0.95, screenY: 0.15, z: -16, scale: 1.3, speed: 0.2, phase: 5.1 },
      { screenX: -0.85, screenY: 0.8, z: -33, scale: 2.0, speed: 0.11, phase: 0.9 },
      { screenX: 0.35, screenY: 0.3, z: -35, scale: 1.6, speed: 0.16, phase: 1.8 },
      { screenX: -0.92, screenY: 0.5, z: -20, scale: 1.5, speed: 0.16, phase: 6.2 },
      { screenX: -0.35, screenY: 0.2, z: -26, scale: 1.7, speed: 0.14, phase: 2.8 },
      { screenX: 0.3, screenY: 0.65, z: -22, scale: 1.6, speed: 0.17, phase: 4.8 },
      { screenX: 0.8, screenY: 0.85, z: -31, scale: 1.9, speed: 0.13, phase: 0.2 },
    ];
    this.clouds.push(...clusters);
    const geometry = new THREE.IcosahedronGeometry(1, 0);
    const material = new THREE.MeshLambertMaterial({
      color: 0xf8fbff,
      emissive: 0x2a3236,
      flatShading: true,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, clusters.length * CLOUD_BLOBS.length);
    mesh.count = clusters.length * CLOUD_BLOBS.length;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  private screenXToWorld(screenX: number, z: number): number {
    const halfWidth = Math.max(0.001, (this.camera.right - this.camera.left) * 0.5);
    if (Math.abs(this.cameraRight.x) < 1e-4) return this.cameraTarget.x;
    return this.cameraTarget.x + (screenX * halfWidth - (z + 1.6) * this.cameraRight.z) / this.cameraRight.x;
  }

  private screenYToWorld(screenY: number, x: number, z: number): number {
    const halfHeight = Math.max(0.001, (this.camera.top - this.camera.bottom) * 0.5);
    if (Math.abs(this.cameraUp.y) < 1e-4) return this.cameraTarget.y;
    const lookAtX = this.cameraTarget.x;
    const lookAtY = this.cameraTarget.y + 0.6;
    return lookAtY + (
      screenY * halfHeight
      - (x - lookAtX) * this.cameraUp.x
      - (z + 1.6) * this.cameraUp.z
    ) / this.cameraUp.y;
  }

  private updateIslands(dt: number): void {
    const driftScale = 0.7 + this.engine.bpm / 240;
    for (const island of this.islands) {
      island.screenX += island.speed * driftScale * dt * DECOR_DRIFT_SIGN;
      if (island.screenX < -1.25) {
        island.screenX = 1.25 + ((island.phase * 0.37) % 0.18);
      }
      island.group.position.x = this.screenXToWorld(island.screenX, island.group.position.z);
      island.group.position.y = island.baseY + Math.sin(this.clockTime * 0.42 + island.phase) * 0.18;
      island.group.rotation.y = Math.sin(this.clockTime * 0.08 + island.phase) * 0.05;
    }
  }

  private updateClouds(dt: number): void {
    const driftScale = 0.7 + this.engine.bpm / 240;
    let cursor = 0;
    for (const cloud of this.clouds) {
      cloud.screenX += cloud.speed * driftScale * dt * DECOR_DRIFT_SIGN;
      if (cloud.screenX < -1.25) {
        cloud.screenX = 1.25 + ((cloud.phase * 0.23) % 0.2);
      }
      const x = this.screenXToWorld(cloud.screenX, cloud.z);
      const y = this.screenYToWorld(cloud.screenY, x, cloud.z);
      for (let blob = 0; blob < CLOUD_BLOBS.length; blob += 1) {
        const [offsetX, offsetY, offsetZ, blobScale] = CLOUD_BLOBS[blob];
        const size = cloud.scale * blobScale;
        this.cloudDummy.position.set(
          x + offsetX * cloud.scale,
          y + offsetY * cloud.scale,
          cloud.z + offsetZ * cloud.scale,
        );
        this.cloudDummy.rotation.set(0, cloud.phase + blob * 0.6, 0);
        this.cloudDummy.scale.set(size, size * 0.52, size * 0.78);
        this.cloudDummy.updateMatrix();
        this.cloudMesh.setMatrixAt(cursor, this.cloudDummy.matrix);
        cursor += 1;
      }
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
  }
}
