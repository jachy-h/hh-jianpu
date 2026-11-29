import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ISLAND_MODELS, resolveIslandModel } from './islandModelData';
import type {
  IslandModelDefinition,
  IslandModelId,
  IslandModelResolver,
} from './islandModelData';
import flatData from './models/island_1step_flat.glb?inline';
import fourData from './models/island_4steps_ascending.glb?inline';
import threeAscendingData from './models/island_3steps_ascending_v1.glb?inline';
import threeSaddleData from './models/island_3steps_saddle.glb?inline';
import twoData from './models/island_2steps_low_high.glb?inline';

export interface IslandModelLibrary {
  readonly definitions: Record<IslandModelId, IslandModelDefinition>;
  readonly templates: Record<IslandModelId, THREE.Group>;
  readonly resolve: IslandModelResolver;
  dispose: () => void;
}

/** 把构建期内联的 GLB data URI 还原为 ArrayBuffer。 */
const decodeInlineGlb = (dataUrl: string): ArrayBuffer => {
  const comma = dataUrl.indexOf(',');
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
};

/**
 * 直接用 GLTFLoader.parse 解析包内 GLB。
 * 小工具容器不支持网页网络请求，loadAsync 内部会走 fetch / XHR，
 * 因此模型必须随包内联，不能按 URL 读取。
 */
const parseGlb = (loader: GLTFLoader, dataUrl: string): Promise<THREE.Group> =>
  new Promise((resolve, reject) => {
    loader.parse(
      decodeInlineGlb(dataUrl),
      '',
      (gltf) => resolve(gltf.scene),
      reject,
    );
  });

/**
 * 加载接入页面的 5 座岛（平岛 / 二级 / 三级两种 / 四级）。
 * GLB 只含岛体本身；半球光、材质和装饰都在运行时由场景负责。
 */
export const loadIslandModels = async (): Promise<IslandModelLibrary> => {
  const loader = new GLTFLoader();
  const entries: [IslandModelId, string][] = [
    ['flat', flatData],
    ['two', twoData],
    ['threeAscending', threeAscendingData],
    ['threeSaddle', threeSaddleData],
    ['four', fourData],
  ];
  const loaded = await Promise.all(
    entries.map(async ([id, data]) => {
      const template = await parseGlb(loader, data);
      template.name = `IslandTemplate_${id}`;
      template.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;
      });
      return [id, template] as const;
    }),
  );
  const templates = {} as Record<IslandModelId, THREE.Group>;
  for (const [id, template] of loaded) templates[id] = template;

  const dispose = (): void => {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    Object.keys(templates).forEach((id) => {
      templates[id as IslandModelId].traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        geometries.add(mesh.geometry);
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((material) => materials.add(material));
        } else {
          materials.add(mesh.material);
        }
      });
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
  };

  return {
    definitions: ISLAND_MODELS,
    templates,
    resolve: resolveIslandModel,
    dispose,
  };
};
