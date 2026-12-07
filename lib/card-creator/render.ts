import { assets, cardTemplate, typeText, formattedTypeText, fieldText, layoutFields, animeParts, graphics, grandmasterAsset, isAnime, isFullArt, isGrandmaster, limitedText, labels, rect, template, validateCard, type Asset, type Card, type Field, type Issues } from './model';
import { coverCrop, wrapText } from './layout';
import { fontStyle, type CardFonts } from './fonts';
import { drawAnime, animeArtBox } from './anime';

const GRANDMASTER_LAYERS = ['artbox', 'textbox', 'border'] as const;
/** Where the text box sits on every TCG frame, and how much of the frame's own box covers full art. */
const TEXTBOX = [46, 876, 766, 1123] as const;
const TEXTBOX_EDGE = 10;
const TEXTBOX_OPACITY = 0.72;
const GRANDMASTER_TEXTBOX_OPACITY = 0.58;
const GOLD = '#f2c94c';
const CREDIT_HORIZONTAL_SCALE = 0.93;
/** Most rows of card text; longer text shrinks until it fits within them. */
const MAX_TEXT_ROWS = 7;
/** From this many rows the text is small, so it is thickened with an outline this wide (fraction of the font size).
 * The card text fonts have no semibold face. */
const HEAVY_TEXT_ROWS = 6;
const HEAVY_TEXT_STROKE = 0.022;

export type Images = Record<string, HTMLImageElement>;

// Layers are loaded on demand: a card only downloads the graphics it draws, not every template's.
const assetsByUrl = new Map(Object.values(assets).map(asset => [asset.url, asset] as const));
const graphicCache = new Map<string, Promise<HTMLImageElement>>();

function loadGraphic(asset: Asset): Promise<HTMLImageElement> {
  let pending = graphicCache.get(asset.url);
  if (!pending) {
    pending = (async () => {
      const image = new Image();
      image.src = asset.url;
      try { await image.decode(); } catch { throw new Error('Card graphics could not load. Reload to try again.'); }
      const [l, t, r, b] = rect(asset.bounds);
      if (image.naturalWidth !== r-l || image.naturalHeight !== b-t) throw new Error('Card graphic dimensions do not match the template.');
      return image;
    })();
    // Failed loads are not cached, so "retry" really retries.
    pending.catch(() => { if (graphicCache.get(asset.url) === pending) graphicCache.delete(asset.url); });
    graphicCache.set(asset.url, pending);
  }
  return pending;
}

/** URLs of every layer needed to preview or export `card`: the drawn graphics plus the print border. */
export function requiredGraphicUrls(card: Card): string[] {
  const errors = validateCard(card);
  const anime = animeParts(card);
  const urls = anime
    ? [anime.frame, anime.symbol, anime.star, ...anime.markers.map(marker => marker.asset)].flatMap(asset => asset ? [asset.url] : [])
    : graphics({ ...card, level: errors.level ? 1 : card.level }).map(asset => asset.url);
  // The anime frame is the whole card, so only TCG cards need the separate outer border graphic.
  const borderId = template.fixed.find(item => item.role === 'border')?.layer_id;
  const border = borderId ? assets[borderId] : undefined;
  if (border && !anime) urls.push(border.url);
  if (isGrandmaster(card)) urls.push(...GRANDMASTER_LAYERS.map(name => grandmasterAsset(name).url));
  return [...new Set(urls)];
}

export async function loadGraphics(urls: readonly string[]): Promise<Images> {
  const pairs = await Promise.all(urls.map(async url => {
    const asset = assetsByUrl.get(url);
    if (!asset) throw new Error('Unknown card graphic requested.');
    return [url, await loadGraphic(asset)] as const;
  }));
  return Object.fromEntries(pairs);
}

