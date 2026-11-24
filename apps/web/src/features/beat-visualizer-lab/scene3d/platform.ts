import * as THREE from 'three';
import { PALETTE } from './palette';
import { seededRandom } from './math';
import { createPathSample, platformDepth, samplePathInto } from './path';
import { createDecorLayout } from './decor';
import type { DecorItem } from './decor';
import type { NoisePreset, PathStyle } from './types';

const PLATFORM_HEIGHT = 1.3;

const createStoneGeometry = (seed: number): THREE.BufferGeometry => {
  const geometry = new THREE.CylinderGeometry(1, 0.76, PLATFORM_HEIGHT, 7, 1);
  const random = seededRandom(seed);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let index = 0; index < position.count; index += 1) {
    const y = position.getY(index);
    const isTop = y > PLATFORM_HEIGHT * 0.49;
    const isBottom = y < -PLATFORM_HEIGHT * 0.49;
    if (!isTop && !isBottom) continue;
    const jitter = isTop ? 0.055 : 0.12;
    position.setX(index, position.getX(index) + (random() - 0.5) * jitter);
    position.setZ(index, position.getZ(index) + (random() - 0.5) * jitter);
    if (isBottom) position.setY(index, y + (random() - 0.5) * 0.08);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
};

const createGrassGeometry = (seed: number): THREE.BufferGeometry => {
  // 草地略宽于石台顶面并向内收，避免两层顶盖共面产生闪烁。
  const geometry = new THREE.CylinderGeometry(1.035, 1.02, 0.17, 7, 1);
  const random = seededRandom(seed + 991);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let index = 0; index < position.count; index += 1) {
    const y = position.getY(index);
    if (y > 0.08) {
      position.setX(index, position.getX(index) + (random() - 0.5) * 0.035);
      position.setZ(index, position.getZ(index) + (random() - 0.5) * 0.035);
    }
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
};

export interface PlatformSlot {
  index: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  rotation: number;
  sink: number;
  impact: number;
  fade: number;
  decor: DecorItem[];
  layoutIndex: number;
  sinkVelocity: number;
  readonly group: THREE.Group;
  readonly base: THREE.Mesh;
  readonly grass: THREE.Mesh;
  readonly stoneMaterial: THREE.MeshLambertMaterial;
  readonly grassMaterial: THREE.MeshLambertMaterial;
}

export class PlatformPool {
  readonly slots: PlatformSlot[] = [];
  private readonly stoneGeometries: THREE.BufferGeometry[] = [];
  private readonly grassGeometries: THREE.BufferGeometry[] = [];
  private readonly sample = createPathSample();
  private seeded = false;
  private lastPositionBeats = Number.NaN;
  private maxIndex = 0;

  constructor(
    scene: THREE.Scene,
    readonly capacity: number,
    private readonly density: number,
  ) {
    for (let index = 0; index < 4; index += 1) {
      this.stoneGeometries.push(createStoneGeometry(index * 37 + 5));
      this.grassGeometries.push(createGrassGeometry(index * 53 + 11));
    }

    for (let index = 0; index < capacity; index += 1) {
      const group = new THREE.Group();
      const stoneMaterial = new THREE.MeshLambertMaterial({
        color: PALETTE.stone[0],
        flatShading: true,
        transparent: true,
        opacity: 1,
      });
      const grassMaterial = new THREE.MeshLambertMaterial({
        color: PALETTE.grass[0],
        flatShading: true,
        transparent: true,
        opacity: 1,
      });
      const base = new THREE.Mesh(this.stoneGeometries[0], stoneMaterial);
      // 石台顶面压到草地顶面以下，草地顶面保持 y = 0，避免两片顶盖 z-fighting。
      base.position.y = -PLATFORM_HEIGHT / 2 - 0.07;
      base.castShadow = true;
      base.receiveShadow = true;
      const grass = new THREE.Mesh(this.grassGeometries[0], grassMaterial);
      grass.position.y = -0.085;
      grass.receiveShadow = true;
      group.add(base, grass);
      scene.add(group);
      this.slots.push({
        index: -999,
        x: 0,
        y: 0,
        z: 0,
        radius: 1.2,
        rotation: 0,
        sink: 0,
        impact: 0,
        fade: 1,
        decor: [],
        layoutIndex: -999,
        sinkVelocity: 0,
        group,
        base,
        grass,
        stoneMaterial,
        grassMaterial,
      });
    }
  }

