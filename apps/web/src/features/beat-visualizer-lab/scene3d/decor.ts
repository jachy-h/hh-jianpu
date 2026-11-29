import * as THREE from 'three';
import { PALETTE } from './palette';
import { seededRandom } from './math';

export type DecorKind = 'tree' | 'bush' | 'flower' | 'rock' | 'tuft';

export interface DecorItem {
  readonly kind: DecorKind;
  readonly x: number;
  readonly z: number;
  readonly scale: number;
  readonly rotation: number;
  readonly variant: number;
  readonly colorIndex: number;
}

export interface DecorPlatform {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly rotation: number;
  readonly sink: number;
  readonly impact: number;
  readonly fade: number;
  readonly decor: readonly DecorItem[];
}

const placeAround = (
  radius: number,
  random: () => number,
  minFactor: number,
  maxFactor: number,
  offsetX = 0,
  offsetZ = 0,
): { x: number; z: number } => {
  const angle = random() * Math.PI * 2;
  const distance = radius * (minFactor + random() * (maxFactor - minFactor));
  return { x: offsetX + Math.cos(angle) * distance, z: offsetZ + Math.sin(angle) * distance };
};

/**
 * 每个平台上的装饰完全由平台索引决定。
 * 小球落点周围留出空白，装饰集中在平台外缘。
 */
export const createDecorLayout = (
  index: number,
  radius: number,
  density: number,
  scale = 1,
  offsetX = 0,
  offsetZ = 0,
): DecorItem[] => {
  const random = seededRandom(index * 7919 + 17);
  const items: DecorItem[] = [];
  const keep = (probability: number): boolean => random() < probability * density;

  const treeCount = radius > 1.12 && keep(0.68) ? (keep(0.28) ? 2 : 1) : 0;
  for (let i = 0; i < treeCount; i += 1) {
    const point = placeAround(radius, random, 0.98, 1.02, offsetX, offsetZ);
    items.push({
      kind: 'tree',
      x: point.x,
      z: point.z,
      scale: (0.78 + random() * 0.26) * scale,
      rotation: random() * Math.PI * 2,
      variant: random(),
      colorIndex: Math.floor(random() * PALETTE.pine.length),
    });
  }

  const bushCount = keep(0.62) ? 1 + Math.floor(random() * 2) : 0;
  for (let i = 0; i < bushCount; i += 1) {
    const point = placeAround(radius, random, 0.8, 0.92, offsetX, offsetZ);
    items.push({
      kind: 'bush',
      x: point.x,
      z: point.z,
      scale: (0.72 + random() * 0.5) * scale,
      rotation: random() * Math.PI * 2,
      variant: random(),
      colorIndex: Math.floor(random() * PALETTE.bush.length),
    });
  }

  const flowerCount = keep(0.58) ? 1 + Math.floor(random() * 3) : 0;
  for (let i = 0; i < flowerCount; i += 1) {
    const point = placeAround(radius, random, 0.72, 0.88, offsetX, offsetZ);
    items.push({
      kind: 'flower',
      x: point.x,
      z: point.z,
      scale: (0.82 + random() * 0.38) * scale,
      rotation: random() * Math.PI * 2,
      variant: random(),
      colorIndex: Math.floor(random() * PALETTE.flowers.length),
    });
  }

  const rockCount = keep(0.55) ? 1 + Math.floor(random() * 2) : 0;
  for (let i = 0; i < rockCount; i += 1) {
    const point = placeAround(radius, random, 0.78, 0.9, offsetX, offsetZ);
    items.push({
      kind: 'rock',
      x: point.x,
      z: point.z,
      scale: (0.62 + random() * 0.62) * scale,
      rotation: random() * Math.PI * 2,
      variant: random(),
      colorIndex: Math.floor(random() * PALETTE.stone.length),
    });
  }

  const tuftCount = keep(0.7) ? 2 + Math.floor(random() * 4) : 0;
  for (let i = 0; i < tuftCount; i += 1) {
    const point = placeAround(radius, random, 0.7, 0.9, offsetX, offsetZ);
    items.push({
      kind: 'tuft',
      x: point.x,
      z: point.z,
      scale: (0.72 + random() * 0.55) * scale,
      rotation: random() * Math.PI * 2,
      variant: random(),
      colorIndex: Math.floor(random() * PALETTE.grass.length),
    });
  }

  return items;
};

/**
 * 台阶岛的装饰只放在最低一级/草沿附近。
 * 上层台地保持干净，避免树悬空或挡住台阶；位置固定在球落点后方与两侧。
 */
