import * as THREE from 'three';
import { PALETTE } from './palette';
import { noteCountForBeat } from './notes';
import { createPathSample, platformDepth, samplePathInto } from './path';
import { createDecorLayout, createSteppedDecorLayout } from './decor';
import type { DecorItem } from './decor';
import { isAccentBeat } from './types';
import type { BeatNote, NoisePreset, PathStyle } from './types';
import type { IslandModelDefinition, IslandModelId } from './islandModelData';
import type { IslandModelLibrary } from './islandModels';

type MaterialRole = 'grass' | 'stone' | 'dirt';

export interface PlatformSlot {
  index: number;
  /** 这一拍被分成几个音符（1–4），决定使用哪座台阶岛。 */
  beatNote: BeatNote;
  modelId: IslandModelId | null;
  x: number;
  y: number;
  z: number;
  radius: number;
  rotation: number;
  sink: number;
  impact: number;
  fade: number;
  /** 是否位于用户标记的重拍上；重拍平台使用暖色地面。 */
  accent: boolean;
  decor: DecorItem[];
  layoutIndex: number;
  sinkVelocity: number;
  readonly group: THREE.Group;
  modelGroup: THREE.Group | null;
  readonly meshes: THREE.Mesh[];
  readonly materials: Record<MaterialRole, THREE.MeshLambertMaterial>;
}

const roleForMaterial = (material: THREE.Material | THREE.Material[]): MaterialRole => {
  const name = Array.isArray(material)
    ? material.map((item) => item.name).join(' ')
    : material.name;
  if (name.includes('Grass')) return 'grass';
  if (name.includes('Dirt')) return 'dirt';
  return 'stone';
};

export class PlatformPool {
  readonly slots: PlatformSlot[] = [];
  private readonly sample = createPathSample();
  private seeded = false;
  private lastPositionBeats = Number.NaN;
  private maxIndex = 0;
  private beatsPerBar = 4;
  private accentBeats: readonly number[] = [0];

  constructor(
    scene: THREE.Scene,
    readonly capacity: number,
    private readonly density: number,
    private readonly models: IslandModelLibrary,
  ) {
    for (let index = 0; index < capacity; index += 1) {
      const group = new THREE.Group();
      group.visible = false;
      scene.add(group);
      const materials: Record<MaterialRole, THREE.MeshLambertMaterial> = {
        grass: new THREE.MeshLambertMaterial({
          color: PALETTE.grass[0],
          flatShading: true,
          transparent: true,
          opacity: 1,
        }),
        stone: new THREE.MeshLambertMaterial({
          color: PALETTE.stone[0],
          flatShading: true,
          transparent: true,
          opacity: 1,
        }),
        dirt: new THREE.MeshLambertMaterial({
          color: PALETTE.dirt[0],
          flatShading: true,
          transparent: true,
          opacity: 1,
        }),
      };
      this.slots.push({
        index: -999,
        beatNote: 1,
        modelId: null,
        x: 0,
        y: 0,
        z: 0,
        radius: 1.6,
        rotation: 0,
        sink: 0,
        impact: 0,
        fade: 1,
        accent: false,
        decor: [],
        layoutIndex: -999,
        sinkVelocity: 0,
        group,
        modelGroup: null,
        meshes: [],
        materials,
      });
    }
  }

  /** 更新重拍配置；声音重音与平台暖色地面共用这一份设置。 */
  setAccentPattern(beatsPerBar: number, accentBeats: readonly number[]): void {
    this.beatsPerBar = beatsPerBar;
    this.accentBeats = accentBeats;
  }

