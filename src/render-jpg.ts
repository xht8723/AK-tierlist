import brandIcon from './arknights-icon.jpg';
import newBadge from './new-badge-gold.png';
import { storyImage } from './catalog';
import { copy } from './locale';
import type { Language } from './locale';
import { categoryColors, tierInk, tierName } from './model';
import type { Category, Story } from './model';
import { captionGap, captionPadding, cardWidth as cellWidth, cardSpanWidth, cardX, jpgDimensions, layout, lines, shareColors, textStyle,
  tierContentWidth, tierContentX } from './share-layout';
import type { ShareCard, ShareCaption, ShareLayout } from './share-layout';

type Context = CanvasRenderingContext2D;
type Artwork = { image: HTMLImageElement; generated: boolean };

const { width, margin, gap, labelWidth } = layout;
const cardRadius = 10;
const badgeWidth = 66;
const badgeRotation = 24 * Math.PI / 180;
const canvasBudgets = [
  { edge: 32767, pixels: 16_000_000 },
  { edge: 4096, pixels: 8_000_000 },
  { edge: 2048, pixels: 4_000_000 },
];

function rect(ctx: Context, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function readImage(url: string, signal: AbortSignal): Promise<Artwork | null> {
  const src = new URL(url);
  if (signal.aborted || src.origin !== location.origin) return Promise.resolve(null);
  return new Promise(resolve => {
    const image = new Image();
    image.decoding = 'async';
    let done = false;

    function finish(useImage: boolean) {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      image.onload = null;
      image.onerror = null;
      if (!useImage) image.removeAttribute('src');
      resolve(useImage ? { image, generated: src.pathname.endsWith('.svg') } : null);
    }
    function cancel() { finish(false); }
    const timeout = window.setTimeout(cancel, 5000);
    signal.addEventListener('abort', cancel, { once: true });
    image.onerror = cancel;
    image.onload = () => finish(Boolean(image.naturalWidth && image.naturalHeight));
    image.src = src.href;
  });
}

async function readArtwork(story: Story, signal: AbortSignal) {
  const asset = await readImage(storyImage(story), signal);
  return asset || (story.cover && !signal.aborted ? readImage(storyImage(story, true), signal) : null);
}

function drawArtwork(ctx: Context, asset: Artwork | null, x: number, y: number, cardWidth: number, height: number,
  captionY: number, color: string) {
  const cardArtHeight = Math.round(cardWidth * 3 / 8);
  rect(ctx, shareColors.inset, x, y, cardWidth, cardArtHeight);
  if (asset) {
    const { image, generated } = asset;
    try {
      if (generated) {
        ctx.drawImage(image, image.naturalWidth * .41, 0, image.naturalWidth * .59, image.naturalHeight * .55,
          x + cardWidth * .42, y, cardWidth * .58, cardArtHeight);
      } else {
        const scale = Math.max(cardWidth / image.naturalWidth, height / image.naturalHeight);
        const w = cardWidth / scale;
        const h = height / scale;
        ctx.drawImage(image, (image.naturalWidth - w) / 2, (image.naturalHeight - h) / 2, w, h,
          x, y, cardWidth, height);
        const shadeStart = captionY - 30;
        const shadeHeight = y + height - shadeStart;
        const shade = ctx.createLinearGradient(x, shadeStart, x, y + height);
        shade.addColorStop(0, shareColors.shade + '00');
        shade.addColorStop(30 / shadeHeight, shareColors.shade + 'd1');
        shade.addColorStop(1, shareColors.shade + 'ed');
        ctx.fillStyle = shade;
        ctx.fillRect(x, shadeStart, cardWidth, shadeHeight);
      }
      return;
    } catch {
      // A source can decode incorrectly on one browser. Keep the localized caption below.
    }
  }
  ctx.strokeStyle = color + '70';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + cardWidth * .53, y + cardArtHeight - 1);
  ctx.lineTo(x + cardWidth * .68, y + 21);
  ctx.lineTo(x + cardWidth * .79, y + 46);
  ctx.lineTo(x + cardWidth * .88, y + 29);
  ctx.lineTo(x + cardWidth, y + cardArtHeight - 1);
  ctx.stroke();
}

