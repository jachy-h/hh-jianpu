import type { BeatNote } from './types';
import flatManifest from './models/island_1step_flat.json';
import fourManifest from './models/island_4steps_ascending.json';
import threeAscendingManifest from './models/island_3steps_ascending_v1.json';
import threeSaddleManifest from './models/island_3steps_saddle.json';
import twoManifest from './models/island_2steps_low_high.json';

export type IslandModelId = 'flat' | 'two' | 'threeAscending' | 'threeSaddle' | 'four';

export interface IslandPad {
  /** 拍内第几个音符，从 0 开始。 */
  readonly note: number;
  /** 相对第一级落点的本地 X。 */
  readonly x: number;
  /** 相对第一级落点的本地 Z；负值表示前进方向。 */
  readonly z: number;
  /** 相对草沿平面的高度。 */
  readonly height: number;
}

export interface IslandModelDefinition {
  readonly id: IslandModelId;
  readonly beatNote: BeatNote;
  /** 每一级台阶的高度，从近到远（未乘模型缩放）。 */
  readonly profile: readonly number[];
  /** 归一化到第一级落点的台阶落点。 */
  readonly pads: readonly IslandPad[];
  /** GLB 需要平移的量，使第一级落点位于平台原点。 */
  readonly offset: readonly [number, number];
  /** 模型缩放：X / Y / Z。 */
  readonly scale: readonly [number, number, number];
  /** 从平台原点到模型最外缘的 XZ 半径，用于淡出与回收。 */
  readonly radius: number;
}

interface IslandManifest {
  readonly profile: number[];
  readonly bounds: {
    readonly min: [number, number, number];
    readonly max: [number, number, number];
  };
  readonly pads: readonly {
    readonly note: number;
    readonly height: number;
    readonly x: number;
    readonly z: number;
  }[];
}

export type IslandModelResolver = (
  beatIndex: number,
  beatNote: BeatNote,
) => IslandModelDefinition;

const toDefinition = (
  id: IslandModelId,
  beatNote: BeatNote,
  manifest: IslandManifest,
  scale: readonly [number, number, number],
): IslandModelDefinition => {
  const [scaleX, scaleY, scaleZ] = scale;
  const first = manifest.pads[0];
  const pads: IslandPad[] = manifest.pads.map((pad) => ({
    note: pad.note,
    x: (pad.x - first.x) * scaleX,
    z: (pad.z - first.z) * scaleZ,
    height: pad.height * scaleY,
  }));
  const offset: [number, number] = [-first.x * scaleX, -first.z * scaleZ];
  const [minX, , minZ] = manifest.bounds.min;
  const [maxX, , maxZ] = manifest.bounds.max;
  const radius =
    Math.max(
      Math.abs(minX * scaleX + offset[0]),
      Math.abs(maxX * scaleX + offset[0]),
      Math.abs(minZ * scaleZ + offset[1]),
      Math.abs(maxZ * scaleZ + offset[1]),
    ) + 0.12 * Math.max(scaleX, scaleZ);

  return {
    id,
    beatNote,
    profile: manifest.profile,
    pads,
    offset,
    scale,
    radius,
  };
};

/**
 * 接入场景的模型集合。
 * 2 级只用「低-高」；3 级在「低-高-更高」和「低-高-低」之间轮换；
 * 4 级用「逐级升高」；单音符拍使用平岛。
 */
export const ISLAND_MODELS: Record<IslandModelId, IslandModelDefinition> = {
  flat: toDefinition('flat', 1, flatManifest as unknown as IslandManifest, [
    1.15, 1.05, 1.15,
  ]),
  two: toDefinition('two', 2, twoManifest as unknown as IslandManifest, [
    1.25, 1.05, 1.25,
  ]),
  threeAscending: toDefinition(
    'threeAscending',
    3,
    threeAscendingManifest as unknown as IslandManifest,
    [1.3, 1.05, 1.35],
  ),
  threeSaddle: toDefinition(
    'threeSaddle',
    3,
    threeSaddleManifest as unknown as IslandManifest,
    [1.3, 1.05, 1.35],
  ),
  four: toDefinition('four', 4, fourManifest as unknown as IslandManifest, [
    1.35, 1.05, 1.55,
  ]),
};

export const resolveIslandModel: IslandModelResolver = (beatIndex, beatNote) => {
  if (beatNote === 2) return ISLAND_MODELS.two;
  if (beatNote === 4) return ISLAND_MODELS.four;
  if (beatNote === 3) {
    // 每三拍换一次「低-高-低」，避免高位台阶长期遮挡远端低台。
    const phase = ((beatIndex % 3) + 3) % 3;
    return phase === 2 ? ISLAND_MODELS.threeSaddle : ISLAND_MODELS.threeAscending;
  }
  return ISLAND_MODELS.flat;
};

export const padForNote = (
  model: IslandModelDefinition,
  noteIndex: number,
): IslandPad => {
  const index = Math.min(Math.max(0, noteIndex), model.pads.length - 1);
  return model.pads[index];
};
