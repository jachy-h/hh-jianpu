export async function loadPostcardImage(source: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = source;
  await image.decode();
  return image;
}

export function artworkToDataUrl(artwork: HTMLImageElement): string {
  const buffer = document.createElement('canvas');
  const scale = Math.min(195 / artwork.naturalWidth, 260 / artwork.naturalHeight);
  buffer.width = Math.max(1, Math.round(artwork.naturalWidth * scale));
  buffer.height = Math.max(1, Math.round(artwork.naturalHeight * scale));
  const context = buffer.getContext('2d');
  if (!context) throw new Error('无法创建明信片邮票');
  context.drawImage(artwork, 0, 0, buffer.width, buffer.height);
  return buffer.toDataURL('image/png');
}

/** 把明信片 SVG 内的邮票图片内联为 data URL，避免导出时外部图片丢失。 */
export async function inlinePostcardArtwork(svg: SVGSVGElement): Promise<{ source: string; artwork: HTMLImageElement; dataUrl: string }> {
  const stamp = svg.querySelector('image[data-postcard-artwork]');
  const source = stamp?.getAttribute('href');
  if (!stamp || !source) throw new Error('无法读取明信片插画');
  const artwork = await loadPostcardImage(source);
  const dataUrl = artworkToDataUrl(artwork);
  stamp.setAttribute('href', dataUrl);
  return { source, artwork, dataUrl };
}

export async function decodePostcardSvg(
  svg: SVGSVGElement,
  width: number,
  height: number,
): Promise<{ image: HTMLImageElement; dispose: () => void }> {
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, dispose: () => URL.revokeObjectURL(url) };
  } catch (cause) {
    URL.revokeObjectURL(url);
    throw cause;
  }
}