function drawText(ctx: CanvasRenderingContext2D, field: Field, raw: string, fonts: CardFonts, color: string, selected: ReturnType<typeof cardTemplate>): boolean {
  if (!raw) return true;
  const text = field.id==='monster_type'&&selected.category ? raw : fieldText(field.id, raw);
  if (!text) return true;
  const [left, top, right, bottom] = field.bounds;
  const width = right-left, height = bottom-top;
  const multiline = field.id === 'lore';
  const style = fontStyle(field.id,fonts,selected.description);
  const maxSize = field.id === 'name' ? (fonts.name ? 86 : 54) : multiline ? selected.maxSize : field.id === 'monster_type' ? (selected.typeMaxSize ?? 31)
    : field.id === 'attack' || field.id === 'defense' ? (fonts.name ? 42 : 34) : field.id === 'credit' ? 22 : 26;
  // A card name never gets shorter: it keeps one size and is only squeezed horizontally.
  const minSize = field.id === 'name' || field.id === 'credit' ? maxSize : multiline ? 12 : 16;
  for (let size = maxSize; size >= minSize; size--) {
    ctx.font = `${style.prefix}${size}px ${style.family}`;
    if (field.id === 'monster_type') {
      // PSD 1T: initial 48.54531, remaining capitals 40.96011, brackets 45.51123.
      let initial = true;
      const runs = Array.from(text).map(char => {
        const letter = /[A-Za-z]/.test(char);
        const scale = letter ? (initial ? 1 : 40.96011/48.54531) : /[\[\]]/.test(char) ? 45.51123/48.54531 : 1;
        initial = !letter;
        ctx.font = `${style.prefix}${size*scale}px ${style.family}`;
        return {char, scale, metric:ctx.measureText(char)};
      });
      const advance = runs.reduce((sum,run)=>sum+run.metric.width,0);
      const ascent = Math.max(...runs.map(run=>run.metric.actualBoundingBoxAscent));
      const descent = Math.max(...runs.map(run=>run.metric.actualBoundingBoxDescent));
      if (advance > width || ascent+descent > height) continue;
      let x=field.align==='right' ? right-advance : left;
      const baseline=top+(height-ascent-descent)/2+ascent;
      ctx.fillStyle=color;ctx.textAlign='left';ctx.textBaseline='alphabetic';
      for(const run of runs){ctx.font=`${style.prefix}${size*run.scale}px ${style.family}`;ctx.fillText(run.char,x,baseline+(/[A-Za-z]/.test(run.char)?2:0));x+=run.metric.width;}
      return true;
    }
    if (field.id === 'edition' && /^1st\b/i.test(text)) {
      const parts = ['1', 'st', text.slice(3)];
      const runs = parts.map((part, index) => {
        const runSize = index === 1 ? size * 0.62 : size;
        ctx.font = `${style.prefix}${runSize}px ${style.family}`;
        return { text: part, size: runSize, rise: index === 1 ? size * 0.32 : 0, metric: ctx.measureText(part) };
      });
      const advance = runs.reduce((sum, run) => sum + run.metric.width, 0);
      const ascent = Math.max(...runs.map(run => run.metric.actualBoundingBoxAscent + run.rise));
      const descent = Math.max(...runs.map(run => run.metric.actualBoundingBoxDescent - run.rise));
      if (advance > width || ascent + descent > height) continue;
      let x = left;
      const baseline = top + (height - ascent - descent)/2 + ascent;
      ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      for (const run of runs) {
        ctx.font = `${style.prefix}${run.size}px ${style.family}`;
        ctx.fillText(run.text, x, baseline - run.rise); x += run.metric.width;
      }
      return true;
    }
    const measure = (s: string) => {
      const metric = ctx.measureText(s);
      return Math.max(metric.width, metric.actualBoundingBoxLeft + metric.actualBoundingBoxRight);
    };
    // Match the PSD's near-98% horizontal scale and justified paragraph setting.
    // The credit line is condensed horizontally to resemble the printed card, and further when it is long.
    // Long names are condensed horizontally and keep their full height.
    const nameScale = field.id === 'name' ? Math.min(1, width / Math.max(1, measure(text.replace(/\s+/g, ' ')))) : 1;
    const squeeze = () => Math.min(CREDIT_HORIZONTAL_SCALE, width / Math.max(1, measure(text.replace(/[\r\n]+/g, ' '))));
    const textScale = multiline ? selected.horizontalScale : field.id === 'credit' ? squeeze() : nameScale;
    const lineWidth = width/textScale;
    let lines: string[];
    const paragraphEnds: number[] = [];
    try {
      if(multiline){lines=[];for(const paragraph of text.replace(/\r\n?/g,'\n').split('\n')){lines.push(...wrapText(paragraph,lineWidth,measure));paragraphEnds.push(lines.length-1);}}
      else lines=[text.replace(/[\r\n]+/g, ' ')];
    }
    catch { continue; }
    // The name is placed from a fixed capital so its size and baseline do not depend on its letters.
    const sample = ctx.measureText(multiline ? 'Mg' : field.id === 'name' || field.id === 'credit' ? 'H' : text);
    const ascent = Math.max(sample.actualBoundingBoxAscent, ...lines.map(s => ctx.measureText(s).actualBoundingBoxAscent));
    const descent = Math.max(sample.actualBoundingBoxDescent, ...lines.map(s => ctx.measureText(s).actualBoundingBoxDescent));
    const advance = Math.max(size * (multiline ? selected.lineHeight : 1.15), ascent + descent + 1);
    const used = ascent + descent + (lines.length-1)*advance;
    if (multiline && lines.length > MAX_TEXT_ROWS) continue;
    // The 0.5 px allowance absorbs rounding when a name is squeezed to exactly the full width.
    if ((field.id !== 'name' && field.id !== 'credit' && used > height) || lines.some(s => measure(s) > lineWidth + 0.5)) continue;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const heavy = multiline && lines.length >= HEAVY_TEXT_ROWS;
    if (heavy) { ctx.strokeStyle = color; ctx.lineWidth = size * HEAVY_TEXT_STROKE; ctx.lineJoin = 'round'; }
    const paint = (s: string, px: number, py: number) => { ctx.fillText(s,px,py); if (heavy) ctx.strokeText(s,px,py); };
    lines.forEach((line, index) => {
      const metric = ctx.measureText(line);
      const x = field.align === 'right' ? right - Math.max(metric.width, metric.actualBoundingBoxRight) : left + Math.max(0, metric.actualBoundingBoxLeft);
      const y=top + ascent + (multiline ? 0 : (height-used)/2) + index * advance;
      if(multiline){
        ctx.save();ctx.translate(left,y);ctx.scale(textScale,1);
        const words=line.split(' ');
        if(!paragraphEnds.includes(index) && words.length>1){
          const space=(lineWidth-words.reduce((sum,word)=>sum+ctx.measureText(word).width,0))/(words.length-1);
          let offset=0;for(const word of words){paint(word,offset,0);offset+=ctx.measureText(word).width+space;}
        }else paint(line,Math.max(0,metric.actualBoundingBoxLeft),0);
        ctx.restore();
      }else if(textScale!==1){
        ctx.save();ctx.scale(textScale,1);
        ctx.fillText(line,field.align === 'right' ? right/textScale - Math.max(metric.width, metric.actualBoundingBoxRight) : x/textScale,y);
        ctx.restore();
      }else ctx.fillText(line,x,y);
    });
    return true;
  }
  return false;
}