  update(
    positionBeats: number,
    style: PathStyle,
    noise: NoisePreset,
    dt: number,
    spacing: number,
    fadeAt: (x: number, y: number, z: number, radius: number) => number,
    isOffscreen: (x: number, y: number, z: number, radius: number) => boolean,
  ): readonly PlatformSlot[] {
    if (
      !this.seeded
      || positionBeats < this.lastPositionBeats - 0.25
      || positionBeats - this.lastPositionBeats > 2.5
    ) {
      this.reseed(positionBeats);
    }

    const beat = Math.floor(positionBeats);
    for (const slot of this.slots) {
      let sample = samplePathInto(style, slot.index, this.sample, noise);
      let z = platformDepth(slot.index, positionBeats, spacing);

      // 只有平台完全离开可视区域后才复用槽位，避免在播放按钮上方等画面内部突然消失。
      if (
        slot.index < beat
        && isOffscreen(sample.x, sample.y - slot.sink, z, sample.radius * 1.2)
      ) {
        slot.index = ++this.maxIndex;
        slot.layoutIndex = -999;
        slot.sink = 0;
        slot.sinkVelocity = 0;
        slot.impact = 0;
        sample = samplePathInto(style, slot.index, this.sample, noise);
        z = platformDepth(slot.index, positionBeats, spacing);
      }

      slot.x = sample.x;
      slot.y = sample.y;
      slot.z = z;
      slot.radius = sample.radius;
      slot.rotation = sample.rotation;

      if (slot.layoutIndex !== slot.index) {
        slot.layoutIndex = slot.index;
        slot.decor = createDecorLayout(slot.index, sample.radius, this.density);
        const variant = ((slot.index % 4) + 4) % 4;
        slot.base.geometry = this.stoneGeometries[variant];
        slot.grass.geometry = this.grassGeometries[variant];
        slot.stoneMaterial.color.setHex(PALETTE.stone[((slot.index % 3) + 3) % 3]);
        slot.grassMaterial.color.setHex(PALETTE.grass[((slot.index % 3) + 3) % 3]);
        slot.base.scale.set(sample.radius, 1, sample.radius);
        slot.grass.scale.set(sample.radius, 1, sample.radius);
      }

      slot.sinkVelocity += (-slot.sink * 44 - slot.sinkVelocity * 9) * dt;
      slot.sink += slot.sinkVelocity * dt;
      if (slot.sink > 0.2) {
        slot.sink = 0.2;
        slot.sinkVelocity = Math.min(0, slot.sinkVelocity);
      }
      if (slot.sink < -0.05) {
        slot.sink = -0.05;
        slot.sinkVelocity = Math.max(0, slot.sinkVelocity);
      }
      slot.impact = Math.max(0, slot.impact - dt * 3.4);

      // 球身后/左侧的平台保持完全不透明，直接移出画面后再回收；
      // 只有前方平台在接近视口边缘时淡出。
      const edgeFade = slot.index <= beat
        ? 1
        : fadeAt(sample.x, sample.y - slot.sink, z, sample.radius * 1.1);
      slot.fade = Math.max(0, Math.min(1, edgeFade));

      slot.group.position.set(sample.x, sample.y - slot.sink, z);
      slot.group.rotation.y = sample.rotation;
      slot.group.visible = slot.fade > 0.02;
      slot.stoneMaterial.opacity = slot.fade;
      slot.grassMaterial.opacity = slot.fade;
      slot.stoneMaterial.depthWrite = slot.fade > 0.96;
      slot.grassMaterial.depthWrite = slot.fade > 0.96;
      slot.base.castShadow = slot.fade > 0.5;
    }
    this.lastPositionBeats = positionBeats;
    return this.slots;
  }

  private reseed(positionBeats: number): void {
    const startIndex = Math.floor(positionBeats) - 2;
    for (let index = 0; index < this.slots.length; index += 1) {
      const slot = this.slots[index];
      slot.index = startIndex + index;
      slot.layoutIndex = -999;
      slot.sink = 0;
      slot.sinkVelocity = 0;
      slot.impact = 0;
      slot.fade = 1;
    }
    this.maxIndex = startIndex + this.slots.length - 1;
    this.seeded = true;
    this.lastPositionBeats = positionBeats;
  }

  /** 触发某个绝对拍号平台的下沉与弹性反馈。 */
  land(index: number): PlatformSlot | null {
    const slot = this.get(index);
    if (slot) {
      slot.sinkVelocity += 0.95;
      slot.impact = 1;
    }
    return slot;
  }

  get(index: number): PlatformSlot | null {
    for (const slot of this.slots) {
      if (slot.index === index) return slot;
    }
    return null;
  }

  resetFeedback(): void {
    this.slots.forEach((slot) => {
      slot.sink = 0;
      slot.sinkVelocity = 0;
      slot.impact = 0;
    });
  }

  dispose(): void {
    this.stoneGeometries.forEach((geometry) => geometry.dispose());
    this.grassGeometries.forEach((geometry) => geometry.dispose());
    this.slots.forEach((slot) => {
      slot.stoneMaterial.dispose();
      slot.grassMaterial.dispose();
    });
  }
}
