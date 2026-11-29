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
  jumpOffset,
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
import { noteCountForBeat, resolveNoteFrame } from './notes';
import { padForNote } from './islandModelData';
import type { IslandModelLibrary } from './islandModels';
import type { NoisePreset, PathStyle } from './types';
import { isAccentBeat } from './types';
import {
  CAMERA_LOOK_AHEAD,
  CAMERA_LOOK_TARGET_Y,
  DEFAULT_CAMERA_TUNING,
  defaultCameraTuningFor,
  isCompactViewport,
  normalizeCameraTuning,
} from './camera';
import type { CameraTuning } from './camera';

interface FloatingIsland {
  readonly group: THREE.Group;
  readonly baseY: number;
  readonly baseZ: number;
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

/** 初始 / 重置后球在首座岛上方的悬停高度。 */
export const INTRO_HOVER_HEIGHT = 1.8;
/** 首次播放时球从悬停位置落到首座岛上的时长。 */
export const INTRO_DROP_SECONDS = 0.3;

/**
 * 三维微缩世界。岛固定在世界坐标里，镜头只沿 -Z 匀速前进；
 * 镜头 X/Y 不跟随球，路径的弯曲与起伏由球和岛自身表现。
 * 每拍球落到下一座岛的对应台地上。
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
  private readonly resizeObserver: ResizeObserver | null;
  private readonly onWindowResize = (): void => this.resize();
  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    this.running = false;
    cancelAnimationFrame(this.frameId);
    if (this.contextLostHandler) this.contextLostHandler();
  };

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
  private lastNote = 0;
  private landingImpact = 0;
  private shake = 0;
  private spacing = PLATFORM_SPACING;
  private introState: 'hover' | 'dropping' | 'done' = 'hover';
  private introDropStart = 0;
  private introLandedHandler: (() => void) | null = null;
  private cameraTuning: CameraTuning = DEFAULT_CAMERA_TUNING;
  private readonly skyGeometries: THREE.BufferGeometry[] = [];
  private readonly skyMaterials: THREE.Material[] = [];
  private readonly skyTexture: THREE.CanvasTexture | null;
  private readonly contextLostHandler: (() => void) | null;

  constructor(
    private readonly container: HTMLElement,
    private readonly engine: BeatEngine,
    reducedMotion: boolean,
    private readonly models: IslandModelLibrary,
    onContextLost?: () => void,
  ) {
    this.contextLostHandler = onContextLost ?? null;
    this.reducedMotion = reducedMotion;
    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);
    this.isMobile = isCompactViewport(width);
    this.density = this.isMobile ? 0.65 : 1;
    this.cameraTuning = defaultCameraTuningFor(this.isMobile);
    this.cameraOffset = new THREE.Vector3(
      this.cameraTuning.lateral,
      this.cameraTuning.height,
      this.cameraTuning.back,
    );
    // 额外保留屏幕外的缓冲槽位，保证近端平台完全离开画面后才回收，同时远端仍有足够平台。
    const platformCount = 16;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
    });
    this.applyRendererSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isMobile;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.position = 'absolute';
    this.renderer.domElement.style.top = '0';
    this.renderer.domElement.style.right = '0';
    this.renderer.domElement.style.bottom = '0';
    this.renderer.domElement.style.left = '0';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost, false);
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

    this.pool = new PlatformPool(this.scene, platformCount, this.density, models);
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

    this.introState = this.engine.status === 'playing' ? 'done' : 'hover';
    this.introDropStart = 0;
    this.resetView();
    this.lastNote = resolveNoteFrame(
      this.engine.positionBeats,
      this.engine.meterDefinition.beatsPerBar,
      this.engine.beatNotes,
    ).absoluteNote;

    // Chrome 61 / WebView 61 没有 ResizeObserver，退回窗口 resize + 方向变化。
    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(container);
    } else {
      this.resizeObserver = null;
      window.addEventListener('resize', this.onWindowResize);
      window.addEventListener('orientationchange', this.onWindowResize);
    }
    this.resize();

    this.lastTime = performance.now();
    this.frameId = requestAnimationFrame(this.tick);
  }

  setNoisePreset(preset: NoisePreset): void {
    this.noisePreset = preset;
  }

  setCameraTuning(tuning: CameraTuning): void {
    this.cameraTuning = normalizeCameraTuning(tuning);
    this.cameraOffset.set(
      this.cameraTuning.lateral,
      this.cameraTuning.height,
      this.cameraTuning.back,
    );
  }

  /**
   * 从初始悬停位置开始下落；返回下落时长（秒），不在悬停状态时返回 0。
   *
   * `onLanded` 在球真正落到首座岛的同一帧触发，用于开始第一拍；
   * 这样音频上下文可以在下落期间预热，落地后立即发声，不会先落地再空等。
   */
  beginIntroDrop(onLanded?: () => void): number {
    this.introLandedHandler = onLanded ?? null;
    if (this.introState !== 'hover') {
      this.introLandedHandler = null;
      return 0;
    }
    this.introState = 'dropping';
    this.introDropStart = this.clockTime;
    return INTRO_DROP_SECONDS;
  }

