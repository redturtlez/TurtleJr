"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { decodeArtwork } from "../../../lib/card-creator/artwork";
import {
  availableStages,
  availableTypes,
  copyrightDefaults,
  defaults,
  energyCardTypeLabels,
  eraLabels,
  exEraVariationsForStage,
  isEvolvedStage,
  isExStage,
  isGxStage,
  isLegacyExStage,
  isStandardExStage,
  isXyBlackWhiteExStage,
  isXyBlackWhiteMegaStage,
  labels,
  pokemonDownloadFilename,
  pokemonTypes,
  scarletVariationsForStage,
  stageLabels,
  supertypeLabels,
  supportsFullArt,
  supportsScarletVariation,
  trainerFrameStyleLabels,
  trainerTypeLabels,
  type PokemonCard,
} from "../../../lib/pokemon-card-creator/model";
import { liftCanvasInPlace } from "../../../lib/card-sheet/shadow-canvas";
import { useLiftedBitmap } from "../useLiftedBitmap";
import { BLEED_CHOICES, bleedChoiceLabel, bleedSettings, isBleedChoice, type BleedChoice } from "../../../lib/card-creator/bleed-choice";
import { DEFAULT_SHADOW_LEVEL, DEFAULT_SHADOW_SCOPE, SHADOW_LEVELS, isShadowScope, shadowLevelLabel, type ShadowLevel, type ShadowScope } from "../../../lib/card-sheet/shadow";
import { composePokemonBleed, exportPokemon, POKEMON_SIZES, pokemonArtLayout, pokemonEvolutionBox, pokemonPrintGeometry, renderPokemon, renderPokemonPreview, type PokemonSize } from "../../../lib/pokemon-card-creator/render";
import styles from "./pokemon.module.css";
import shared from "../shared/editor-shared.module.css";
import EditorSection from "../shared/EditorSection";
import PreviewDock from "../shared/PreviewDock";
import { useArtDrag, type DragTarget } from "../shared/useArtDrag";
import { pokemonPreviewGeometry } from "../../../lib/pokemon-card-creator/geometry";
import AdvancedToggle, { AdvancedHint } from "../shared/AdvancedToggle";
import SplitPanel from "../shared/SplitPanel";
import { BARE_KEY, HIDDEN_TEXT } from "../../../lib/card-split/piece-text";
import type { ImageSize } from "../../../lib/card-split/geometry";

function pokemonPreviewSuffix(card: PokemonCard) {
  const variationLabel = card.scarletVariation === "ancient" ? "Ancient" : card.scarletVariation === "future" ? "Future" : "Stellar Tera";
  const variation = supportsScarletVariation(card) && card.scarletVariation !== "standard" ? ` · ${variationLabel}` : isStandardExStage(card.stage) && card.exVariation === "tera" ? " · Tera" : "";
  const xyVariation = isXyBlackWhiteExStage(card.stage) && card.xyBlackWhiteVariation === "teamPlasma" ? " · Team Plasma" : "";
  const legacyVariationLabels: Record<PokemonCard["exEraVariation"], string> = {
    standard: "",
    deltaSpecies: "Delta Species",
    goldStar: "Gold Star",
    deltaGoldStar: "Delta Gold Star",
    holonEnergy: "Holon Energy",
    holonRainbow: "Holon Rainbow",
    teamAqua: "Team Aqua",
    teamMagma: "Team Magma",
    teamRocket: "Team Rocket",
  };
  const legacyVariation = card.era === "ex" && card.exEraVariation !== "standard" ? ` · ${legacyVariationLabels[card.exEraVariation]}` : "";
  const legacySecondary = card.era === "ex" && card.exSecondaryType !== "none" ? ` / ${labels[card.exSecondaryType]}` : "";
  const fullArt =
    (supportsFullArt(card) && card.illustrationStyle === "fullArt") ||
    (isGxStage(card.stage) && card.gxStyle === "fullArt") ||
    (card.stage === "vstar" && card.vstarStyle === "fullArt");
  return legacySecondary + variation + xyVariation + legacyVariation + (fullArt ? " · Full Art" : "");
}