function drawCard(ctx: Context, card: ShareCard, caption: ShareCaption, art: Artwork | null, x: number, y: number, rowHeight: number,
  { language, categories }: Pick<JpgOptions, 'language' | 'categories'>,
  badge: HTMLImageElement | undefined) {
  const { story, span } = card;
  const cardWidth = cardSpanWidth(span);
  const height = span * rowHeight + (span - 1) * gap;
  const category = categories.get(story.category);
  const color = categoryColors[story.category] ?? '#b4bbd1';
  const markedNew = span === 2;
  const captionY = y + height - caption.height;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, cardWidth, height, cardRadius);
  ctx.clip();
  rect(ctx, shareColors.surface, x, y, cardWidth, height);
  drawArtwork(ctx, art, x, y, cardWidth, height, captionY, color);
  textStyle(ctx, color, 18, 650);
  const categoryWidth = cardWidth - 2 * captionPadding - (markedNew && badge ? 48 : 0);
  const categoryLabel = lines(ctx, category?.title[language] ?? story.category, categoryWidth, 1)[0] ?? '';
  ctx.beginPath();
  ctx.roundRect(x + 6, y + 6, ctx.measureText(categoryLabel).width + 14, 27, 6);
  ctx.fillStyle = '#151d1be8';
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(categoryLabel, x + 13, y + 11);
  let textY = captionY + captionPadding;
  for (const { color, size, weight, lineHeight, wrapped } of caption.blocks) {
    textStyle(ctx, color, size, weight);
    for (const line of wrapped) {
      ctx.fillText(line, x + captionPadding, textY);
      textY += lineHeight;
    }
    textY += captionGap;
  }
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + .5, y + .5, cardWidth - 1, height - 1, cardRadius);
  if (markedNew) {
    ctx.strokeStyle = '#ffbf42a0';
    ctx.lineWidth = 4;
    ctx.shadowColor = '#ffa33be8';
    ctx.shadowBlur = 16 * ctx.getTransform().a;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
  ctx.strokeStyle = markedNew ? '#ffda81' : shareColors.line;
  ctx.lineWidth = markedNew ? 2 : 1;
  ctx.stroke();
  ctx.restore();
  if (markedNew && badge) {
    const badgeHeight = badgeWidth * badge.naturalHeight / badge.naturalWidth;
    ctx.save();
    ctx.translate(x + cardWidth - 3 - badgeWidth * .2, y + badgeHeight * .14);
    ctx.rotate(badgeRotation);
    ctx.drawImage(badge, -badgeWidth / 2, -badgeHeight / 2, badgeWidth, badgeHeight);
    ctx.restore();
  }
}

type JpgOptions = {
  board: ShareLayout; language: Language;
  captions: ReadonlyMap<string, ShareCaption>; categories: ReadonlyMap<string, Category>;
};

function canvasContext(canvas: HTMLCanvasElement) {
  try {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return null;
    // Some browsers return a context for an unsupported canvas size but draw nothing.
    const x = canvas.width - 1;
    const y = canvas.height - 1;
    rect(ctx, '#fff', x, y, 1, 1);
    return ctx.getImageData(x, y, 1, 1).data[0] === 255 ? ctx : null;
  } catch {
    return null;
  }
}

async function drawBoard(ctx: Context, options: JpgOptions, signal: AbortSignal) {
  const { board, language } = options;
  const t = copy[language];
  rect(ctx, shareColors.background, 0, 0, width, board.height);
  const hasNew = board.groups.some(group =>
    group.rows.some(row => row.cards.some(card => card.span === 2)));
  const [icon, badge] = await Promise.all([
    readImage(new URL(brandIcon, document.baseURI).href, signal),
    hasNew ? readImage(new URL(newBadge, document.baseURI).href, signal) : null,
  ]);
  signal.throwIfAborted();

  const iconSize = 46;
  if (icon) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(margin, 22, iconSize, iconSize, 10);
    ctx.clip();
    ctx.drawImage(icon.image, margin, 22, iconSize, iconSize);
    ctx.restore();
  }
  textStyle(ctx, shareColors.heading, 29, 700);
  ctx.fillText(t.site, margin + (icon ? iconSize + 12 : 0), 30);
  rect(ctx, shareColors.headerLine, margin, 83, width - 2 * margin, 1);

  for (const group of board.groups) {
    ctx.beginPath();
    ctx.roundRect(margin, group.y, labelWidth, group.height, cardRadius);
    ctx.fillStyle = group.tier.color;
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(tierContentX, group.y, tierContentWidth, group.height, cardRadius);
    ctx.fillStyle = shareColors.tierSurface;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = shareColors.tierLine;
    ctx.stroke();
    const label = tierName(group.tier, language);
    const ink = tierInk(group.tier.color);
    const size = label.length <= 3 ? 42 : label.length <= 18 ? 25 : 19;
    textStyle(ctx, ink, size, 750, 'center');
    const names = lines(ctx, label, labelWidth - 18, Math.min(4, Math.floor((group.height - 12) / (size + 2))));
    const center = group.y + (group.height - names.length * (size + 2)) / 2;
    names.forEach((line, i) => ctx.fillText(line, margin + labelWidth / 2, center + i * (size + 2)));

    for (const row of group.rows) {
      if (!row.cards.length) continue;
      signal.throwIfAborted();
      const artwork = await Promise.all(row.cards.map(({ story }) => readArtwork(story, signal)));
      signal.throwIfAborted();
      row.cards.forEach((card, i) => {
        const caption = options.captions.get(card.story.id)!;
        drawCard(ctx, card, caption, artwork[i], cardX + card.column * (cellWidth + gap),
          row.y, row.height, options, badge?.image);
      });
    }
  }
}

export async function renderJpg(options: JpgOptions, signal: AbortSignal) {
  const { height } = options.board;
  let attempted = '';
  for (const { edge, pixels } of canvasBudgets) {
    signal.throwIfAborted();
    const dimensions = jpgDimensions(height, edge, pixels);
    const key = `${dimensions.width}x${dimensions.height}`;
    if (key === attempted) continue;
    attempted = key;
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    try {
      const ctx = canvasContext(canvas);
      if (!ctx) continue;
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      await drawBoard(ctx, options, signal);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .89));
      signal.throwIfAborted();
      if (blob?.type === 'image/jpeg') return blob;
    } finally {
      // Release the backing store before attempting a smaller export.
      canvas.width = 1;
      canvas.height = 1;
    }
  }
  throw new Error('JPEG encoding failed');
}