  /** 取消尚未落地的引导下落，球回到悬停状态。 */
  cancelIntroDrop(): void {
    if (this.introState !== 'dropping') return;
    this.introState = 'hover';
    this.introDropStart = 0;
    this.introLandedHandler = null;
  }

  /** 回到第 0 拍、球悬停在首座岛上方的初始状态；调用前先停止节拍引擎。 */
  reset(): void {
    this.introState = 'hover';
    this.introDropStart = 0;
    this.introLandedHandler = null;
    this.lastNote = 0;
    this.landingImpact = 0;
    this.shake = 0;
    this.pool.reset();
    this.particles.clear();
    this.resetView();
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
    const viewHeight = this.isMobile ? 20 : 22;
    this.camera.left = (-viewHeight * aspect) / 2;
    this.camera.right = (viewHeight * aspect) / 2;
    this.camera.top = viewHeight / 2;
    this.camera.bottom = -viewHeight / 2;
    this.camera.updateProjectionMatrix();
    this.applyRendererSize(width, height);
  }

  /**
   * 把镜头和球拉回第 0 拍的初始悬停位置。
   * 镜头 X/Y 固定在地形中线上，球悬停在首座岛台面上方。
   */
  private resetView(): void {
    const initial = sampleBallPoseInto(
      this.style,
      0,
      this.engine.bpm,
      this.ballPose,
      this.fromSample,
      this.toSample,
      this.noisePreset,
      this.engine.beatNotes,
      this.engine.meterDefinition.beatsPerBar,
      this.models.resolve,
      this.spacing,
    );
    this.cameraTarget.set(0, BALL_RADIUS + 0.7, initial.z);
    this.camera.position.set(
      this.cameraTarget.x + this.cameraOffset.x,
      this.cameraTarget.y + this.cameraOffset.y,
      this.cameraTarget.z + this.cameraOffset.z,
    );
    this.camera.lookAt(
      this.cameraTarget.x,
      this.cameraTarget.y + CAMERA_LOOK_TARGET_Y,
      this.cameraTarget.z - CAMERA_LOOK_AHEAD,
    );
    this.camera.updateMatrixWorld();
    this.ball.position.set(
      initial.x,
      initial.y + BALL_RADIUS + INTRO_HOVER_HEIGHT,
      initial.z,
    );
    this.ball.scale.set(1, 1, 1);
    this.ball.rotation.set(0, 0, 0);
    this.ballShadow.position.set(initial.x, initial.y + 0.012, initial.z);
    this.ballShadow.scale.setScalar(0.64);
    this.ballShadow.material.opacity = 0.1;
  }

  /** 统一处理落地反馈：平台下沉、粒子、镜头震动与落地冲量。 */
  private triggerLanding(beat: number, noteIndex: number, strength: number): void {
    const meter = this.engine.meterDefinition;
    const beatNote = noteCountForBeat(beat, meter.beatsPerBar, this.engine.beatNotes);
    const slot = this.pool.land(beat, strength);
    samplePathInto(this.style, beat, this.landingSample, this.noisePreset);
    const landingPad = padForNote(this.models.resolve(beat, beatNote), noteIndex);
    const padX = this.landingSample.x + landingPad.x;
    const padY = this.landingSample.y + landingPad.height;
    const padZ = -beat * this.spacing + landingPad.z;
    const accent = noteIndex === 0
      && isAccentBeat(beat, meter.beatsPerBar, this.engine.accentBeats);

    if (!this.reducedMotion) {
      this.particles.burst(
        padX,
        padY - (slot?.sink ?? 0) + 0.03,
        padZ,
        accent,
        strength,
      );
    }
    this.landingImpact = Math.max(this.landingImpact, strength);
    if (noteIndex === 0) {
      this.shake = Math.max(this.shake, accent ? 0.075 : 0.04);
    }
  }