export default function PokemonEditor() {
  const [card, setCard] = useState<PokemonCard>({ ...defaults });
  const [art, setArt] = useState<ImageBitmap | null>(null);
  const [evolutionArt, setEvolutionArt] = useState<ImageBitmap | null>(null);
  const [bleedChoice, setBleedChoice] = useState<BleedChoice>("none");
  const { bleed, corners } = bleedSettings(bleedChoice);
  const [size, setSize] = useState<PokemonSize>("standard");
  const [lift, setLift] = useState<ShadowLevel>(DEFAULT_SHADOW_LEVEL);
  const [liftScope, setLiftScope] = useState<ShadowScope>(DEFAULT_SHADOW_SCOPE);
  const [liftPreview, setLiftPreview] = useState(true);
  const previewLift: ShadowLevel = liftPreview ? lift : DEFAULT_SHADOW_LEVEL;
  // Artwork-only preview: the lifted artwork is drawn under the untouched frame. Whole-card preview lifts the finished canvas.
  const previewArt = useLiftedBitmap(art, previewLift, liftScope === "art");
  const previewEvolutionArt = useLiftedBitmap(evolutionArt, previewLift, liftScope === "art");
  const [status, setStatus] = useState("Loading card graphics…");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const current = useRef<ImageBitmap | null>(null);
  const evolutionCurrent = useRef<ImageBitmap | null>(null);
  const url = useRef<string | null>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  const splitAnchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (splitOpen) splitAnchor.current?.scrollIntoView({ block: "start" });
  }, [splitOpen]);
  const splitDesign = useMemo(() => pokemonArtLayout(card), [card]);
  const renderSplitOverlay = useCallback(
    (target: HTMLCanvasElement, output?: ImageSize, clean?: boolean, text?: Record<string, string>) => {
      const piece = { ...card, ...(clean ? { copyrightText: "" } : {}) };
      if (text?.[BARE_KEY]) return renderPokemon(target, piece, null, null, output, { omitArt: true, frameOnly: true });
      for (const key of ["name", "hp", "move1Name", "move1Damage"] as const) {
        const value = text?.[key];
        // A hidden name or HP keeps the zero-width space, so the renderer does not fall back to a dash for HP.
        if (value) piece[key] = value === HIDDEN_TEXT && key !== "name" && key !== "hp" ? "" : value;
      }
      if (text?.name === HIDDEN_TEXT) piece.subname = piece.suffix = "";
      return renderPokemon(target, piece, null, evolutionArt, output, { omitArt: true });
    },
    [card, evolutionArt],
  );
  const geometry = pokemonPrintGeometry(bleed, size);
  const sizeMm = POKEMON_SIZES[size];
  useEffect(
    () => () => {
      current.current?.close();
      evolutionCurrent.current?.close();
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );
  // One render runs at a time and the newest request goes next, so the preview keeps up while artwork is dragged.
  const pendingRender = useRef<(() => Promise<void>) | null>(null);
  const rendering = useRef(false);
  useEffect(() => {
    if (!canvas.current) return;
    const target = canvas.current;
    setStatus((old) => (old === "Preview is up to date." ? old : "Loading card graphics and fonts…"));
    pendingRender.current = async () => {
      try {
        const next = document.createElement("canvas");
        await renderPokemonPreview(next, card, previewArt, previewEvolutionArt, bleed, corners, size);
        target.width = next.width;
        target.height = next.height;
        target.getContext("2d")?.drawImage(next, 0, 0);
        if (previewLift > 0 && liftScope === "card") liftCanvasInPlace(target, previewLift);
        setStatus("Preview is up to date.");
        setError("");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Preview failed.");
      }
    };
    if (rendering.current) return;
    rendering.current = true;
    void (async () => {
      while (pendingRender.current) {
        const run = pendingRender.current;
        pendingRender.current = null;
        await run();
      }
      rendering.current = false;
    })();
  }, [card, previewArt, previewEvolutionArt, previewLift, liftScope, bleed, corners, size]);
  const dragTargets = (): DragTarget[] => {
    const { left, top } = pokemonPreviewGeometry(bleed, size);
    const targets: DragTarget[] = [];
    // The small portrait sits on top of the main artwork, so it is checked first.
    if (evolutionArt && card.supertype === "pokemon" && isEvolvedStage(card.stage)) {
      const box = pokemonEvolutionBox(card);
      targets.push({
        box: { ...box, x: box.x + left, y: box.y + top },
        art: evolutionArt,
        position: { x: card.evolutionArtX, y: card.evolutionArtY, zoom: card.evolutionArtZoom },
        onChange: ({ x, y, zoom }) => setCard((old) => ({ ...old, evolutionArtX: x, evolutionArtY: y, evolutionArtZoom: zoom })),
      });
    }
    if (art) {
      const [x, y, width, height] = pokemonArtLayout(card).region;
      targets.push({
        box: { x: x + left, y: y + top, width, height },
        art,
        position: { x: card.artX, y: card.artY, zoom: card.artZoom },
        onChange: ({ x, y, zoom }) => setCard((old) => ({ ...old, artX: x, artY: y, artZoom: zoom })),
      });
    }
    return targets;
  };
  useArtDrag(canvas, dragTargets());
  const set = <K extends keyof PokemonCard>(key: K, value: PokemonCard[K]) => setCard((old) => ({ ...old, [key]: value }));
  async function choose(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const bitmap = await decodeArtwork(file);
      current.current?.close();
      current.current = bitmap;
      setArt(bitmap);
      setCard((old) => ({ ...old, artX: 0.5, artY: 0.5, artZoom: 1 }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Artwork could not load.");
    } finally {
      setBusy(false);
    }
  }
  async function chooseEvolution(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const bitmap = await decodeArtwork(file);
      evolutionCurrent.current?.close();
      evolutionCurrent.current = bitmap;
      setEvolutionArt(bitmap);
      setCard((old) => ({ ...old, evolutionArtX: 0.5, evolutionArtY: 0.5, evolutionArtZoom: 1 }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Evolution artwork could not load.");
    } finally {
      setBusy(false);
    }
  }
  function removeEvolution() {
    evolutionCurrent.current?.close();
    evolutionCurrent.current = null;
    setEvolutionArt(null);
  }
  async function download() {
    setBusy(true);
    try {
      const blob = await exportPokemon(card, art, bleed, evolutionArt, lift, liftScope, size, corners);
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url.current;
      a.download = lift ? pokemonDownloadFilename(card, bleed, size, corners).replace(/.png$/, `-sticker-lift-${lift}${liftScope === "art" ? "-art" : ""}.png`) : pokemonDownloadFilename(card, bleed, size, corners);
      a.click();
      setStatus("PNG prepared. Check your browser downloads.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }
  const text = (key: keyof PokemonCard, label: string, area = false) => (
    <div className={styles.field}>
      <label htmlFor={`pk-${key}`}>{label}</label>
      {area ? (
        <textarea id={`pk-${key}`} value={String(card[key])} maxLength={180} rows={3} onChange={(e) => set(key, e.target.value as never)} />
      ) : (
        <input id={`pk-${key}`} value={String(card[key])} maxLength={60} onChange={(e) => set(key, e.target.value as never)} />
      )}
    </div>
  );
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>THE CARD WORKSHOP</p>
          <h1>Pokémon Card Creator</h1>
          <p>Create a custom card across classic and modern eras. Artwork remains on your device.</p>
        </div>
        <span className={styles.badge}>No sign-in needed</span>
      </header>
      <div className={styles.workspace}>
        <section className={styles.controls} aria-label="Pokémon card settings">
          <AdvancedToggle checked={advanced} onChange={setAdvanced} classes={shared} />
          <EditorSection number="01" title="Artwork" classes={shared} />
          <ArtworkControls
            card={card}
            set={set}
            art={art}
            choose={choose}
            removeArt={() => {
              current.current?.close();
              current.current = null;
              setArt(null);
            }}
          />
          <EditorSection number="02" title="Card" classes={shared} />
          <div className={styles.field}>
            <label htmlFor="pk-supertype">Card family</label>
            <select id="pk-supertype" value={card.supertype} onChange={(e) => set("supertype", e.target.value as PokemonCard["supertype"])}>
              {(["pokemon", "trainer", "energy"] as const).map((value) => (
                <option key={value} value={value}>
                  {supertypeLabels[value]}
                </option>
              ))}
            </select>
          </div>
          {card.supertype === "pokemon" ? (
            <>
              <div className={styles.field}>
                <label htmlFor="pk-era">Card era</label>
                <select
                  id="pk-era"
                  value={card.era}
                  onChange={(e) => {
                    const era = e.target.value as PokemonCard["era"];
                    setCard((old) => ({
                      ...old,
                      era,
                      stage: availableStages(era).includes(old.stage) ? old.stage : "basic",
                      scarletVariation: era === "scarletAndViolet" ? old.scarletVariation : "standard",
                      xyBlackWhiteVariation: era === "xAndYBlackAndWhite" ? old.xyBlackWhiteVariation : "standard",
                      exEraVariation: era === "ex" ? old.exEraVariation : "standard",
                      exSecondaryType: era === "ex" && (old.stage === "basic" || old.stage === "stage1" || old.stage === "stage2") ? old.exSecondaryType : "none",
                      copyrightText: Object.values(copyrightDefaults).includes(old.copyrightText) ? copyrightDefaults[era] : old.copyrightText,
                    }));
                  }}
                >
                  {(["swordAndShield", "scarletAndViolet", "sunAndMoon", "xAndYBlackAndWhite", "ex", "exECard"] as const).map((value) => (
                    <option key={value} value={value}>
                      {eraLabels[value]}
                    </option>
                  ))}
                </select>
              </div>
              {supportsFullArt(card) && (
                <div className={styles.field}>
                  <label htmlFor="pk-illustration-style">Artwork frame</label>
                  <select id="pk-illustration-style" value={card.illustrationStyle} onChange={(e) => set("illustrationStyle", e.target.value as PokemonCard["illustrationStyle"])}>
                    <option value="standard">Standard</option>
                    <option value="fullArt">Full Art illustration</option>
                  </select>
                </div>
              )}
              <div className={styles.row}>
                <div className={styles.field}>
                  <label htmlFor="pk-type">Energy type</label>
                  <select id="pk-type" value={card.type} onChange={(e) => set("type", e.target.value as PokemonCard["type"])}>
                    {availableTypes(card.stage, card.scarletVariation, card.xyBlackWhiteVariation, card.era, card.exEraVariation, card.exSecondaryType).map((v) => (
                      <option key={v} value={v}>
                        {labels[v]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.field}>
                  <label htmlFor="pk-stage">Stage</label>
                  <select
                    id="pk-stage"
                    value={card.stage}
                    onChange={(e) => {
                      const stage = e.target.value as PokemonCard["stage"];
                      setCard((old) => {
                        const scarletVariation = scarletVariationsForStage(stage).includes(old.scarletVariation) ? old.scarletVariation : "standard";
                        const exSecondaryType = old.era === "ex" && (stage === "basic" || stage === "stage1" || stage === "stage2") ? old.exSecondaryType : "none";
                        const exEraVariation = old.era === "ex" && exEraVariationsForStage(stage, exSecondaryType).includes(old.exEraVariation) ? old.exEraVariation : "standard";
                        const types = availableTypes(stage, scarletVariation, old.xyBlackWhiteVariation, old.era, exEraVariation, exSecondaryType);
                        return { ...old, stage, scarletVariation, exEraVariation, exSecondaryType, type: types.includes(old.type) ? old.type : (types[0] ?? "colorless") };
                      });
                    }}
                  >
                    {availableStages(card.era).map((v) => (
                      <option key={v} value={v}>
                        {stageLabels[v]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {supportsScarletVariation(card) && (
                <div className={styles.field}>
                  <label htmlFor="pk-scarlet-variation">Era variation</label>
                  <select
                    id="pk-scarlet-variation"
                    value={card.scarletVariation}
                    onChange={(e) => {
                      const scarletVariation = e.target.value as PokemonCard["scarletVariation"];
                      setCard((old) => ({
                        ...old,
                        scarletVariation,
                        exVariation: scarletVariation === "standard" ? old.exVariation : "standard",
                        type: availableTypes(old.stage, scarletVariation, old.xyBlackWhiteVariation, old.era, old.exEraVariation, old.exSecondaryType).includes(old.type) ? old.type : "colorless",
                      }));
                    }}
                  >
                    <option value="standard">Standard</option>
                    {(card.stage === "basic" || card.stage === "exBasic") && <option value="ancient">Ancient</option>}
                    {(card.stage === "basic" || card.stage === "exBasic") && <option value="future">Future</option>}
                    {isStandardExStage(card.stage) && <option value="stellarTera">Stellar Tera</option>}
                  </select>
                </div>
              )}
              {isXyBlackWhiteExStage(card.stage) && (
                <div className={styles.field}>
                  <label htmlFor="pk-xybw-variation">Pokémon-EX variation</label>
                  <select
                    id="pk-xybw-variation"
                    value={card.xyBlackWhiteVariation}
                    onChange={(e) => {
                      const xyBlackWhiteVariation = e.target.value as PokemonCard["xyBlackWhiteVariation"];
                      setCard((old) => ({
                        ...old,
                        xyBlackWhiteVariation,
                        type: availableTypes(old.stage, old.scarletVariation, xyBlackWhiteVariation, old.era, old.exEraVariation, old.exSecondaryType).includes(old.type) ? old.type : "colorless",
                      }));
                    }}
                  >
                    <option value="standard">Standard Pokémon-EX</option>
                    <option value="teamPlasma">Team Plasma Pokémon-EX</option>
                  </select>
                </div>
              )}
              {advanced && card.era === "ex" && (card.stage === "basic" || card.stage === "stage1" || card.stage === "stage2") && (
                <div className={styles.field}>
                  <label htmlFor="pk-ex-secondary-type">Secondary type</label>
                  <select
                    id="pk-ex-secondary-type"
                    value={card.exSecondaryType}
                    onChange={(e) => {
                      const exSecondaryType = e.target.value as PokemonCard["exSecondaryType"];
                      setCard((old) => {
                        const exEraVariation = exEraVariationsForStage(old.stage, exSecondaryType).includes(old.exEraVariation) ? old.exEraVariation : "standard";
                        const types = availableTypes(old.stage, old.scarletVariation, old.xyBlackWhiteVariation, old.era, exEraVariation, exSecondaryType);
                        return { ...old, exSecondaryType, exEraVariation, type: types.includes(old.type) ? old.type : (types[0] ?? "colorless") };
                      });
                    }}
                  >
                    <option value="none">None</option>
                    <option value="dark">Darkness</option>
                    <option value="metal">Metal</option>
                  </select>
                </div>
              )}
              {advanced && card.era === "ex" && (
                <div className={styles.field}>
                  <label htmlFor="pk-ex-era-variation">EX-era variation</label>
                  <select
                    id="pk-ex-era-variation"
                    value={card.exEraVariation}
                    onChange={(e) => {
                      const exEraVariation = e.target.value as PokemonCard["exEraVariation"];
                      setCard((old) => {
                        const types = availableTypes(old.stage, old.scarletVariation, old.xyBlackWhiteVariation, old.era, exEraVariation, old.exSecondaryType);
                        return { ...old, exEraVariation, type: types.includes(old.type) ? old.type : (types[0] ?? "colorless") };
                      });
                    }}
                  >
                    {exEraVariationsForStage(card.stage, card.exSecondaryType).map((value) => (
                      <option key={value} value={value}>
                        {{
                          standard: "Standard",
                          deltaSpecies: "Delta Species",
                          goldStar: "Gold Star",
                          deltaGoldStar: "Delta Gold Star",
                          holonEnergy: "Holon Energy",
                          holonRainbow: "Holon Rainbow",
                          teamAqua: "Team Aqua",
                          teamMagma: "Team Magma",
                          teamRocket: "Team Rocket",
                        }[value]}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {isGxStage(card.stage) && (
                <div className={styles.field}>
                  <label htmlFor="pk-gx-style">GX frame style</label>
                  <select id="pk-gx-style" value={card.gxStyle} onChange={(e) => set("gxStyle", e.target.value as PokemonCard["gxStyle"])}>
                    <option value="standard">Standard GX</option>
                    <option value="fullArt">Full Art GX</option>
                  </select>
                </div>
              )}
              {card.stage === "v" && (
                <div className={styles.field}>
                  <label htmlFor="pk-v-style">V frame style</label>
                  <select id="pk-v-style" value={card.vStyle} onChange={(e) => set("vStyle", e.target.value as PokemonCard["vStyle"])}>
                    <option value="fullArt">Full Art</option>
                    <option value="goldenFullArt">Golden Full Art</option>
                  </select>
                </div>
              )}
              {card.stage === "vmax" && (
                <div className={styles.field}>
                  <label htmlFor="pk-vmax-variation">VMAX variation</label>
                  <select id="pk-vmax-variation" value={card.vmaxVariation} onChange={(e) => set("vmaxVariation", e.target.value as PokemonCard["vmaxVariation"])}>
                    <option value="dynamax">Dynamax</option>
                    <option value="gigantamax">Gigantamax</option>
                  </select>
                </div>
              )}
              {card.stage === "vstar" && (
                <div className={styles.field}>
                  <label htmlFor="pk-vstar-style">VSTAR frame style</label>
                  <select id="pk-vstar-style" value={card.vstarStyle} onChange={(e) => set("vstarStyle", e.target.value as PokemonCard["vstarStyle"])}>
                    <option value="standard">Standard VSTAR</option>
                    <option value="fullArt">Full Art VSTAR</option>
                  </select>
                </div>
              )}
              {card.era === "scarletAndViolet" && isStandardExStage(card.stage) && card.scarletVariation === "standard" && (
                <div className={styles.field}>
                  <label htmlFor="pk-ex-variation">ex frame style</label>
                  <select
                    id="pk-ex-variation"
                    value={card.exVariation}
                    onChange={(e) => {
                      const exVariation = e.target.value as PokemonCard["exVariation"];
                      setCard((old) => ({ ...old, exVariation, scarletVariation: "standard", illustrationStyle: exVariation === "tera" ? "standard" : old.illustrationStyle }));
                    }}
                  >
                    <option value="standard">Standard ex</option>
                    <option value="tera">Tera ex</option>
                  </select>
                </div>
              )}
              <div className={styles.row}>
                {text("name", "Pokémon name")}
                {text("hp", "HP")}
              </div>
              {advanced && (
                <div className={styles.row}>
                  {text("subname", "Subname")}
                  {text("suffix", "Suffix")}
                </div>
              )}
              {advanced && (
              <fieldset>
                <legend>Name formatting</legend>
                <div className={styles.row}>
                  <div className={styles.field}>
                    <label htmlFor="pk-name-color">Color</label>
                    <input id="pk-name-color" type="color" value={card.nameColor} onChange={(e) => set("nameColor", e.target.value)} />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="pk-name-size">Size ({card.nameSize}px)</label>
                    <input id="pk-name-size" type="range" min="28" max="58" value={card.nameSize} onChange={(e) => set("nameSize", Number(e.target.value))} />
                  </div>
                </div>
                <div className={styles.checks}>
                  <label>
                    <input type="checkbox" checked={card.nameBold} onChange={(e) => set("nameBold", e.target.checked)} /> Bold
                  </label>
                  <label>
                    <input type="checkbox" checked={card.nameItalic} onChange={(e) => set("nameItalic", e.target.checked)} /> Italic
                  </label>
                </div>
              </fieldset>
              )}
              {isEvolvedStage(card.stage) && (
                <>
                  {text("evolvesFrom", "Evolves from")}
                  <EvolutionArtworkControls card={card} art={evolutionArt} set={set} choose={chooseEvolution} remove={removeEvolution} />
                </>
              )}
              <details className={shared.sectionGroup} open>
                <summary className={shared.sectionHeader}>
                  <h2>Ability & attacks</h2>
                  <span aria-hidden="true">03</span>
                </summary>
                <Collapse title="Ability" hint={card.abilityName}>
                  {text("abilityName", "Ability name")}
                  {text("abilityText", "Ability text", true)}
                </Collapse>
                <MoveFields number={1} card={card} set={set} />
                <MoveFields number={2} card={card} set={set} />
                {isGxStage(card.stage) && <GxMoveFields card={card} set={set} />}
                {card.stage === "vstar" && <VstarPowerFields card={card} set={set} />}
              </details>
              <EditorSection number="04" title="Card details" classes={shared} />
              <div className={styles.row}>
                <TypeSelect label="Weakness" value={card.weakness} onChange={(v) => set("weakness", v)} />
                {text("weaknessAmount", "Weakness modifier")}
              </div>
              <div className={styles.row}>
                <div className={styles.field}>
                  <label htmlFor="pk-resistance">Resistance</label>
                  <select id="pk-resistance" value={card.resistance} onChange={(e) => set("resistance", e.target.value as PokemonCard["resistance"])}>
                    <option value="none">None</option>
                    {pokemonTypes.map((v) => (
                      <option key={v} value={v}>
                        {labels[v]}
                      </option>
                    ))}
                  </select>
                </div>
                {text("resistanceAmount", "Resistance modifier")}
              </div>
              <div className={styles.row}>
                <div className={styles.field}>
                  <label htmlFor="pk-retreat">Retreat cost</label>
                  <select id="pk-retreat" value={card.retreat} onChange={(e) => set("retreat", Number(e.target.value))}>
                    {[0, 1, 2, 3, 4].map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </div>
                <TypeSelect label="Retreat energy" value={card.retreatType} onChange={(v) => set("retreatType", v)} />
              </div>
              {card.stage !== "v" &&
                card.stage !== "vmax" &&
                card.stage !== "vstar" &&
                !isExStage(card.stage) &&
                !isLegacyExStage(card.stage) &&
                !isXyBlackWhiteExStage(card.stage) &&
                !isXyBlackWhiteMegaStage(card.stage) &&
                !isGxStage(card.stage) &&
                card.era !== "ex" &&
                card.era !== "exECard" &&
                card.illustrationStyle !== "fullArt" && (
                <>
                  {advanced && <DexFields card={card} set={set} />}
                  {text("flavorText", "Flavor text", true)}
                </>
              )}
              <CollectorFields card={card} set={set} advanced={advanced} />
            </>
          ) : (
            <NonPokemonControls
              card={card}
              set={set}
              advanced={advanced}
            />
          )}
          <AdvancedHint advanced={advanced} onChange={setAdvanced} examples="card number, set total, Pokédex info or name formatting" classes={shared} />
          <button className={styles.reset} type="button" onClick={() => setCard({ ...defaults })}>
            Reset card
          </button>
        </section>
        <section className={styles.preview}>
          <div className={styles.previewHeader}>
            <h2>Live preview</h2>
            <span>
              {card.supertype === "pokemon"
                ? `${eraLabels[card.era]} · ${labels[card.type]} · ${stageLabels[card.stage]}${pokemonPreviewSuffix(card)}`
                : card.supertype === "trainer"
                  ? trainerTypeLabels[card.trainerType] + (card.trainerStyle !== "standard" ? ` · ${trainerFrameStyleLabels[card.trainerStyle]}` : "")
                  : energyCardTypeLabels[card.energyCardType]}
            </span>
          </div>
          <div className={styles.stage} ref={stage}>
            <canvas ref={canvas} width={747} height={1038}>
              Canvas preview unavailable.
            </canvas>
          </div>
          <p role="status" className={styles.previewStatus}>{error || status}</p>
          <button type="button" className={styles.primary} disabled={busy || !!error} onClick={() => void download()}>
            {busy ? "Working…" : size === "jumbo" ? "Download 300 PPI jumbo PNG" : "Download 300 PPI PNG"}
          </button>
          <details className={styles.optional}>
            <summary>Export options</summary>
            <div className={styles.field}>
              <label htmlFor="pk-size">Card size</label>
              <select id="pk-size" value={size} onChange={(e) => setSize(e.target.value as PokemonSize)}>
                <option value="standard">Standard — {POKEMON_SIZES.standard.widthMm} × {POKEMON_SIZES.standard.heightMm} mm</option>
                <option value="jumbo">Jumbo — {POKEMON_SIZES.jumbo.widthMm} × {POKEMON_SIZES.jumbo.heightMm} mm</option>
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="pk-bleed">Print bleed</label>
              <select id="pk-bleed" value={bleedChoice} onChange={(e) => isBleedChoice(e.target.value) && setBleedChoice(e.target.value)}>
                {BLEED_CHOICES.map((choice) => {
                  const g = pokemonPrintGeometry(bleedSettings(choice).bleed, size);
                  return (
                    <option key={choice} value={choice}>
                      {bleedChoiceLabel(choice, g.widthMm, g.heightMm)}
                    </option>
                  );
                })}
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="pk-lift">Clear sticker shadow lift</label>
              <select id="pk-lift" value={lift} onChange={(e) => setLift(Number(e.target.value) as ShadowLevel)}>
                {SHADOW_LEVELS.map((value) => (
                  <option key={value} value={value}>
                    {shadowLevelLabel(value)}
                  </option>
                ))}
              </select>
            </div>
            {lift > 0 && (
              <div className={styles.field}>
                <label htmlFor="pk-lift-scope">Apply lift to</label>
                <select id="pk-lift-scope" value={liftScope} onChange={(e) => setLiftScope(isShadowScope(e.target.value) ? e.target.value : DEFAULT_SHADOW_SCOPE)}>
                  <option value="art">Artwork only (text and frame unchanged)</option>
                  <option value="card">Entire card</option>
                </select>
              </div>
            )}
            {lift > 0 && (
              <fieldset>
                <legend>Show the lift in the preview?</legend>
                <label className={styles.checks}>
                  <input type="radio" name="pk-lift-preview" checked={!liftPreview} onChange={() => setLiftPreview(false)} />
                  No (preview shows the normal card)
                </label>
                <label className={styles.checks}>
                  <input type="radio" name="pk-lift-preview" checked={liftPreview} onChange={() => setLiftPreview(true)} />
                  Yes (preview only; it can look lighter on screen)
                </label>
              </fieldset>
            )}
            {lift > 0 && <p className={styles.note}>Lightens and spreads apart only the dark tones in the downloaded PNG so fine detail does not clog when printed on clear sticker paper; midtones and bright areas are not changed. The preview stays unchanged. Use the Card Sheet Maker test sheet to choose a level, and do not apply a lift again in the sheet maker or PDF combiner.</p>}
            <p className={styles.note}>
              {geometry.width} × {geometry.height} pixels · 300 PPI. Trim size: {sizeMm.widthMm} × {sizeMm.heightMm} mm.
            </p>
            {size === "jumbo" && (
              <p className={styles.note}>
                Jumbo draws the text, outlines and your artwork directly at the larger size, so they stay sharp. The card frame and icons are fixed-size graphics and are enlarged about 2.1×, so frame textures and small icons are softer than on a standard card.
              </p>
            )}
            {bleed > 0 && <p className={styles.note}>Bleed repeats the border’s edge pixels outward and squares off the corners; it is not original extended artwork. Card contents stay the same size.</p>}
            <button type="button" className={styles.reset} aria-expanded={splitOpen} onClick={() => (splitOpen ? splitAnchor.current?.scrollIntoView({ block: "start" }) : setSplitOpen(true))}>
              Split into a card grid…
            </button>
            <p className={styles.note}>Includes Pokémon, Trainer, and Energy card families.</p>
          </details>
        </section>
      </div>
      <div ref={splitAnchor}>
        {splitOpen && (
          <SplitPanel
            game="pokemon"
            art={art}
            design={splitDesign}
            details={{
              title: card.name,
              titleRight: card.supertype === "pokemon" && card.hp ? `HP ${card.hp}` : "",
              footer: card.supertype === "pokemon" ? card.move1Name : "",
              footerRight: card.supertype === "pokemon" ? card.move1Damage : "",
            }}
            textFields={[
              { key: "name", label: "Name", value: card.name },
              ...(card.supertype === "pokemon"
                ? [
                    { key: "hp", label: "HP", value: card.hp },
                    { key: "move1Name", label: "First attack", value: card.move1Name },
                    { key: "move1Damage", label: "First attack damage", value: card.move1Damage },
                  ]
                : []),
            ]}
            fontFamily="PokemonGill,Arial,sans-serif"
            renderOverlay={renderSplitOverlay}
            /* How wide each era's plain outer border is on its 745 px frames, so none of the card-type colour comes with it. */
            borderShare={(card.supertype !== "pokemon" ? 29 : card.era === "ex" || card.era === "exECard" ? 26 : card.era === "xAndYBlackAndWhite" ? 31 : 29) / 745}
            title={card.name}
            framedBleed={(target, trim, clean, splitBleed) => composePokemonBleed(target, trim, clean, pokemonPrintGeometry(splitBleed))}
            simpleNote="Uneven grids show the card border with your name, HP and first attack, because the card frame would distort."
            windowNote="This card style shows art only in its window. Choose a Full Art style to see more of the picture."
            onChooseArt={(file) => void choose(file)}
            busy={busy}
            onClose={() => setSplitOpen(false)}
          />
        )}
      </div>
      {/* The floating single-card thumbnail would cover the grid preview. */}
      {!splitOpen && <PreviewDock source={canvas} stage={stage} classes={shared} />}
    </main>
  );
}
function CollectorFields({ card, set, advanced }: { card: PokemonCard; set: Setter; advanced: boolean }) {
  return (
    <details open>
      <summary>Collector details</summary>
      <div className={styles.field}>
        <label htmlFor="pk-illustrator">Illustrator</label>
        <input id="pk-illustrator" value={card.illustrator} maxLength={60} onChange={(e) => set("illustrator", e.target.value)} />
      </div>
      <div className={styles.row}>
        <div className={styles.field}>
          <label htmlFor="pk-set-code">Set code</label>
          <input id="pk-set-code" value={card.setCode} maxLength={16} onChange={(e) => set("setCode", e.target.value)} />
        </div>
        {advanced && (
          <div className={styles.field}>
            <label htmlFor="pk-card-number">Card number</label>
            <input id="pk-card-number" value={card.cardNumber} maxLength={12} onChange={(e) => set("cardNumber", e.target.value)} />
          </div>
        )}
      </div>
      {advanced && (
        <>
      <div className={styles.row}>
        <div className={styles.field}>
          <label htmlFor="pk-set-total">Set total</label>
          <input id="pk-set-total" value={card.setTotal} maxLength={12} onChange={(e) => set("setTotal", e.target.value)} />
        </div>
        <div className={styles.field}>
          <label htmlFor="pk-regulation-letter">Regulation letter</label>
          <input id="pk-regulation-letter" value={card.regulationLetter} maxLength={1} onChange={(e) => set("regulationLetter", e.target.value)} />
        </div>
      </div>
      <div className={styles.checks}>
        <label>
          <input type="checkbox" checked={card.showRegulation} onChange={(e) => set("showRegulation", e.target.checked)} /> Show regulation mark
        </label>
      </div>
      <div className={styles.row}>
        <div className={styles.field}>
          <label htmlFor="pk-set-mark">Set mark</label>
          <select id="pk-set-mark" value={card.setMark} onChange={(e) => set("setMark", e.target.value as PokemonCard["setMark"])}>
            <option value="none">None</option>
            <option value="era">Era mark</option>
          </select>
        </div>
        <div className={styles.field}>
          <label htmlFor="pk-rarity">Rarity symbol</label>
          <select id="pk-rarity" value={card.rarity} onChange={(e) => set("rarity", e.target.value as PokemonCard["rarity"])}>
            <option value="none">None</option>
            <option value="common">Common</option>
            <option value="uncommon">Uncommon</option>
            <option value="rare">Rare</option>
          </select>
        </div>
      </div>
        </>
      )}
      <CopyrightField card={card} set={set} />
    </details>
  );
}
function CopyrightField({ card, set }: { card: PokemonCard; set: Setter }) {
  return (
    <div className={styles.field}>
      <label htmlFor="pk-copyright">Copyright line</label>
      <input id="pk-copyright" value={card.copyrightText} maxLength={120} onChange={(e) => set("copyrightText", e.target.value)} />
      <p className={styles.note}>Leave blank for a clean bottom border.</p>
    </div>
  );
}
function EvolutionArtworkControls({
  card,
  art,
  set,
  choose,
  remove,
}: {
  card: PokemonCard;
  art: ImageBitmap | null;
  set: Setter;
  choose: (file?: File) => Promise<void>;
  remove: () => void;
}) {
  return (
    <div className={styles.upload}>
      <label htmlFor="pk-evolution-art">Pre-evolution artwork (optional)</label>
      <input
        id="pk-evolution-art"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <p>Shown inside the card&apos;s Stage portrait window. The evolution name remains available without an image.</p>
      {art && (
        <>
          <p>Drag the portrait on the card preview to move it, or pinch with two fingers to zoom.</p>
          <div className={styles.field}>
            <label htmlFor="pk-evolution-zoom">Zoom: {Math.round(card.evolutionArtZoom * 100)}%</label>
            <input id="pk-evolution-zoom" type="range" min="1" max="4" step=".01" value={card.evolutionArtZoom} onChange={(e) => set("evolutionArtZoom", Number(e.target.value))} />
          </div>
          <CropSliders>
            <div className={styles.field}>
              <label htmlFor="pk-evolution-x">Horizontal crop: {Math.round(card.evolutionArtX * 100)}%</label>
              <input id="pk-evolution-x" type="range" min="0" max="1" step=".01" value={card.evolutionArtX} onChange={(e) => set("evolutionArtX", Number(e.target.value))} />
            </div>
            <div className={styles.field}>
              <label htmlFor="pk-evolution-y">Vertical crop: {Math.round(card.evolutionArtY * 100)}%</label>
              <input id="pk-evolution-y" type="range" min="0" max="1" step=".01" value={card.evolutionArtY} onChange={(e) => set("evolutionArtY", Number(e.target.value))} />
            </div>
          </CropSliders>
          <button type="button" onClick={remove}>
            Remove pre-evolution artwork
          </button>
        </>
      )}
    </div>
  );
}
function NonPokemonControls({
  card,
  set,
  advanced,
}: {
  advanced: boolean;
  card: PokemonCard;
  set: Setter;
}) {
  const named = card.supertype === "trainer" || card.energyCardType === "special";
  return (
    <>
      <div className={styles.row}>
        {card.supertype === "trainer" ? (
          <div className={styles.field}>
            <label htmlFor="pk-trainer-type">Trainer type</label>
            <select id="pk-trainer-type" value={card.trainerType} onChange={(e) => set("trainerType", e.target.value as PokemonCard["trainerType"])}>
              {(["item", "tool", "supporter", "stadium"] as const).map((value) => (
                <option key={value} value={value}>
                  {trainerTypeLabels[value]}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className={styles.field}>
            <label htmlFor="pk-energy-card-type">Energy card type</label>
            <select id="pk-energy-card-type" value={card.energyCardType} onChange={(e) => set("energyCardType", e.target.value as PokemonCard["energyCardType"])}>
              {(["base", "special"] as const).map((value) => (
                <option key={value} value={value}>
                  {energyCardTypeLabels[value]}
                </option>
              ))}
            </select>
          </div>
        )}
        {card.supertype === "energy" && <TypeSelect label="Energy symbol" value={card.energySymbol} onChange={(value) => set("energySymbol", value)} />}
      </div>
      {card.supertype === "trainer" && (
        <div className={styles.field}>
          <label htmlFor="pk-trainer-style">Trainer frame</label>
          <select id="pk-trainer-style" value={card.trainerStyle} onChange={(e) => set("trainerStyle", e.target.value as PokemonCard["trainerStyle"])}>
            {(Object.keys(trainerFrameStyleLabels) as PokemonCard["trainerStyle"][]).map((value) => (
              <option key={value} value={value}>
                {trainerFrameStyleLabels[value]}
              </option>
            ))}
          </select>
        </div>
      )}
      {card.supertype === "energy" && card.energyCardType === "special" && (
        <div className={styles.field}>
          <label htmlFor="pk-energy-style">Energy frame</label>
          <select id="pk-energy-style" value={card.energyStyle} onChange={(e) => set("energyStyle", e.target.value as PokemonCard["energyStyle"])}>
            {(Object.keys(trainerFrameStyleLabels) as PokemonCard["energyStyle"][]).map((value) => (
              <option key={value} value={value}>
                {trainerFrameStyleLabels[value]}
              </option>
            ))}
          </select>
        </div>
      )}
      {card.supertype === "energy" && card.energyCardType === "special" && (
        <div className={styles.field}>
          <label htmlFor="pk-energy-symbol-count">Energy symbols</label>
          <select id="pk-energy-symbol-count" value={card.energySymbolAmount} onChange={(e) => set("energySymbolAmount", Number(e.target.value))}>
            {[1, 2, 3, 4].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
      )}
      {named && (
        <>
          <div className={styles.field}>
            <label htmlFor="pk-name">Card name</label>
            <input id="pk-name" value={card.name} maxLength={60} onChange={(e) => set("name", e.target.value)} />
          </div>
          {advanced && (
          <fieldset>
            <legend>Name formatting</legend>
            <div className={styles.row}>
              <div className={styles.field}>
                <label htmlFor="pk-name-color">Color</label>
                <input id="pk-name-color" type="color" value={card.nameColor} onChange={(e) => set("nameColor", e.target.value)} />
              </div>
              <div className={styles.field}>
                <label htmlFor="pk-name-size">Size ({card.nameSize}px)</label>
                <input id="pk-name-size" type="range" min="28" max="58" value={card.nameSize} onChange={(e) => set("nameSize", Number(e.target.value))} />
              </div>
            </div>
            <div className={styles.checks}>
              <label>
                <input type="checkbox" checked={card.nameBold} onChange={(e) => set("nameBold", e.target.checked)} /> Bold
              </label>
              <label>
                <input type="checkbox" checked={card.nameItalic} onChange={(e) => set("nameItalic", e.target.checked)} /> Italic
              </label>
            </div>
          </fieldset>
          )}
          <div className={styles.field}>
            <label htmlFor="pk-description">Card text</label>
            <textarea id="pk-description" value={card.description} maxLength={520} rows={6} onChange={(e) => set("description", e.target.value)} />
          </div>
        </>
      )}
      {card.energyCardType !== "base" || card.supertype === "trainer" ? <CollectorFields card={card} set={set} advanced={advanced} /> : <CopyrightField card={card} set={set} />}
    </>
  );
}
type Setter = <K extends keyof PokemonCard>(key: K, value: PokemonCard[K]) => void;
function CropSliders({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <label className={shared.checkbox}>
        <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />
        Show horizontal and vertical sliders
      </label>
      {shown && children}
    </>
  );
}
function ArtworkControls({
  card,
  set,
  art,
  choose,
  removeArt,
}: {
  card: PokemonCard;
  set: Setter;
  art: ImageBitmap | null;
  choose: (file?: File) => Promise<void>;
  removeArt: () => void;
}) {
  return (
    <div className={styles.upload}>
      <label htmlFor="pk-art">Choose artwork</label>
      <input
        id="pk-art"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <p>PNG, JPEG or WebP · up to 10 MB and 16 megapixels.</p>
      {art && (
        <>
          <p>Drag the artwork on the card preview to move it, or pinch with two fingers to zoom.</p>
          <div className={styles.field}>
            <label htmlFor="pk-zoom">Zoom: {Math.round(card.artZoom * 100)}%</label>
            <input id="pk-zoom" type="range" min="1" max="4" step=".01" value={card.artZoom} onChange={(e) => set("artZoom", Number(e.target.value))} />
          </div>
          <CropSliders>
            <div className={styles.field}>
              <label htmlFor="pk-x">Horizontal crop: {Math.round(card.artX * 100)}%</label>
              <input id="pk-x" type="range" min="0" max="1" step=".01" value={card.artX} onChange={(e) => set("artX", Number(e.target.value))} />
            </div>
            <div className={styles.field}>
              <label htmlFor="pk-y">Vertical crop: {Math.round(card.artY * 100)}%</label>
              <input id="pk-y" type="range" min="0" max="1" step=".01" value={card.artY} onChange={(e) => set("artY", Number(e.target.value))} />
            </div>
          </CropSliders>
          <button type="button" onClick={removeArt}>
            Remove artwork
          </button>
        </>
      )}
    </div>
  );
}
function TypeSelect({ label, value, onChange }: { label: string; value: PokemonCard["type"]; onChange: (v: PokemonCard["type"]) => void }) {
  const id = `pk-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as PokemonCard["type"])}>
        {pokemonTypes.map((v) => (
          <option key={v} value={v}>
            {labels[v]}
          </option>
        ))}
      </select>
    </div>
  );
}
function DexFields({ card, set }: { card: PokemonCard; set: Setter }) {
  return (
    <fieldset>
      <legend>Pokédex information</legend>
      <div className={styles.field}>
        <label htmlFor="pk-dex-mode">Units and formatting</label>
        <select id="pk-dex-mode" value={card.dexMode} onChange={(e) => set("dexMode", e.target.value as PokemonCard["dexMode"])}>
          <option value="imperial">Imperial</option>
          <option value="metric">Metric</option>
          <option value="custom">Custom text</option>
        </select>
      </div>
      {card.dexMode === "custom" ? (
        <div className={styles.field}>
          <label htmlFor="pk-dex-custom">Custom Pokédex line</label>
          <input id="pk-dex-custom" value={card.dexStats} maxLength={100} onChange={(e) => set("dexStats", e.target.value)} />
        </div>
      ) : (
        <>
          <div className={styles.row}>
            <div className={styles.field}>
              <label htmlFor="pk-dex-number">Number</label>
              <input id="pk-dex-number" value={card.dexNumber} maxLength={8} onChange={(e) => set("dexNumber", e.target.value)} />
            </div>
            <div className={styles.field}>
              <label htmlFor="pk-dex-category">Category</label>
              <input id="pk-dex-category" value={card.dexCategory} maxLength={28} onChange={(e) => set("dexCategory", e.target.value)} />
            </div>
          </div>
          <div className={styles.row}>
            <div className={styles.field}>
              <label htmlFor="pk-dex-height">Height ({card.dexMode === "metric" ? "m" : "ft/in"})</label>
              <input id="pk-dex-height" value={card.dexHeight} maxLength={14} onChange={(e) => set("dexHeight", e.target.value)} />
            </div>
            <div className={styles.field}>
              <label htmlFor="pk-dex-weight">Weight ({card.dexMode === "metric" ? "kg" : "lbs."})</label>
              <input id="pk-dex-weight" value={card.dexWeight} maxLength={14} onChange={(e) => set("dexWeight", e.target.value)} />
            </div>
          </div>
        </>
      )}
    </fieldset>
  );
}
/** A titled block of controls that folds away; `hint` shows beside the title so a folded block still says what it holds. */
function Collapse({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <details className={shared.collapse} open>
      <summary>
        <span>{title}</span>
        {hint && <small>{hint}</small>}
      </summary>
      <div className={shared.collapseBody}>{children}</div>
    </details>
  );
}
function MoveFields({ number, card, set }: { number: 1 | 2; card: PokemonCard; set: Setter }) {
  const prefix = `move${number}` as const,
    energyKey = `${prefix}Energy` as const,
    energy = card[energyKey];
  function setEnergy(index: number, value: string) {
    const next = [...energy];
    if (value === "none") next.splice(index, 1);
    else next[index] = value as PokemonCard["type"];
    set(energyKey, next);
  }
  return (
    <Collapse title={`Attack ${number}`} hint={[card[`${prefix}Name`], card[`${prefix}Damage`]].filter(Boolean).join(" · ")}>
      <div className={styles.row}>
        <div className={styles.field}>
          <label>Name</label>
          <input value={card[`${prefix}Name`]} onChange={(e) => set(`${prefix}Name`, e.target.value)} />
        </div>
        <div className={styles.field}>
          <label>Damage</label>
          <input value={card[`${prefix}Damage`]} onChange={(e) => set(`${prefix}Damage`, e.target.value)} />
        </div>
      </div>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>Energy cost</span>
        <div className={styles.energySlots}>
          {[0, 1, 2, 3].map((index) => (
            <select
              key={index}
              aria-label={`Attack ${number} energy ${index + 1}`}
              value={energy[index] ?? "none"}
              disabled={index > energy.length}
              onChange={(e) => setEnergy(index, e.target.value)}
            >
              <option value="none">None</option>
              {pokemonTypes.map((v) => (
                <option key={v} value={v}>
                  {labels[v]}
                </option>
              ))}
            </select>
          ))}
        </div>
      </div>
      <div className={styles.field}>
        <label>Description</label>
        <textarea rows={2} value={card[`${prefix}Text`]} onChange={(e) => set(`${prefix}Text`, e.target.value)} />
      </div>
    </Collapse>
  );
}

function GxMoveFields({ card, set }: { card: PokemonCard; set: Setter }) {
  function setEnergy(index: number, value: string) {
    const next = [...card.gxMoveEnergy];
    if (value === "none") next.splice(index, 1);
    else next[index] = value as PokemonCard["type"];
    set("gxMoveEnergy", next);
  }
  return (
    <Collapse title="GX attack" hint={[card.gxMoveName, card.gxMoveDamage].filter(Boolean).join(" · ")}>
      <div className={styles.row}>
        <div className={styles.field}>
          <label htmlFor="pk-gx-move-name">Name (GX symbol added automatically)</label>
          <input id="pk-gx-move-name" value={card.gxMoveName} onChange={(e) => set("gxMoveName", e.target.value)} />
        </div>
        <div className={styles.field}>
          <label htmlFor="pk-gx-move-damage">Damage</label>
          <input id="pk-gx-move-damage" value={card.gxMoveDamage} onChange={(e) => set("gxMoveDamage", e.target.value)} />
        </div>
      </div>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>Energy cost</span>
        <div className={styles.energySlots}>
          {[0, 1, 2, 3].map((index) => (
            <select
              key={index}
              aria-label={`GX attack energy ${index + 1}`}
              value={card.gxMoveEnergy[index] ?? "none"}
              disabled={index > card.gxMoveEnergy.length}
              onChange={(e) => setEnergy(index, e.target.value)}
            >
              <option value="none">None</option>
              {pokemonTypes.map((type) => (
                <option key={type} value={type}>
                  {labels[type]}
                </option>
              ))}
            </select>
          ))}
        </div>
      </div>
      <div className={styles.field}>
        <label htmlFor="pk-gx-move-text">Description</label>
        <textarea id="pk-gx-move-text" rows={2} value={card.gxMoveText} onChange={(e) => set("gxMoveText", e.target.value)} />
      </div>
    </Collapse>
  );
}

function VstarPowerFields({ card, set }: { card: PokemonCard; set: Setter }) {
  function setEnergy(index: number, value: string) {
    const next = [...card.vstarPowerEnergy];
    if (value === "none") next.splice(index, 1);
    else next[index] = value as PokemonCard["type"];
    set("vstarPowerEnergy", next);
  }
  return (
    <Collapse title="VSTAR Power" hint={card.vstarPowerName}>
      <div className={styles.field}>
        <label htmlFor="pk-vstar-power-type">Power type</label>
        <select id="pk-vstar-power-type" value={card.vstarPowerType} onChange={(e) => set("vstarPowerType", e.target.value as PokemonCard["vstarPowerType"])}>
          <option value="ability">Ability</option>
          <option value="attack">Attack</option>
        </select>
      </div>
      <div className={styles.row}>
        <div className={styles.field}>
          <label htmlFor="pk-vstar-power-name">Name</label>
          <input id="pk-vstar-power-name" value={card.vstarPowerName} onChange={(e) => set("vstarPowerName", e.target.value)} />
        </div>
        {card.vstarPowerType === "attack" && (
          <div className={styles.field}>
            <label htmlFor="pk-vstar-power-damage">Damage</label>
            <input id="pk-vstar-power-damage" value={card.vstarPowerDamage} onChange={(e) => set("vstarPowerDamage", e.target.value)} />
          </div>
        )}
      </div>
      {card.vstarPowerType === "attack" && (
        <div className={styles.field}>
          <span className={styles.fieldLabel}>Energy cost</span>
          <div className={styles.energySlots}>
            {[0, 1, 2, 3].map((index) => (
              <select
                key={index}
                aria-label={`VSTAR Power energy ${index + 1}`}
                value={card.vstarPowerEnergy[index] ?? "none"}
                disabled={index > card.vstarPowerEnergy.length}
                onChange={(e) => setEnergy(index, e.target.value)}
              >
                <option value="none">None</option>
                {pokemonTypes.map((type) => (
                  <option key={type} value={type}>
                    {labels[type]}
                  </option>
                ))}
              </select>
            ))}
          </div>
        </div>
      )}
      <div className={styles.field}>
        <label htmlFor="pk-vstar-power-text">Description</label>
        <textarea id="pk-vstar-power-text" rows={3} value={card.vstarPowerText} onChange={(e) => set("vstarPowerText", e.target.value)} />
      </div>
    </Collapse>
  );
}