function drawAsset(ctx: CanvasRenderingContext2D, asset: Asset, images: Images): void {
  const image = images[asset.url];
  if (!image) throw new Error('A card graphic is missing.');
  const [x,y,r,b] = rect(asset.bounds);
  ctx.drawImage(image,x,y,r-x,b-y);
}

/** Everything between the frame and the symbols on full-art cards: background colour, art, text box and Grand Master border. */
function drawFullArt(ctx: CanvasRenderingContext2D, card: Card, images: Images, frame: HTMLImageElement, frameBounds: Asset['bounds'], artwork: ImageBitmap | null, errors: Issues, layer?: CardLayer): void {
  const grandmaster = isGrandmaster(card);
  const { width, height } = template;
  const [left, top, right, bottom] = rect(template.artwork);
  ctx.save();
  if (layer !== 'over') {
    ctx.fillStyle = errors.artBackground ? '#e8e1d4' : card.artBackground;
    ctx.fillRect(left,top,right-left,bottom-top);
    if (grandmaster) drawAsset(ctx, grandmasterAsset('artbox'), images);
  }
  if (layer === 'under') { ctx.restore(); return; }
  if (layer === 'over') {
    // The caller paints its own artwork underneath.
  } else if (artwork) {
    const crop = errors.artwork ? coverCrop(artwork.width,artwork.height,width,height)
      : coverCrop(artwork.width,artwork.height,width,height,card.artX,card.artY,card.artZoom);
    ctx.drawImage(artwork,...crop,0,0,width,height);
  } else {
    ctx.fillStyle = '#70675b'; ctx.font = '26px Georgia, serif'; ctx.textAlign='center';
    ctx.fillText('Your artwork', (left+right)/2, (top+bottom)/2);
  }
  // The frame's own text box, see-through so the art shows faintly beneath the text.
  const [x,y,r,b] = TEXTBOX;
  const [frameX, frameY] = rect(frameBounds);
  // The rainbow border is thinner than the frame's, so its panel reaches closer to the outside.
  const edge = grandmaster ? 4 : TEXTBOX_EDGE;
  const patch = (px: number, py: number, w: number, h: number) => ctx.drawImage(frame,px-frameX,py-frameY,w,h,px,py,w,h);
  ctx.globalAlpha = grandmaster ? GRANDMASTER_TEXTBOX_OPACITY : TEXTBOX_OPACITY;
  patch(x+edge, y+edge, r-x-2*edge, b-y-2*edge);
  ctx.globalAlpha = 1;
  if (grandmaster) {
    drawAsset(ctx, grandmasterAsset('textbox'), images);
    drawAsset(ctx, grandmasterAsset('border'), images);
  } else {
    patch(x, y, r-x, edge); patch(x, b-edge, r-x, edge);
    patch(x, y+edge, edge, b-y-2*edge); patch(r-edge, y+edge, edge, b-y-2*edge);
  }
  ctx.restore();
}