  /**
   * 绘制缓冲区按 DPR 上限与 200 万像素预算收敛，避免高 DPR 真机
   * 直接创建过大的 framebuffer。尺寸变化后重新计算。
   */
  private applyRendererSize(width: number, height: number): void {
    const area = Math.max(1, width * height);
    const pixelBudgetRatio = Math.sqrt(2000000 / area);
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5, pixelBudgetRatio);
    this.renderer.setPixelRatio(Math.max(0.25, ratio));
    this.renderer.setSize(width, height, false);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    } else {
      window.removeEventListener('resize', this.onWindowResize);
      window.removeEventListener('orientationchange', this.onWindowResize);
    }
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost, false);
    this.pool.dispose();
    this.decor.dispose();
    this.particles.dispose();
    this.models.dispose();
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
    const meter = this.engine.meterDefinition;
    const beatNotes = this.engine.beatNotes;
    const noteFrame = resolveNoteFrame(positionBeats, meter.beatsPerBar, beatNotes);

    this.spacing = damp(this.spacing, platformSpacingForBpm(bpm), 3, dt);
    this.camera.updateMatrixWorld();
    this.pool.setAccentPattern(meter.beatsPerBar, this.engine.accentBeats);
    const platforms = this.pool.update(
      positionBeats,
      this.style,
      this.noisePreset,
      dt,
      this.spacing,
      beatNotes,
      this.edgeFadeAt,
      this.isOffscreenAt,
    );

    // 每一个音符落点都会触发反馈；细分音符用更轻的冲量和粒子。
    if (noteFrame.absoluteNote < this.lastNote) this.lastNote = noteFrame.absoluteNote;
    if (playing && noteFrame.absoluteNote > this.lastNote) {
      const crossed = noteFrame.absoluteNote - this.lastNote;
      if (crossed <= 4) {
        const isDownbeat = noteFrame.noteIndex === 0;
        const accent = isDownbeat
          && isAccentBeat(noteFrame.beat, meter.beatsPerBar, this.engine.accentBeats);
        const strength = accent ? 1 : isDownbeat ? 0.78 : 0.5;
        this.triggerLanding(noteFrame.beat, noteFrame.noteIndex, strength);
      }
      this.lastNote = noteFrame.absoluteNote;
    }

    const pose = sampleBallPoseInto(
      this.style,
      positionBeats,
      bpm,
      this.ballPose,
      this.fromSample,
      this.toSample,
      this.noisePreset,
      beatNotes,
      meter.beatsPerBar,
      this.models.resolve,
      this.spacing,
    );
    const eased = smoothstep(pose.phase);
    const ground = pose.y;
    const arc = jumpOffset(pose.phase, pose.height);
    const idle = playing ? 0 : Math.sin(this.clockTime * 1.7) * 0.014;

    // 初始 / 重置后球悬停在首座岛上方，首次播放时落下；
    // 落地瞬间正好对上第一拍排程的音效。
    let introOffset = 0;
    if (this.introState === 'hover') {
      introOffset = INTRO_HOVER_HEIGHT + Math.sin(this.clockTime * 1.7) * 0.06;
    } else if (this.introState === 'dropping') {
      const drop = clamp((this.clockTime - this.introDropStart) / INTRO_DROP_SECONDS, 0, 1);
      introOffset = INTRO_HOVER_HEIGHT * (1 - drop * drop);
      if (drop >= 1) {
        this.introState = 'done';
        introOffset = 0;
        const introAccent = isAccentBeat(0, meter.beatsPerBar, this.engine.accentBeats);
        this.triggerLanding(0, 0, introAccent ? 1 : 0.78);
        this.lastNote = 0;
        const onLanded = this.introLandedHandler;
        this.introLandedHandler = null;
        onLanded?.();
      }
    }

    const fromSlot = this.pool.get(pose.fromIndex);
    const toSlot = this.pool.get(pose.toIndex);
    const sink = lerp(fromSlot?.sink ?? 0, toSlot?.sink ?? 0, eased);

    this.ball.position.set(
      pose.x,
      ground + BALL_RADIUS + arc + introOffset - sink + idle,
      pose.z,
    );
    const lean = pose.lean;
    this.ball.rotation.z = -Math.sin(pose.phase * Math.PI * 2) * 0.07 - lean * Math.sin(pose.phase * Math.PI);
    this.ball.rotation.y = Math.sin(this.clockTime * 0.35) * 0.12;

    this.landingImpact = Math.max(0, this.landingImpact - dt * 5.2);
    const takeoff = smoothstep(pose.phase / 0.22);
    const stretch = clamp(jumpVelocity(pose.phase, pose.height) * 0.045, -0.16, 0.16) * takeoff;
    const impact = this.landingImpact * (1 - smoothstep(pose.phase / 0.38));
    const scaleY = 1 + stretch - impact * 0.2;
    const scaleXZ = 1 - stretch * 0.55 + impact * 0.15;
    this.ball.scale.set(scaleXZ, scaleY, scaleXZ);

    const jumpLift = clamp(arc / Math.max(0.001, pose.height), 0, 1);
    const hoverLift = clamp(introOffset / (INTRO_HOVER_HEIGHT + 0.4), 0, 1);
    const shadowLift = Math.max(jumpLift, hoverLift);
    this.ballShadow.position.set(pose.x, ground - sink + 0.012, pose.z);
    this.ballShadow.scale.setScalar(1 - shadowLift * 0.4);
    this.ballShadow.material.opacity = 0.2 * (1 - shadowLift * 0.62);

    // 镜头 X/Y 保持固定，只沿 Z 前进：球的横向与高度变化不再带动整个世界。
    const constantZ = -positionBeats * this.spacing;
    const followTarget = lerp(constantZ, pose.z, this.cameraTuning.follow);
    this.cameraTarget.z = damp(
      this.cameraTarget.z,
      followTarget,
      this.cameraTuning.lambda,
      dt,
    );
    // 兜底：镜头 Z 不能落后球太远，避免降帧/遮挡时整条路径飞出画面。
    this.cameraTarget.z = clamp(
      this.cameraTarget.z,
      pose.z - this.cameraTuning.maxLag,
      pose.z + this.cameraTuning.maxLag,
    );

    this.shake = Math.max(0, this.shake - dt * 0.55);
    const shakeX = this.reducedMotion ? 0 : Math.sin(this.clockTime * 74) * this.shake * 0.22;
    const shakeY = this.reducedMotion ? 0 : Math.cos(this.clockTime * 61) * this.shake * 0.12;
    const idleX = this.reducedMotion ? 0 : Math.sin(this.clockTime * 0.3) * 0.045;
    this.camera.position.set(
      this.cameraTarget.x + this.cameraOffset.x + shakeX + idleX,
      this.cameraTarget.y + this.cameraOffset.y + shakeY,
      this.cameraTarget.z + this.cameraOffset.z,
    );
    this.camera.lookAt(
      this.cameraTarget.x,
      this.cameraTarget.y + CAMERA_LOOK_TARGET_Y,
      this.cameraTarget.z - CAMERA_LOOK_AHEAD,
    );
    this.camera.updateMatrixWorld();
    this.cameraRight.setFromMatrixColumn(this.camera.matrixWorld, 0);
    this.cameraUp.setFromMatrixColumn(this.camera.matrixWorld, 1);

    this.sun.position.set(
      this.cameraTarget.x + 9,
      this.cameraTarget.y + 15,
      this.cameraTarget.z + 8,
    );
    this.sun.target.position.set(
      this.cameraTarget.x,
      this.cameraTarget.y - 1,
      this.cameraTarget.z - 3,
    );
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
      layer.sprite.position.set(
        this.cameraTarget.x,
        this.cameraTarget.y + layer.baseY,
        this.cameraTarget.z + layer.z,
      );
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
      this.islands.push({ group, baseY: y, baseZ: z, phase, screenX, speed });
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
    return this.cameraTarget.x
      + (screenX * halfWidth - (z - this.cameraTarget.z + 1.6) * this.cameraRight.z)
        / this.cameraRight.x;
  }

  private screenYToWorld(screenY: number, x: number, z: number): number {
    const halfHeight = Math.max(0.001, (this.camera.top - this.camera.bottom) * 0.5);
    if (Math.abs(this.cameraUp.y) < 1e-4) return this.cameraTarget.y;
    const lookAtX = this.cameraTarget.x;
    const lookAtY = this.cameraTarget.y + 0.6;
    return lookAtY + (
      screenY * halfHeight
      - (x - lookAtX) * this.cameraUp.x
      - (z - this.cameraTarget.z + 1.6) * this.cameraUp.z
    ) / this.cameraUp.y;
  }

  private updateIslands(dt: number): void {
    const driftScale = 0.7 + this.engine.bpm / 240;
    for (const island of this.islands) {
      island.screenX += island.speed * driftScale * dt * DECOR_DRIFT_SIGN;
      if (island.screenX < -1.25) {
        island.screenX = 1.25 + ((island.phase * 0.37) % 0.18);
      }
      island.group.position.z = this.cameraTarget.z + island.baseZ;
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
      const cloudZ = this.cameraTarget.z + cloud.z;
      const x = this.screenXToWorld(cloud.screenX, cloudZ);
      const y = this.screenYToWorld(cloud.screenY, x, cloudZ);
      for (let blob = 0; blob < CLOUD_BLOBS.length; blob += 1) {
        const [offsetX, offsetY, offsetZ, blobScale] = CLOUD_BLOBS[blob];
        const size = cloud.scale * blobScale;
        this.cloudDummy.position.set(
          x + offsetX * cloud.scale,
          y + offsetY * cloud.scale,
          cloudZ + offsetZ * cloud.scale,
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
