import type { ResultArtworkLayout, ResultArtworkPresentation } from './artwork';
import { GALLERY_SCRIM_STOPS, GALLERY_THEME, LEGACY_XIAO_THEME, type GradientStop, type PosterTheme } from './posterTheme';
import moonlitRoof from './moonlit-roof.webp';
import xiaoInk from './artworks/xiao-01-ink.webp';
import xiaoGongbi from './artworks/xiao-02-gongbi.webp';
import xiaoWatercolor from './artworks/xiao-03-watercolor.webp';
import xiaoAnime from './artworks/xiao-04-anime.webp';
import xiaoWoodblock from './artworks/xiao-05-woodblock.webp';
import xiaoImpasto from './artworks/xiao-06-impasto.webp';
import xiaoDunhuang from './artworks/xiao-07-dunhuang.webp';
import xiao09PastelImpression from './artworks/xiao-09-pastel-impression.webp';
// __ARTWORK_STUDIO_IMPORTS__

export interface XiaoArtwork {
  readonly id: string;
  readonly label: string;
  readonly source: string;
  readonly edgeColors: readonly [top: string, bottom: string];
  readonly theme?: PosterTheme;
  readonly scrim?: readonly GradientStop[];
  readonly layout?: ResultArtworkLayout;
  /** 生成该插画时实际使用的完整提示词；原始素材可缺省。 */
  readonly prompt?: string;
}