export const createSteppedDecorLayout = (
  index: number,
  density: number,
  scale = 0.95,
): DecorItem[] => {
  const random = seededRandom(index * 9173 + 43);
  const items: DecorItem[] = [];
  const keep = (probability: number): boolean => random() < probability * density;
  const jitter = (amount: number): number => (random() - 0.5) * amount;

  if (keep(0.82)) {
    items.push({
      kind: 'tree',
      x: -0.9 + jitter(0.1),
      z: -0.2 + jitter(0.1),
      scale: (0.78 + random() * 0.14) * scale,
      rotation: random() * Math.PI * 2,
      variant: random(),
      colorIndex: Math.floor(random() * PALETTE.pine.length),
    });
  }

  if (keep(0.55)) {
    items.push({
      kind: 'bush',
      x: 0.72 + jitter(0.14),
      z: -0.12 + jitter(0.12),
      scale: (0.7 + random() * 0.3) * scale,
      rotation: random() * Math.PI * 2,
      variant: random(),
      colorIndex: Math.floor(random() * PALETTE.bush.length),
    });
  }

  if (keep(0.7)) {
    const count = 1 + Math.floor(random() * 2);
    for (let i = 0; i < count; i += 1) {
      items.push({
        kind: 'flower',
        x: (i === 0 ? -0.38 : 0.48) + jitter(0.12),
        z: (i === 0 ? 0.34 : 0.2) + jitter(0.1),
        scale: (0.8 + random() * 0.25) * scale,
        rotation: random() * Math.PI * 2,
        variant: random(),
        colorIndex: Math.floor(random() * PALETTE.flowers.length),
      });
    }
  }

  if (keep(0.45)) {
    items.push({
      kind: 'rock',
      x: 0.88 + jitter(0.1),
      z: 0.18 + jitter(0.12),
      scale: (0.7 + random() * 0.4) * scale,
      rotation: random() * Math.PI * 2,
      variant: random(),
      colorIndex: Math.floor(random() * PALETTE.stone.length),
    });
  }

  if (keep(0.8)) {
    const count = 2 + Math.floor(random() * 2);
    for (let i = 0; i < count; i += 1) {
      items.push({
        kind: 'tuft',
        x: (i % 2 === 0 ? -0.55 : 0.6) + jitter(0.18),
        z: 0.28 + jitter(0.12),
        scale: (0.75 + random() * 0.35) * scale,
        rotation: random() * Math.PI * 2,
        variant: random(),
        colorIndex: Math.floor(random() * PALETTE.grass.length),
      });
    }
  }

  return items;
};

const makeMesh = (
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  capacity: number,
  castShadow: boolean,
): THREE.InstancedMesh => {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
};

/**
 * 全场景共用的装饰实例。平台移动时只更新实例矩阵，不创建新对象。
 */
export class InstancedDecor {
  private readonly trunk: THREE.InstancedMesh;
  private readonly foliage: THREE.InstancedMesh;
  private readonly bush: THREE.InstancedMesh;
  private readonly stem: THREE.InstancedMesh;
  private readonly flower: THREE.InstancedMesh;
  private readonly rock: THREE.InstancedMesh;
  private readonly tuft: THREE.InstancedMesh;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly meshes: THREE.InstancedMesh[] = [];