/** The window the uploaded artwork is fitted to, in template pixels. Full-art cards fit it to the whole card. */
export function artworkBox(card: Card): { x: number; y: number; width: number; height: number } {
  if (animeParts(card)) {
    const [x,y,width,height] = animeArtBox();
    return { x, y, width, height };
  }
  if (isFullArt(card)) return { x: 0, y: 0, width: template.width, height: template.height };
  const [left,top,right,bottom] = rect(template.artwork);
  return { x: left, y: top, width: right-left, height: bottom-top };
}

/**
 * For the grid splitter, which paints the artwork itself: 'under' is what lies beneath the artwork and 'over' is
 * everything above it, transparent where the artwork shows. Drawing 'under', the artwork, then 'over' gives the card.
 */
export type CardLayer = 'under' | 'over';
/** 'frame' is only the card's outer border, with no card-type frame, artwork, symbols or text. */
export interface CardOutput { size?: { width: number; height: number }; layer?: CardLayer | 'frame'; hideLabels?: readonly ('attack' | 'defense')[] }

/** One source-coordinate draw path for preview and export. No state or network. */
export function renderCard(canvas: HTMLCanvasElement, card: Card, images: Images, artwork: ImageBitmap | null, overlay: boolean, fonts: CardFonts = {}, output: CardOutput = {}): Issues {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser.');
  const { layer, size = template } = output;
  canvas.width = size.width;
  canvas.height = size.height;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  // Everything below is laid out in template pixels, whatever the output size.
  ctx.scale(size.width/template.width, size.height/template.height);
  if (output.size) ctx.imageSmoothingQuality = 'high';
  const errors = validateCard(card);
  const selected = cardTemplate(card);
  const anime = animeParts(card);
  if (layer === 'frame') {
    if (anime) {
      // The anime frame turns the card-type colour towards the bottom, so the grey top half is mirrored down.
      const frame = images[anime.frame.url];
      if (!frame) throw new Error('A card graphic is missing.');
      for (const flip of [false, true]) {
        ctx.save();
        if (flip) { ctx.translate(0,template.height); ctx.scale(1,-1); }
        ctx.drawImage(frame,0,0,frame.naturalWidth,frame.naturalHeight/2,0,0,template.width,template.height/2);
        ctx.restore();
      }
    } else {
      const borderId = template.fixed.find(item => item.role === 'border')?.layer_id;
      const border = borderId ? assets[borderId] : undefined;
      if (!border) throw new Error('A card graphic is missing.');
      drawAsset(ctx, border, images);
      if (isGrandmaster(card)) drawAsset(ctx, grandmasterAsset('border'), images);
    }
    return errors;
  }
  if (anime) {
    // Nothing lies beneath the artwork on an anime card.
    if (layer !== 'under') drawAnime(ctx, card, anime, images, artwork, errors, fonts, overlay, layer === 'over');
    return errors;
  }
  // Source order places artwork above the outer border and beneath the frame.
  const [left, top, right, bottom] = rect(template.artwork);
  const fullArt = isFullArt(card);
  const hiddenRoles: string[] = (output.hideLabels ?? []).map(id => id === 'attack' ? 'atk_label' : 'def_label');
  const hidden = new Set(template.fixed.filter(item => hiddenRoles.includes(item.role)).map(item => assets[item.layer_id]?.url));
  for (const asset of graphics({ ...card, level: errors.level ? 1 : card.level })) {
    if (hidden.has(asset.url)) continue;
    if (!fullArt && asset.url === assets[selected.frameId]?.url) {
      if (layer === 'under') break;
      ctx.save();
      ctx.beginPath(); ctx.rect(left,top,right-left,bottom-top); ctx.clip();
      if (layer === 'over') ctx.clearRect(left,top,right-left,bottom-top);
      else if (artwork) {
        const crop = errors.artwork ? coverCrop(artwork.width,artwork.height,right-left,bottom-top)
          : coverCrop(artwork.width,artwork.height,right-left,bottom-top,card.artX,card.artY,card.artZoom);
        ctx.drawImage(artwork,...crop,left,top,right-left,bottom-top);
      } else {
        ctx.fillStyle = '#e8e1d4'; ctx.fillRect(left,top,right-left,bottom-top);
        ctx.fillStyle = '#70675b'; ctx.font = '26px Georgia, serif'; ctx.textAlign='center';
        ctx.fillText('Your artwork', (left+right)/2, (top+bottom)/2);
      }
      ctx.restore();
    }
    const image = images[asset.url];
    if (!image) throw new Error('A card graphic is missing.');
    const [x,y,r,b] = rect(asset.bounds);
    ctx.globalAlpha=asset.opacity;
    ctx.drawImage(image,x,y,r-x,b-y);
    if (fullArt && asset.url === assets[selected.frameId]?.url) {
      // Full art hides the frame and border, so the 'over' layer starts clean above them.
      if (layer === 'over') ctx.clearRect(0,0,template.width,template.height);
      drawFullArt(ctx, card, images, image, asset.bounds, artwork, errors, layer);
      if (layer === 'under') break;
    }
  }
  ctx.globalAlpha=1;
  if (layer === 'under') return errors;
  const fields = layoutFields(card).filter(field=>!(selected.hideLevels&&field.id==='defense')).map(field=>field.id==='lore' && selected.effectRegion ? {...field,bounds:selected.effectRegion} : field);
  if(selected.materialsRegion && card.summon_materials && !errors.summon_materials){
    const materials:Field={...fields.find(field=>field.id==='lore')!,bounds:selected.materialsRegion};
    if(!drawText(ctx,materials,card.summon_materials,fonts,'#14100b',selected))errors.summon_materials='Summoning materials do not fit. Shorten the text.';
  }
  for (const field of fields) {
    // Xyz frames are dark, so the official print uses white for the bottom-line fields.
    const footer = ['edition', 'credit', 'set_id', 'serial'].includes(field.id);
    const whiteOnXyz = card.templateId === 'xyz' && footer;
    // Full-art cards may recolor the bottom lines; the Grand Master limited number stays gold.
    const footerColor = footer && isFullArt(card) && !errors.footerColor ? card.footerColor : '';
    const color = footerColor ? footerColor : whiteOnXyz ? '#ffffff' : field.id === 'name' && !errors.titleColor ? card.titleColor : '#14100b';
    const limited = field.id==='serial' && isGrandmaster(card);
    ctx.save();
    if (limited) {
      if (!errors.limitedNumber) drawText(ctx,field,limitedText(card),fonts,GOLD,selected);
      ctx.restore(); continue;
    }
    const text=field.id==='monster_type' ? selected.category ? formattedTypeText(card) : typeText(card) : card[field.id];
    if (!errors[field.id] && !drawText(ctx,field,text,fonts,color,selected)) errors[field.id]=`${field.id==='lore' && card.templateId!=='normal' ? selected.category ? 'Card text' : 'Effect text' : labels[field.id]} does not fit. Shorten the text.`;
    ctx.restore();
  }
  if(selected.linkLabelId&&!errors.linkArrows){
    ctx.fillStyle='#14100b';ctx.font='700 29px Arial, sans-serif';ctx.textAlign='right';ctx.textBaseline='alphabetic';
    ctx.fillText(String(card.linkArrows.length),746,1107);
  }
  if (overlay) {
    ctx.strokeStyle='#cf2828'; ctx.lineWidth=2;
    const guides=[fullArt?[0,0,template.width,template.height]:template.artwork,...fields.map(f=>f.bounds),...(selected.materialsRegion?[selected.materialsRegion]:[])];
    for (const bounds of guides) {
      const [x,y,r,b]=rect(bounds); ctx.strokeRect(x,y,r-x,b-y);
    }
  }
  return errors;
}
