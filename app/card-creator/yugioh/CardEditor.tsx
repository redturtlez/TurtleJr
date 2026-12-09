'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { animeSupported, attributeNames, cardStyles, cardTemplate, defaults, editions, fields, editionPositionOf, isAnime, isFullArt, isGrandmaster, isTemplateId, LIMITED_TOTAL, labels, retypeMonsterType, template, templates, titleColors, type Card, type FieldId, type Issues } from '../../../lib/card-creator/model';
import { decodeArtwork } from '../../../lib/card-creator/artwork';
import { artworkBox, loadGraphics, renderCard, requiredGraphicUrls, type Images } from '../../../lib/card-creator/render';
import { DEFAULT_SHADOW_LEVEL, DEFAULT_SHADOW_SCOPE, SHADOW_LEVELS, isShadowScope, shadowLevelLabel, type ShadowLevel, type ShadowScope } from '../../../lib/card-sheet/shadow';
import { DIGITAL_CORNER_RADIUS_MM, composeCardBleed, exportPng, printGeometry, renderPrint, } from '../../../lib/card-creator/print';
import { BLEED_CHOICES, bleedChoiceLabel, bleedSettings, isBleedChoice, type BleedChoice } from '../../../lib/card-creator/bleed-choice';
import { fontStyle, loadAnimeStatFont, loadBundledCardFonts, type CardFonts } from '../../../lib/card-creator/fonts';
import styles from '../shared/editor-shared.module.css';
import { liftCanvasInPlace } from '../../../lib/card-sheet/shadow-canvas';
import { useLiftedBitmap } from '../useLiftedBitmap';
import EditorSection from '../shared/EditorSection';
import PreviewDock from '../shared/PreviewDock';
import { useArtDrag, type DragTarget } from '../shared/useArtDrag';
import AdvancedToggle, { AdvancedHint } from '../shared/AdvancedToggle';
import SplitPanel from '../shared/SplitPanel';
import { hiddenLabels, splitDetails, splitTextFields, withPieceText } from '../../../lib/card-creator/split';
import { BARE_KEY, HIDDEN_TEXT } from '../../../lib/card-split/piece-text';
import type { ImageSize } from '../../../lib/card-split/geometry';