export const XIAO_ARTWORKS: readonly XiaoArtwork[] = [
  { id: 'xiao-01-ink', label: '水墨写意', source: xiaoInk, edgeColors: ['#b4a797', '#0f131b'], layout: 'gallery', prompt: '中国传统水墨写意插画，宣纸质感，浓淡墨色晕染，大片留白。月夜飞檐屋脊上，一位年轻古人侧身站立，长袍随风扬起，双手竖持一支细长竹箫，箫管竖直向下，吹口在顶端抵唇，闭眼吹奏；身后一轮淡黄色满月，远处朦胧山影与松枝，几点淡墨飞鸟。笔触洒脱、气韵生动，无文字、无水印、无边框。箫为竖吹，不是横笛。' },
  { id: 'xiao-02-gongbi', label: '青绿工笔', source: xiaoGongbi, edgeColors: ['#465642', '#0f1217'], layout: 'gallery', prompt: '中国传统青绿山水工笔重彩插画，精细金线勾勒，石青石绿与朱砂设色，绢本质感。月夜古建楼阁屋脊，一位年轻仕女侧身站立，衣袂飘逸，双手竖持细长竹箫，箫管竖直向下，顶端吹口抵唇，专注吹奏；远处层叠青绿山峦、祥云缭绕，一轮金色满月高悬。典雅华贵，细节精致，无文字、无水印、无边框。箫为竖吹，不是横笛。' },
  { id: 'xiao-03-watercolor', label: '治愈水彩', source: xiaoWatercolor, edgeColors: ['#506d9f', '#15161a'], layout: 'gallery', prompt: '清新治愈系水彩绘本插画，柔和透明水彩晕染，暖橘粉与雾蓝夜色，纸张纹理明显，笔触松弛可爱。傍晚屋顶，一位披着橙色围巾的年轻人坐在屋脊上，双腿轻晃，双手竖持一支细长竹箫，箫管竖直向下，吹口在顶端抵唇；天空中一轮圆圆的奶油色满月，远处小镇亮起暖黄灯火，几只小鸟飞过。温柔童话氛围，无文字、无水印、无边框。箫为竖吹，不是横笛。' },
  { id: 'xiao-04-anime', label: '日系动画', source: xiaoAnime, edgeColors: ['#42427b', '#080d18'], layout: 'gallery', prompt: '唯美日系动画电影风格插画，精致赛璐璐光影，通透的黄昏蓝紫天空与体积云，镜头光晕，细致背景美术。少女站在高处屋顶栏杆旁侧身而立，长发与裙摆随风飘扬，双手竖持一支细长竹箫，箫管竖直向下，吹口在顶端抵唇，闭眼吹奏；巨大的明月悬在云海之上，远处城市灯火点点。电影感构图，光影层次丰富，无文字、无水印、无边框。箫为竖吹，不是横笛。' },
  { id: 'xiao-05-woodblock', label: '套色木刻', source: xiaoWoodblock, edgeColors: ['#203d4d', '#0c0e15'], layout: 'gallery', prompt: '复古套色木刻版画风格海报，粗犷刀刻线条与色块套印质感，限色配色：靛蓝、朱红、米黄与墨黑，纸面肌理，装饰性云纹与几何化满月。中式飞檐屋脊上，一位人物剪影侧身站立，双手竖持细长竹箫，箫管竖直向下，吹口在顶端抵唇；远处山峦层叠，松枝横斜，一轮巨大圆月占据画面。强烈平面构成与版画肌理，无文字、无水印、无边框。箫为竖吹，不是横笛。' },
  { id: 'xiao-06-impasto', label: '厚涂油画', source: xiaoImpasto, edgeColors: ['#112a4a', '#0c1018'], layout: 'gallery', prompt: '厚涂数字油画插画，印象派笔触与丰富肌理，浓郁宝石蓝夜空与金色月光，色彩层次饱满。古风奇幻场景：一位身披暗红斗篷的年轻旅人站在残破石塔顶端，侧身吹奏一支细长的竖直竹箫，箫管向下，吹口抵在唇边；巨大金色满月贴近地平线，云海翻涌，远处悬浮山影与飞鸟，风起衣袂。史诗氛围，光影戏剧化，无文字、无水印、无边框。箫为竖吹，不是横笛。' },
  { id: 'xiao-07-dunhuang', label: '敦煌岩彩', source: xiaoDunhuang, edgeColors: ['#645136', '#0e1015'], layout: 'gallery', prompt: '敦煌壁画岩彩风格插画，矿物颜料质感，赭石、石青、石绿、朱砂与金箔点缀，斑驳壁画肌理。月夜古建筑高台上，一位带飘带的年轻伎乐天侧身而立，双手竖持细长竹箫，箫管竖直向下，吹口在顶端抵唇，闭眼吹奏；身后一轮金色满月与卷草流云纹样，飞天飘带随风舒展。庄严华美，装饰性强，无文字、无水印、无边框。箫为竖吹，不是横笛。' },
    { id: 'xiao-09-pastel-impression', label: '粉彩印象', source: xiao09PastelImpression, edgeColors: ['#8b8390', '#b48d8c'], layout: 'gallery', prompt: '西方印象派粉彩画风格插画，干性色粉在粗纹纸面轻轻擦揉，笔触松软颗粒可见，色彩透明柔和，蜜桃粉、雾紫、奶油黄与灰蓝交织，黄昏逆光晕染出毛茸茸的暖边，空气感强，明暗过渡朦胧，竖幅构图，氛围梦幻治愈、像一首轻柔的黄昏诗。\n月夜场景中竖吹竹箫，人物姿态自然，3:4 竖构图，无文字、无水印、无边框。箫为竖吹的长箫，不是横笛。' },
// __ARTWORK_STUDIO_ENTRIES__
  {
    id: 'xiao-08-moonlit-roof',
    label: '月下箫声',
    source: moonlitRoof,
    edgeColors: ['#a6a6be', '#d6d5dd'],
    theme: LEGACY_XIAO_THEME,
    scrim: [],
    layout: 'classic',
  },
];

let lastPickedIndex = -1;

export function getXiaoArtworkById(id: string): XiaoArtwork | undefined {
  return XIAO_ARTWORKS.find(artwork => artwork.id === id);
}

/** 随机选一张箫插画；同一页面会话内避免与上一次连续重复。 */
export function pickRandomXiaoArtwork(random: () => number = Math.random): XiaoArtwork {
  const count = XIAO_ARTWORKS.length;
  if (count === 0) throw new Error('至少需要一张箫插画');
  const value = random();
  const safe = Number.isFinite(value) ? Math.min(Math.max(value, 0), 0.999999) : 0;
  let index = Math.floor(safe * count);
  if (count > 1 && index === lastPickedIndex) index = (index + 1) % count;
  lastPickedIndex = index;
  return XIAO_ARTWORKS[index];
}

export function presentationForXiaoArtwork(artwork: XiaoArtwork): ResultArtworkPresentation {
  return {
    id: artwork.id,
    label: artwork.label,
    source: artwork.source,
    edgeColors: artwork.edgeColors,
    theme: artwork.theme ?? GALLERY_THEME,
    scrim: artwork.scrim ?? GALLERY_SCRIM_STOPS,
    layout: artwork.layout ?? 'gallery',
  };
}

export function resetXiaoArtworkRotationForTests(): void {
  lastPickedIndex = -1;
}
