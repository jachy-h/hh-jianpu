import { DEFAULT_POSTCARD_GEOMETRY, getArtworkPlacement, POSTCARD_EXPORT_SCALE, type PostcardGeometry } from './postcardGeometry';
import { resultCanvasToBlob } from './exportMoonlitResult';
import {
  decodePostcardSvg, inlinePostcardArtwork, loadPostcardImage,
} from '../../Postcard/postcardExport';

function drawPostcardPoster(
  context: CanvasRenderingContext2D,
  poster: HTMLCanvasElement,
  artwork: HTMLImageElement | null,
  width: number,
  height: number,
  edgeColors: readonly [top: string, bottom: string],
) {
  const placement = getArtworkPlacement(poster.width, poster.height, width, height, 'contain');
  const margin = placement.y;
  if (!artwork || margin < 1) {
    const background = context.createLinearGradient(0, 0, 0, height);
    background.addColorStop(0, edgeColors[0]);
    background.addColorStop(1, edgeColors[1]);
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    context.drawImage(poster, placement.x, placement.y, placement.width, placement.height);
    return;
  }
  const strip = margin * artwork.naturalWidth / width;

  // 向外延续原插画的上下边缘，成绩文字仍按原比例单独绘制。
  context.save();
  context.scale(1, -1);
  context.drawImage(artwork, 0, 0, artwork.naturalWidth, strip, 0, -margin, width, margin);
  context.drawImage(artwork, 0, artwork.naturalHeight - strip, artwork.naturalWidth, strip, 0, -height, width, margin);
  context.restore();

  const top = context.createLinearGradient(0, 0, 0, margin);
  top.addColorStop(0, edgeColors[0]);
  top.addColorStop(1, `${edgeColors[0]}00`);
  context.fillStyle = top;
  context.fillRect(0, 0, width, margin);

  const bottom = context.createLinearGradient(0, height - margin, 0, height);
  bottom.addColorStop(0, `${edgeColors[1]}00`);
  bottom.addColorStop(1, edgeColors[1]);
  context.fillStyle = bottom;
  context.fillRect(0, height - margin, width, margin);

  context.drawImage(poster, placement.x, placement.y, placement.width, placement.height);
}

interface PostcardImageOptions {
  readonly geometry?: PostcardGeometry;
  /** 自定义图片与邮票可能不同。关闭延展时使用底色衔接。 */
  readonly extendArtwork?: boolean;
  readonly posterArtwork?: string;
}

export async function exportPostcardResult(
  source: SVGSVGElement,
  renderPoster: () => Promise<HTMLCanvasElement>,
  edgeColors: readonly [top: string, bottom: string],
  { geometry = DEFAULT_POSTCARD_GEOMETRY, extendArtwork = true, posterArtwork }: PostcardImageOptions = {},
) {
  const paper = geometry.paper;
  if (!paper) throw new Error('无法读取明信片尺寸');
  const svg = source.cloneNode(true);
  if (!(svg instanceof SVGSVGElement)) throw new Error('无法读取明信片');
  const [poster, stamp] = await Promise.all([renderPoster(), inlinePostcardArtwork(svg)]);
  const artwork = extendArtwork
    ? posterArtwork && posterArtwork !== stamp.source ? await loadPostcardImage(posterArtwork) : stamp.artwork
    : null;

  const pixels = (size: number) => size * POSTCARD_EXPORT_SCALE;
  const width = pixels(paper.width);
  const height = pixels(paper.height);
  const decoded = await decodePostcardSvg(svg, width, height);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = pixels(geometry.width);
    canvas.height = pixels(geometry.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法创建明信片绘图区域');
    context.save();
    context.translate(pixels(geometry.poster.x), pixels(geometry.poster.y));
    drawPostcardPoster(context, poster, artwork, pixels(geometry.poster.width), pixels(geometry.poster.height), edgeColors);
    context.restore();
    context.drawImage(decoded.image, pixels(paper.x), pixels(paper.y));
    return await resultCanvasToBlob(canvas);
  } finally {
    decoded.dispose();
  }
}