export default function CardEditor() {
  const [card, setCard] = useState<Card>({ ...defaults });
  const [images, setImages] = useState<Images>({});
  const [artwork, setArtwork] = useState<ImageBitmap | null>(null);
  const [artName, setArtName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [failure, setFailure] = useState('');
  const [issues, setIssues] = useState<Issues>({});
  const [overlay, setOverlay] = useState(false);
  const [retry, setRetry] = useState(0);
  // null follows the card style: anime cards are square by default (like the show's artwork), TCG cards rounded.
  const [pickedBleed,setPickedBleed]=useState<BleedChoice|null>(null);
  const [lift,setLift]=useState<ShadowLevel>(DEFAULT_SHADOW_LEVEL);
  const [liftScope,setLiftScope]=useState<ShadowScope>(DEFAULT_SHADOW_SCOPE);
  const [liftPreview,setLiftPreview]=useState(true);
  const previewLift:ShadowLevel=liftPreview?lift:DEFAULT_SHADOW_LEVEL;
  // Artwork-only preview lifts the artwork under the untouched frame; whole-card preview lifts the finished canvas.
  const previewArtwork=useLiftedBitmap(artwork,previewLift,liftScope==='art');
  const [advanced,setAdvanced]=useState(false);
  const [cropSliders,setCropSliders]=useState(false);
  const [fonts,setFonts]=useState<CardFonts>({});
  const [,setFontStatus]=useState('Loading bundled card fonts…');
  const [fontBusy,setFontBusy]=useState(true);
  const [statBusy,setStatBusy]=useState(false);
  const statFace=useRef<FontFace|null>(null);
  const [exportBusy,setExportBusy]=useState(false);
  const [exportStatus,setExportStatus]=useState('');
  const faces=useRef<FontFace[]>([]);
  const fontGeneration=useRef(0);
  const downloadUrls=useRef<string[]>([]);
  const selectedTemplate=cardTemplate(card);
  const anime=isAnime(card);
  const fullArt=isFullArt(card),grandmaster=isGrandmaster(card);
  const bleedChoice:BleedChoice=pickedBleed ?? (anime ? '0' : 'none');
  const {bleed,corners:cornerStyle}=bleedSettings(bleedChoice);
  const geometry=printGeometry(bleed);
  // Only the layers this card draws are downloaded; switching template or options loads the rest on demand.
  const neededUrls=requiredGraphicUrls(card);
  const neededKey=neededUrls.join('|');
  const ready=neededUrls.every(url=>images[url]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const currentBitmap = useRef<ImageBitmap | null>(null);

  useEffect(() => {
    let cancelled = false;
    setFailure('');
    loadGraphics(neededKey.split('|')).then(result => { if (!cancelled) setImages(previous => ({ ...previous, ...result })); })
      .catch((error: unknown) => { if (!cancelled) setFailure(error instanceof Error ? error.message : 'Could not load template.'); });
    return () => { cancelled = true; };
  }, [neededKey, retry]);

  useEffect(() => () => { generation.current++; fontGeneration.current++; currentBitmap.current?.close();
    faces.current.forEach(face=>document.fonts.delete(face));downloadUrls.current.forEach(url=>URL.revokeObjectURL(url)); }, []);
  useEffect(()=>{
    let cancelled=false;const token=++fontGeneration.current;
    loadBundledCardFonts(String(token)).then(loaded=>{
      if(cancelled||token!==fontGeneration.current){loaded.faces.forEach(face=>document.fonts.delete(face));return;}
      faces.current=[...loaded.faces,...(statFace.current?[statFace.current]:[])];
      setFonts(current=>current.stat?{...loaded.fonts,stat:current.stat}:loaded.fonts);setFontStatus('Bundled card fonts loaded automatically.');
    }).catch((error:unknown)=>{if(!cancelled)setFontStatus(error instanceof Error?error.message:'Bundled fonts could not load.');})
      .finally(()=>{if(!cancelled)setFontBusy(false);});
    return()=>{cancelled=true;};
  },[]);
  // The anime stat font is large, so it loads only once an anime card is shown.
  useEffect(()=>{
    if(!anime||statFace.current)return;
    setStatBusy(true);
    loadAnimeStatFont('anime').then(({family,face})=>{
      statFace.current=face;faces.current=[...faces.current,face];setFonts(current=>({...current,stat:family}));
    }).catch(()=>{/* falls back to the regular stat font */}).finally(()=>setStatBusy(false));
  },[anime]);
  useEffect(() => {
    if (!ready || !canvas.current) return;
    try { setIssues(renderPrint(canvas.current,card,images,previewArtwork,bleed,overlay,fonts,cornerStyle)); if(previewLift>0&&liftScope==='card')liftCanvasInPlace(canvas.current,previewLift); }
    catch (error: unknown) { setFailure(error instanceof Error ? error.message : 'Preview failed.'); }
  }, [ready,images,card,previewArtwork,overlay,bleed,fonts,cornerStyle,previewLift,liftScope]);

  const dragTargets=():DragTarget[]=>{
    if(!artwork||!ready)return [];
    // Template pixels to preview pixels: the card is scaled to the trim size and sits inside any bleed.
    const box=artworkBox(card),sx=geometry.trimWidth/template.width,sy=geometry.trimHeight/template.height;
    return [{box:{x:geometry.left+box.x*sx,y:geometry.top+box.y*sy,width:box.width*sx,height:box.height*sy},art:artwork,
      position:{x:card.artX,y:card.artY,zoom:card.artZoom},
      onChange:({x,y,zoom})=>setCard(previous=>({...previous,artX:x,artY:y,artZoom:zoom}))}];
  };
  useArtDrag(canvas,dragTargets());

  const [splitOpen,setSplitOpen]=useState(false);
  const splitAnchor=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(splitOpen)splitAnchor.current?.scrollIntoView({block:'start'});},[splitOpen]);
  const splitDesign=useMemo(()=>{
    const box=artworkBox(card);
    return {width:template.width,height:template.height,region:[box.x,box.y,box.width,box.height] as const,rounded:false,wholeCard:isFullArt(card)};
  },[card]);
  // The card without its artwork, which the grid splitter paints itself; returns the layer that belongs beneath it.
  const renderSplitOverlay=useCallback(async(target:HTMLCanvasElement,size?:ImageSize,_clean?:boolean,text?:Record<string,string>)=>{
    const piece=withPieceText(card,text);
    const graphics=await loadGraphics(requiredGraphicUrls(piece));
    await document.fonts.ready;
    if(text?.[BARE_KEY]){renderCard(target,piece,graphics,null,false,fonts,{size,layer:'frame'});return null;}
    const issues=renderCard(target,piece,graphics,null,false,fonts,{size,layer:'over',hideLabels:hiddenLabels(text)});
    // A hidden ATK or DEF is blank on purpose, so its "not a number" complaint is ignored.
    const problem=Object.entries(issues).find(([id])=>id!=='artwork'&&text?.[id]!==HIDDEN_TEXT)?.[1];
    if(problem)throw new Error(problem);
    if(isAnime(piece))return null;
    const underlay=document.createElement('canvas');
    renderCard(underlay,piece,graphics,null,false,fonts,{size,layer:'under'});
    return underlay;
  },[card,fonts]);

  async function download() {
    if(!ready)return;
    setExportBusy(true);setExportStatus('Preparing PNG…');
    try{
      const blob=await exportPng(card,images,artwork,bleed,fonts,cornerStyle,lift,liftScope);
      const url=URL.createObjectURL(blob);downloadUrls.current.push(url);
      const link=document.createElement('a');link.href=url;link.download=cornerStyle==='rounded'
        ? `${card.templateId}${anime?'-anime':''}-card-300ppi-rounded${lift?`-sticker-lift-${lift}${liftScope==='art'?'-art':''}`:''}.png` : `${card.templateId}${anime?'-anime':''}-card-300ppi-${bleed}mm-bleed${lift?`-sticker-lift-${lift}${liftScope==='art'?'-art':''}`:''}.png`;
      document.body.appendChild(link);link.click();link.remove();
      window.setTimeout(()=>{URL.revokeObjectURL(url);downloadUrls.current=downloadUrls.current.filter(item=>item!==url);},30000);
      setExportStatus('PNG prepared. Check your browser downloads.');
    }catch(error:unknown){setExportStatus(error instanceof Error?error.message:'Download failed.');}
    finally{setExportBusy(false);}
  }

  function change(id: FieldId, value: string) { setCard(previous => ({ ...previous, [id]: id==='monster_type' ? value.toUpperCase() : value })); }
  function clearArtwork() {
    generation.current++;
    currentBitmap.current?.close(); currentBitmap.current=null;
    setArtwork(null); setArtName(''); setUploadError(''); setUploading(false);
    if (upload.current) upload.current.value='';
  }
  async function chooseArtwork(file: File | undefined) {
    if (!file) return;
    const token = ++generation.current;
    setUploading(true); setUploadError('');
    try {
      const bitmap = await decodeArtwork(file);
      if (token !== generation.current) { bitmap.close(); return; }
      currentBitmap.current?.close(); currentBitmap.current=bitmap;
      setArtwork(bitmap); setArtName(file.name);
      setCard(previous=>({...previous,artX:0.5,artY:0.5,artZoom:1}));
    } catch (error: unknown) {
      if (token === generation.current) setUploadError(error instanceof Error ? error.message : 'Artwork could not load.');
    } finally { if (token === generation.current) setUploading(false); }
  }
  function textControl(id: FieldId) {
    const field = fields.find(item=>item.id===id);
    if (!field) return null;
    const shared = { id: `card-${id}`, value: card[id], maxLength: field.maxLength,
      'aria-invalid': Boolean(issues[id]), 'aria-describedby': issues[id] ? `error-${id}` : undefined };
    return <div className={styles.field} key={id}>
      <label htmlFor={`card-${id}`}>{id==='lore' && selectedTemplate.category ? 'Card text' : id==='lore' && card.templateId!=='normal' ? 'Effect text' : labels[id]}</label>
      {id==='lore' ? <textarea {...shared} rows={5} placeholder={selectedTemplate.category ? 'Describe the card’s effect…' : card.templateId!=='normal' ? 'Describe your monster’s effect…' : 'Tell your monster’s story…'} onChange={event=>change(id,event.target.value)} />
        : <input {...shared} type="text" inputMode={id==='serial' ? 'numeric' : 'text'} onChange={event=>change(id,event.target.value)} />}
      {issues[id] && <span className={styles.error} id={`error-${id}`}>{issues[id]}</span>}
    </div>;
  }
  return <div className={styles.page}>
    <header className={styles.header}>
      <div><p className={styles.eyebrow}>THE CARD WORKSHOP</p><h1>Make it yours.</h1>
        <p>Build a trading card with your own text and artwork.</p></div>
      <span className={styles.badge}>No sign-in needed</span>
    </header>
    <div className={styles.workspace}>
      <section className={styles.controls} aria-label="Card settings">
        <AdvancedToggle checked={advanced} onChange={setAdvanced} classes={styles} />
        <EditorSection number="01" title="Artwork" classes={styles} />
        <div className={styles.upload}>
          <label htmlFor="card-artwork">Choose your artwork</label>
          <input ref={upload} id="card-artwork" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="artwork-help artwork-status"
            onChange={event=>{ void chooseArtwork(event.target.files?.[0]); event.target.value=''; }} />
          <p id="artwork-help">PNG, JPEG or WebP · up to 10 MB and 16 megapixels. After uploading, drag it on the card to position it.</p>
          <p id="artwork-status" role="status">{uploading ? 'Reading artwork…' : artName || 'Your artwork stays in this browser. Nothing is uploaded.'}</p>
          {artwork && <button type="button" onClick={clearArtwork}>Remove artwork</button>}
          {artwork && <fieldset><legend>Artwork position</legend>
            <p className={styles.note}>Drag the artwork on the card preview to move it, or pinch with two fingers to zoom. Zoom in to make room to move in both directions.</p>
            {([{id:'artZoom',label:'Artwork zoom',min:1,max:4},
              ...(cropSliders?[{id:'artX',label:'Horizontal crop',min:0,max:1},{id:'artY',label:'Vertical crop',min:0,max:1}] as const:[])] as const).map(control=><div className={styles.field} key={control.id}>
                <label htmlFor={control.id}>{control.label}: {Math.round(card[control.id]*100)}%</label>
                <input id={control.id} type="range" min={control.min} max={control.max} step={0.01} value={card[control.id]}
                  onChange={event=>setCard(previous=>({...previous,[control.id]:Number(event.target.value)}))} />
              </div>)}
            <label className={styles.checkbox}><input type="checkbox" checked={cropSliders} onChange={event=>setCropSliders(event.target.checked)} />Show horizontal and vertical sliders</label>
            <button type="button" onClick={()=>setCard(previous=>({...previous,artX:0.5,artY:0.5,artZoom:1}))}>Reset artwork position</button>
          </fieldset>}
          {uploadError && <p className={styles.error} role="alert">{uploadError}</p>}
        </div>
        <EditorSection number="02" title="Your card" classes={styles} />
        <div className={styles.field}><label htmlFor="card-template">Card template</label>
          <select id="card-template" value={card.templateId} onChange={event=>{
            const id=event.target.value;if(isTemplateId(id))setCard(previous=>({...previous,templateId:id,monster_type:retypeMonsterType(previous.monster_type,previous.templateId,id),style:animeSupported(id)||previous.style!=='anime'?previous.style:'tcg',
              spellTrapType:templates[id].cardTypes?.some(option=>option.key===previous.spellTrapType)?previous.spellTrapType:'normal',
              titleColor:['xyz','spell','trap'].includes(id)&&previous.titleColor===titleColors.Black?titleColors.White:previous.titleColor}));
          }}>{Object.entries(templates).map(([id,value])=>{
            // Templates without an anime frame stay selectable, but say plainly that choosing one leaves the anime style.
            const tcgOnly=anime&&isTemplateId(id)&&!animeSupported(id);
            return <option key={id} value={id} style={tcgOnly?{color:'#8b9199'}:undefined}>{value.label}{tcgOnly?' — no anime version, switches to TCG style':''}</option>;
          })}</select></div>
        <div className={styles.field}><label htmlFor="card-style">Style</label>
          <select id="card-style" value={card.style} onChange={event=>{const value=cardStyles.find(style=>style===event.target.value);if(value)setCard(previous=>({...previous,style:value}));}}>
            <option value="tcg">TCG (printed card)</option>
            <option value="extended">Extended art</option>
            <option value="grandmaster">Grand Master Rare</option>
            <option value="anime" disabled={!animeSupported(card.templateId)}>{animeSupported(card.templateId)?'Anime':'Anime (not available for this template)'}</option>
          </select>
          {anime&&<p className={styles.note}>Anime cards fill the whole card and show only the artwork, attribute, level and ATK/DEF, so name, text and sticker options are hidden. Your entries are kept if you switch back.</p>}
          {fullArt&&<p className={styles.note}>Your artwork covers the whole card, over the frame. Use a PNG with a transparent background to let the card show around your subject.</p>}</div>
        {fullArt&&<div className={styles.field}><label htmlFor="card-art-background">Art background color</label>
          <input id="card-art-background" type="color" value={card.artBackground} onChange={event=>setCard(previous=>({...previous,artBackground:event.target.value}))} />
          <p className={styles.note}>Fills the art window behind any transparent parts of your picture.</p></div>}
        {fullArt&&<div className={advanced ? styles.row : undefined}>
          <div className={styles.field}><label htmlFor="card-footer-preset">Bottom text color</label>
            <select id="card-footer-preset" value={!card.footerColor||Object.values(titleColors).some(color=>color===card.footerColor) ? card.footerColor : 'custom'}
              onChange={event=>{if(event.target.value!=='custom')setCard(previous=>({...previous,footerColor:event.target.value}));}}>
              <option value="">Default</option>
              {Object.entries(titleColors).map(([name,color])=><option key={name} value={color}>{name}</option>)}
              <option value="custom" disabled>Custom (use color picker)</option>
            </select>
            <p className={styles.note}>Applies to set ID{grandmaster?'':', serial number'}, edition and credit.</p></div>
          {advanced && <div className={styles.field}><label htmlFor="card-footer-color">Custom bottom text color</label>
            <input id="card-footer-color" type="color" value={card.footerColor||titleColors.Black}
              onChange={event=>setCard(previous=>({...previous,footerColor:event.target.value}))} /></div>}
        </div>}
        {grandmaster&&<div className={styles.field}><label htmlFor="card-limited-number">Limited number (of {LIMITED_TOTAL})</label>
          <input id="card-limited-number" type="text" inputMode="numeric" maxLength={3} placeholder="XXX" value={card.limitedNumber}
            aria-invalid={Boolean(issues.limitedNumber)} onChange={event=>setCard(previous=>({...previous,limitedNumber:event.target.value}))} />
          {issues.limitedNumber&&<span className={styles.error}>{issues.limitedNumber}</span>}</div>}
        {!anime&&textControl('name')}
        {!anime&&<div className={advanced ? styles.row : undefined}>
          <div className={styles.field}><label htmlFor="card-title-preset">Title color</label>
            <select id="card-title-preset" value={Object.values(titleColors).some(color=>color===card.titleColor) ? card.titleColor : 'custom'}
              onChange={event=>{if(event.target.value!=='custom')setCard(previous=>({...previous,titleColor:event.target.value}));}}>
              {Object.entries(titleColors).map(([name,color])=><option key={name} value={color}>{name}</option>)}
              <option value="custom" disabled>Custom (use color picker)</option>
            </select></div>
          {advanced && <div className={styles.field}><label htmlFor="card-title-color">Custom title color</label>
            <input id="card-title-color" type="color" value={card.titleColor}
              onChange={event=>setCard(previous=>({...previous,titleColor:event.target.value}))} /></div>}
        </div>}
        {!selectedTemplate.category&&<div className={styles.row}>
          <div className={styles.field}><label htmlFor="card-attribute">Attribute</label><select id="card-attribute" value={card.attribute}
            onChange={event=>setCard(previous=>({...previous,attribute:event.target.value}))}>
            {attributeNames.map(attribute=><option key={attribute}>{attribute}</option>)}</select></div>
          {card.templateId==='link' ? <div className={styles.field}><label htmlFor="card-link-rating">Link Rating</label>
            <input id="card-link-rating" type="text" readOnly value={card.linkArrows.length} /></div>
            : <div className={styles.field}><label htmlFor="card-level">{card.templateId==='xyz'?'Rank':'Level'}</label><select id="card-level" value={card.level}
              onChange={event=>setCard(previous=>({...previous,level:Number(event.target.value)}))}>
              {Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></div>}
        </div>}
        <EditorSection number="03" title="The details" classes={styles} />
        {!anime&&(selectedTemplate.cardTypes ? <div className={styles.field}><label htmlFor="card-spell-trap-type">{selectedTemplate.label} type</label>
          <select id="card-spell-trap-type" value={card.spellTrapType} onChange={event=>{
            const option=selectedTemplate.cardTypes?.find(item=>item.key===event.target.value);
            if(option)setCard(previous=>({...previous,spellTrapType:option.key}));
          }}>{selectedTemplate.cardTypes.map(option=><option key={option.key} value={option.key}>{option.label}</option>)}</select>
          {issues.spellTrapType&&<span className={styles.error}>{issues.spellTrapType}</span>}
        </div> : textControl('monster_type'))}
        {!anime && card.templateId!=='normal' && !selectedTemplate.category && <p className={styles.note}>{selectedTemplate.typeSuffix} is added to the type line for you. Edit or delete it freely; the card frame stays {selectedTemplate.label}.</p>}
        {!anime && selectedTemplate.materialsRegion && <div className={styles.field}>
          <label htmlFor="card-summon-materials">{card.templateId==='fusion' ? 'Fusion materials' : card.templateId==='synchro' ? 'Synchro materials' : card.templateId==='link' ? 'Link materials' : 'Xyz materials'}</label>
          <input id="card-summon-materials" type="text" maxLength={200} value={card.summon_materials}
            aria-invalid={Boolean(issues.summon_materials)} onChange={event=>setCard(previous=>({...previous,summon_materials:event.target.value}))} />
          {issues.summon_materials && <span className={styles.error}>{issues.summon_materials}</span>}
        </div>}
        {selectedTemplate.arrows && <fieldset><legend>Link Arrows</legend>
          <p className={styles.note}>The Link Rating is calculated from the number of selected arrows.</p>
          <div className={styles.row}>{selectedTemplate.arrows.map(arrow=><label className={styles.checkbox} key={arrow.key}>
            <input type="checkbox" checked={card.linkArrows.includes(arrow.key)} onChange={event=>setCard(previous=>{
              const linkArrows=event.target.checked ? [...previous.linkArrows,arrow.key] : previous.linkArrows.filter(key=>key!==arrow.key);
              return {...previous,linkArrows};
            })} />{arrow.label}</label>)}</div>
          {issues.linkArrows && <span className={styles.error}>{issues.linkArrows}</span>}
        </fieldset>}
        {!anime&&textControl('lore')}
        {!selectedTemplate.category&&<div className={styles.row}>{textControl('attack')}{card.templateId!=='link'&&textControl('defense')}</div>}
        {!anime&&<details className={styles.optional} open><summary>{advanced ? 'Edition & finishing details' : 'Signature'}</summary>
          {advanced && (grandmaster ? ['set_id'] as const : ['set_id','serial'] as const).map(textControl)}
          {advanced && <div className={styles.field}><label htmlFor="card-edition">Edition</label>
            <select id="card-edition" value={card.edition} onChange={event=>change('edition',event.target.value)}>
              {editions.map(edition=><option key={edition} value={edition}>{edition || 'None'}</option>)}
            </select>
            {issues.edition && <span className={styles.error}>{issues.edition}</span>}
          </div>}
          {textControl('credit')}
          <p className={styles.note}>Credit includes a copyright symbol automatically. Type a leading space if you want one after it.</p>
          {advanced && <div className={styles.field}><label htmlFor="card-edition-position">Edition position</label>
            <select id="card-edition-position" value={editionPositionOf(card)}
              onChange={event=>{const value=event.target.value;if(value==='bottom'||value==='set-line')setCard(previous=>({...previous,[fullArt?'fullArtEditionPosition':'editionPosition']:value}));}}>
              <option value="bottom">Bottom (beside serial number)</option>
              <option value="set-line">Below artwork (same line as set ID)</option>
            </select></div>}
          {advanced && <div className={styles.field}><label htmlFor="card-sticker">Corner sticker</label>
            <select id="card-sticker" value={card.sticker ? card.stickerColor : 'none'}
              onChange={event=>{const value=event.target.value;setCard(previous=>({...previous,sticker:value!=='none',stickerColor:value==='gold'?'gold':'silver'}));}}>
              <option value="none">None</option><option value="silver">Silver</option><option value="gold">Gold</option>
            </select></div>}
        </details>}
        <AdvancedHint advanced={advanced} onChange={setAdvanced} examples="set ID, serial number, edition or the corner sticker" classes={styles} />
        <button className={styles.reset} type="button" onClick={()=>{setCard({...defaults});clearArtwork();setOverlay(false);}}>Reset card</button>
      </section>
      <section className={styles.preview} aria-label="Card preview">
        <div className={styles.previewHeader}><h2>Live preview</h2><span>{selectedTemplate.label}</span></div>
        <div className={styles.stage} ref={stage}>
          <canvas ref={canvas} width={813} height={1185} aria-label={selectedTemplate.category
            ? `${card.name || 'Untitled'} ${selectedTemplate.label} preview. ${card.spellTrapType} type.`
            : `${card.name || 'Untitled'} ${selectedTemplate.label} card preview. ${card.attribute==='None'?'No attribute':card.attribute}, ${card.templateId==='link'?`Link Rating ${card.linkArrows.length}`:`${card.templateId==='xyz'?'rank':'level'} ${card.level}`}. ATK ${card.attack}${card.templateId==='link'?'':`, DEF ${card.defense}`}.`}>
            Your browser needs Canvas support to display the card preview.
          </canvas>
          {!ready && !failure && <p className={styles.loading} role="status">Loading card graphics…</p>}
        </div>
        {failure && <div role="alert" className={styles.error}><p>{failure}</p><button type="button" onClick={()=>setRetry(value=>value+1)}>Retry preview</button></div>}
        <p role="status" className={styles.previewStatus}>{Object.keys(issues).length ? 'Some text does not fit or needs correction. Check the highlighted fields.' : ready ? 'Preview is up to date.' : ''}</p>
        <button type="button" className={styles.primary} disabled={!ready||!!failure||uploading||fontBusy||statBusy||exportBusy||Object.keys(issues).length>0} onClick={()=>void download()}>{exportBusy?'Preparing image…':'Download 300 PPI PNG'}</button>
        <p className={styles.note} role="status">{exportStatus}</p>
        <details className={styles.optional}>
          <summary>Export options</summary>
          <div className={styles.field}><label htmlFor="card-bleed">Print bleed</label>
            <select id="card-bleed" value={bleedChoice} onChange={event=>{if(isBleedChoice(event.target.value))setPickedBleed(event.target.value);}}>
              {BLEED_CHOICES.map(choice=>{const size=printGeometry(bleedSettings(choice).bleed);return <option key={choice} value={choice}>{bleedChoiceLabel(choice,size.widthMm,size.heightMm)}</option>;})}
            </select></div>
          <div className={styles.field}><label htmlFor="card-shadow-lift">Clear sticker shadow lift</label>
            <select id="card-shadow-lift" value={lift} onChange={event=>setLift(Number(event.target.value) as ShadowLevel)}>
              {SHADOW_LEVELS.map(value=><option key={value} value={value}>{shadowLevelLabel(value)}</option>)}
            </select></div>
          {lift>0&&<div className={styles.field}><label htmlFor="card-shadow-scope">Apply lift to</label>
            <select id="card-shadow-scope" value={liftScope} onChange={event=>setLiftScope(isShadowScope(event.target.value)?event.target.value:DEFAULT_SHADOW_SCOPE)}>
              <option value="art">Artwork only (text and frame unchanged)</option><option value="card">Entire card</option>
            </select></div>}
          {lift>0&&<fieldset><legend>Show the lift in the preview?</legend>
            <label className={styles.checkbox}><input type="radio" name="card-lift-preview" checked={!liftPreview} onChange={()=>setLiftPreview(false)} />No (preview shows the normal card)</label>
            <label className={styles.checkbox}><input type="radio" name="card-lift-preview" checked={liftPreview} onChange={()=>setLiftPreview(true)} />Yes (preview only; it can look lighter on screen)</label></fieldset>}
          {lift>0&&<p className={styles.note}>Lightens and spreads apart only the dark tones in the downloaded PNG so fine detail does not clog when printed on clear sticker paper; midtones and bright areas are not changed. The preview stays unchanged. Use the Card Sheet Maker test sheet to choose a level, and do not apply a lift again in the sheet maker or PDF combiner.</p>}
          <p className={styles.note}>{geometry.width} × {geometry.height} pixels · 300 PPI. Trim size: 59 × 86 mm.</p>
          {cornerStyle==='rounded'&&<p className={styles.note}>Transparent {DIGITAL_CORNER_RADIUS_MM} mm rounded corners are intended for screen use. Choose 0 mm or more for printing.</p>}
          {bleed>0&&cornerStyle==='square'&&<p className={styles.note}>{grandmaster ? 'Bleed is plain black around the card;' : anime||card.style==='extended' ? 'Bleed repeats the card’s own edge pixels and may show streaks;' : 'Bleed repeats the outer border’s edge pixels and may show streaks;'} it is not original extended artwork. Card contents stay the same size.</p>}
          {cornerStyle==='square'&&<p className={styles.note}>Print at the stated size without “fit to page.” PNG includes a 300 PPI density hint, but printer software may ignore it.</p>}
          <button type="button" className={styles.reset} aria-expanded={splitOpen} onClick={()=>splitOpen?splitAnchor.current?.scrollIntoView({block:'start'}):setSplitOpen(true)}>Split into a card grid…</button>
        </details>
        {advanced&&<label className={styles.checkbox}><input type="checkbox" checked={overlay} onChange={event=>setOverlay(event.target.checked)} />Show layout guides (not included in downloads)</label>}
      </section>
    </div>
    <div ref={splitAnchor}>
      {splitOpen&&<SplitPanel game="yugioh" art={artwork} design={splitDesign} details={splitDetails(card)} textFields={splitTextFields(card)}
        fontFamily={fontStyle('name',fonts).family} renderOverlay={renderSplitOverlay}
        borderShare={anime?12/421:28/813} title={card.name}
        framedBleed={(target,trim,_clean,splitBleed)=>composeCardBleed(target,trim,card,images,splitBleed)}
        simpleNote={anime?'Uneven grids show the card border with ATK and DEF, because the card frame would distort.':'Uneven grids show the card border with your name and card details, because the card frame would distort.'}
        windowNote="This card style shows art only in its window. Choose Extended art or Grand Master Rare to see more of the picture."
        onChooseArt={file=>void chooseArtwork(file)} busy={uploading||fontBusy||statBusy||!ready} onClose={()=>setSplitOpen(false)} />}
    </div>
    {!splitOpen&&<PreviewDock source={canvas} stage={stage} classes={styles} />}
  </div>;
}