  private readonly platformMatrix = new THREE.Matrix4();
  private readonly finalMatrix = new THREE.Matrix4();
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene, platformCapacity: number) {
    const trunkGeometry = new THREE.CylinderGeometry(0.07, 0.095, 1, 5, 1);
    const foliageGeometry = new THREE.ConeGeometry(0.55, 0.9, 7, 1);
    const bushGeometry = new THREE.IcosahedronGeometry(0.32, 0);
    const stemGeometry = new THREE.CylinderGeometry(0.018, 0.022, 0.34, 4, 1);
    const flowerGeometry = new THREE.IcosahedronGeometry(0.075, 0);
    const rockGeometry = new THREE.DodecahedronGeometry(0.18, 0);
    const tuftGeometry = new THREE.ConeGeometry(0.08, 0.24, 4, 1);

    const trunkMaterial = new THREE.MeshLambertMaterial({ color: PALETTE.trunk, flatShading: true });
    const foliageMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const bushMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const stemMaterial = new THREE.MeshLambertMaterial({ color: 0x6f8d58, flatShading: true });
    const flowerMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const rockMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const tuftMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });

    this.geometries.push(
      trunkGeometry,
      foliageGeometry,
      bushGeometry,
      stemGeometry,
      flowerGeometry,
      rockGeometry,
      tuftGeometry,
    );
    this.materials.push(
      trunkMaterial,
      foliageMaterial,
      bushMaterial,
      stemMaterial,
      flowerMaterial,
      rockMaterial,
      tuftMaterial,
    );

    this.trunk = makeMesh(trunkGeometry, trunkMaterial, platformCapacity * 2, true);
    this.foliage = makeMesh(foliageGeometry, foliageMaterial, platformCapacity * 6, true);
    this.bush = makeMesh(bushGeometry, bushMaterial, platformCapacity * 3, false);
    this.stem = makeMesh(stemGeometry, stemMaterial, platformCapacity * 4, false);
    this.flower = makeMesh(flowerGeometry, flowerMaterial, platformCapacity * 4, false);
    this.rock = makeMesh(rockGeometry, rockMaterial, platformCapacity * 2, false);
    this.tuft = makeMesh(tuftGeometry, tuftMaterial, platformCapacity * 5, false);

    this.meshes.push(this.trunk, this.foliage, this.bush, this.stem, this.flower, this.rock, this.tuft);
    this.meshes.forEach((mesh) => scene.add(mesh));
  }

  update(platforms: readonly DecorPlatform[], time: number, sway: number): void {
    let trunkCursor = 0;
    let foliageCursor = 0;
    let bushCursor = 0;
    let stemCursor = 0;
    let flowerCursor = 0;
    let rockCursor = 0;
    let tuftCursor = 0;

    for (const platform of platforms) {
      if (platform.fade <= 0.02) continue;
      this.platformMatrix.makeRotationY(platform.rotation);
      this.platformMatrix.setPosition(platform.x, platform.y - platform.sink, platform.z);
      const bounce = 1 + platform.impact * 0.14;

      for (const item of platform.decor) {
        const s = item.scale * platform.fade;
        if (item.kind === 'tree') {
          this.dummy.position.set(item.x, 0.45 * s, item.z);
          this.dummy.rotation.set(0, item.rotation, 0);
          this.dummy.scale.set(s, 0.9 * s, s);
          this.apply(platform, this.trunk, trunkCursor);

          const baseSway = Math.sin(time * 1.15 + platform.index * 0.83 + item.x) * 0.045 * sway;
          const tiers: readonly [number, number, number][] = [
            [0.95, 0.96, 0.9],
            [1.3, 0.76, 0.78],
            [1.62, 0.56, 0.62],
          ];
          for (let tier = 0; tier < tiers.length; tier += 1) {
            const [y, width, height] = tiers[tier];
            this.dummy.position.set(item.x, y * s, item.z);
            this.dummy.rotation.set(baseSway * 0.35, item.rotation, baseSway * (1 + tier * 0.25));
            this.dummy.scale.set(width * s, height * s, width * s);
            this.apply(platform, this.foliage, foliageCursor, item.colorIndex, PALETTE.pine);
            foliageCursor += 1;
          }
          this.trunk.setColorAt(trunkCursor, this.color.setHex(PALETTE.trunk));
          trunkCursor += 1;
        } else if (item.kind === 'bush') {
          this.dummy.position.set(item.x, 0.18 * s * bounce, item.z);
          this.dummy.rotation.set(0, item.rotation, 0);
          this.dummy.scale.set(s, s * 0.9 * bounce, s);
          this.apply(platform, this.bush, bushCursor, item.colorIndex);
          bushCursor += 1;
        } else if (item.kind === 'flower') {
          this.dummy.position.set(item.x, 0.17 * s, item.z);
          this.dummy.rotation.set(0, item.rotation, 0);
          this.dummy.scale.setScalar(s);
          this.apply(platform, this.stem, stemCursor);
          stemCursor += 1;

          this.dummy.position.set(item.x, 0.36 * s * bounce, item.z);
          this.dummy.rotation.set(0, item.rotation, Math.sin(time * 1.7 + platform.index) * 0.08 * sway);
          this.dummy.scale.setScalar(s);
          this.apply(platform, this.flower, flowerCursor, item.colorIndex, PALETTE.flowers);
          flowerCursor += 1;
        } else if (item.kind === 'rock') {
          this.dummy.position.set(item.x, 0.1 * s, item.z);
          this.dummy.rotation.set(item.variant * 0.8, item.rotation, item.variant * 0.5);
          this.dummy.scale.set(s, s * 0.72, s);
          this.apply(platform, this.rock, rockCursor, item.colorIndex, PALETTE.stone);
          rockCursor += 1;
        } else {
          this.dummy.position.set(item.x, 0.12 * s * bounce, item.z);
          this.dummy.rotation.set(0, item.rotation, Math.sin(time * 2 + platform.index + item.z) * 0.1 * sway);
          this.dummy.scale.set(s, s * bounce, s);
          this.apply(platform, this.tuft, tuftCursor, item.colorIndex, PALETTE.grass);
          tuftCursor += 1;
        }
      }
    }

    this.trunk.count = trunkCursor;
    this.foliage.count = foliageCursor;
    this.bush.count = bushCursor;
    this.stem.count = stemCursor;
    this.flower.count = flowerCursor;
    this.rock.count = rockCursor;
    this.tuft.count = tuftCursor;

    for (const mesh of this.meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private apply(
    platform: DecorPlatform,
    mesh: THREE.InstancedMesh,
    cursor: number,
    colorIndex?: number,
    palette?: readonly number[],
  ): void {
    this.dummy.updateMatrix();
    this.finalMatrix.multiplyMatrices(this.platformMatrix, this.dummy.matrix);
    mesh.setMatrixAt(cursor, this.finalMatrix);
    if (palette && colorIndex !== undefined) {
      const hex = palette[colorIndex % palette.length];
      this.color.setHex(hex).offsetHSL(0, 0, (platform.index % 5) * 0.006 - 0.012);
      mesh.setColorAt(cursor, this.color);
    }
  }

  dispose(): void {
    this.geometries.forEach((geometry) => geometry.dispose());
    this.materials.forEach((material) => material.dispose());
    this.meshes.forEach((mesh) => mesh.dispose());
  }
}