  update(
    positionBeats: number,
    style: PathStyle,
    noise: NoisePreset,
    dt: number,
    spacing: number,
    beatNotes: readonly BeatNote[],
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
      let z = platformDepth(slot.index, spacing);
      let beatNote = noteCountForBeat(slot.index, this.beatsPerBar, beatNotes);
      let definition = this.models.resolve(slot.index, beatNote);

      // 只有平台完全离开可视区域后才复用槽位，避免在画面内部突然消失。
      if (
        slot.index < beat
        && isOffscreen(sample.x, sample.y - slot.sink, z, definition.radius * 1.1)
      ) {
        slot.index = ++this.maxIndex;
        slot.layoutIndex = -999;
        slot.sink = 0;
        slot.sinkVelocity = 0;
        slot.impact = 0;
        sample = samplePathInto(style, slot.index, this.sample, noise);
        z = platformDepth(slot.index, spacing);
        beatNote = noteCountForBeat(slot.index, this.beatsPerBar, beatNotes);
        definition = this.models.resolve(slot.index, beatNote);
      }

      const layoutChanged =
        slot.layoutIndex !== slot.index
        || slot.beatNote !== beatNote
        || slot.modelId !== definition.id;

      if (layoutChanged) {
        slot.layoutIndex = slot.index;
        slot.beatNote = beatNote;
        this.applyModel(slot, definition);
        // 台阶只在最低一级/草沿附近放装饰；平岛沿用原来的整面布局。
        slot.decor = beatNote === 1
          ? createDecorLayout(slot.index, 1.15, this.density, 0.9, 0, 0)
          : createSteppedDecorLayout(slot.index, this.density, 0.95);
      }

      slot.x = sample.x;
      slot.y = sample.y;
      slot.z = z;
      slot.radius = definition.radius;
      slot.rotation = beatNote > 1 ? 0 : sample.rotation;

      // 重拍位置随用户标记变化，颜色需要在此处重新判定。
      const accent = isAccentBeat(slot.index, this.beatsPerBar, this.accentBeats);
      if (layoutChanged || slot.accent !== accent) {
        slot.accent = accent;
        this.applyAccent(slot);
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

      // 球身后的平台保持完全不透明，直接移出画面后再回收；
      // 前方平台用整座岛的包围半径判断显隐。
      const edgeFade = slot.index > beat
        ? fadeAt(sample.x, sample.y - slot.sink, z, definition.radius)
        : 1;
      slot.fade = Math.max(0, Math.min(1, edgeFade));

      slot.group.position.set(sample.x, sample.y - slot.sink, z);
      slot.group.rotation.y = slot.rotation;
      slot.group.visible = slot.fade > 0.02;

      const depthWrite = slot.fade > 0.96;
      slot.materials.grass.opacity = slot.fade;
      slot.materials.stone.opacity = slot.fade;
      slot.materials.dirt.opacity = slot.fade;
      slot.materials.grass.depthWrite = depthWrite;
      slot.materials.stone.depthWrite = depthWrite;
      slot.materials.dirt.depthWrite = depthWrite;
      for (const mesh of slot.meshes) {
        mesh.castShadow = slot.fade > 0.5;
      }
    }
    this.lastPositionBeats = positionBeats;
    return this.slots;
  }

  private applyModel(slot: PlatformSlot, definition: IslandModelDefinition): void {
    if (slot.modelId === definition.id && slot.modelGroup) return;
    if (slot.modelGroup) {
      slot.group.remove(slot.modelGroup);
      slot.modelGroup = null;
    }
    slot.meshes.length = 0;

    const template = this.models.templates[definition.id];
    const clone = template.clone(true);
    clone.scale.set(definition.scale[0], definition.scale[1], definition.scale[2]);
    clone.position.set(definition.offset[0], 0, definition.offset[1]);
    clone.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((material) => slot.materials[roleForMaterial(material)]);
      } else {
        mesh.material = slot.materials[roleForMaterial(mesh.material)];
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      slot.meshes.push(mesh);
    });
    slot.group.add(clone);
    slot.modelGroup = clone;
    slot.modelId = definition.id;
  }

  private applyAccent(slot: PlatformSlot): void {
    const colorIndex = ((slot.index % 3) + 3) % 3;
    slot.materials.grass.color.setHex(
      (slot.accent ? PALETTE.accentGrass : PALETTE.grass)[colorIndex],
    );
    slot.materials.stone.color.setHex(
      (slot.accent ? PALETTE.accentStone : PALETTE.stone)[colorIndex],
    );
    slot.materials.dirt.color.setHex(
      (slot.accent ? PALETTE.accentStone : PALETTE.dirt)[colorIndex],
    );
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

  /** 触发某个绝对拍号平台的下沉与弹性反馈；细分音符用更轻的冲量。 */
  land(index: number, strength = 1): PlatformSlot | null {
    const slot = this.get(index);
    if (slot) {
      slot.sinkVelocity += 0.95 * strength;
      slot.impact = Math.max(slot.impact, strength);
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

  /** 回到初始状态：清空反馈并让下一次 update 从当前位置重新播种。 */
  reset(): void {
    this.seeded = false;
    this.lastPositionBeats = Number.NaN;
    this.maxIndex = 0;
    this.resetFeedback();
  }

  dispose(): void {
    this.slots.forEach((slot) => {
      slot.materials.grass.dispose();
      slot.materials.stone.dispose();
      slot.materials.dirt.dispose();
    });
  }
}
