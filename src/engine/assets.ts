import type { RawSidTrack, RomData } from '../types';

export interface GameAssets {
  rom: RomData;
  librarySids: Record<string, RawSidTrack>;
  images: {
    // Summer Games (1984 Epyx)
    openingBg: HTMLImageElement;
    openingSprites: HTMLImageElement;
    flags: HTMLImageElement;
    fontMenu: HTMLImageElement;
    fontTrack: HTMLImageElement;
    trackBg: HTMLImageElement;
    trackSpritesP1: HTMLImageElement;
    trackSpritesP2: HTMLImageElement;
    skeetBg: HTMLImageElement;
    skeetSprites: HTMLImageElement;
    polevaultBg: HTMLImageElement;
    polevaultVaulter: HTMLImageElement;
    polevaultPoles: HTMLImageElement;
    divingBg: HTMLImageElement;
    divingSprites: HTMLImageElement;
    gymnasticsBg: HTMLImageElement;
    gymnasticsSprites: HTMLImageElement;
    swimBg: HTMLImageElement;
    swimSprites: HTMLImageElement;
    // Winter Games (1985 Epyx)
    winterOpeningBg: HTMLImageElement;
    winterOpeningSprites: HTMLImageElement;
    winterSkiJumpBg: HTMLImageElement;
    winterSkiJumpSprites: HTMLImageElement;
    winterHotDogBg: HTMLImageElement;
    winterBobsledBg: HTMLImageElement;
    winterBiathlonBg: HTMLImageElement;
    winterSpeedBg: HTMLImageElement;
    winterSpeedSprites: HTMLImageElement;
    // Extracted Library ROM Assets
    libBruceLeeBg: HTMLImageElement;
    libParanoidBg: HTMLImageElement;
    libBoulderDashTitle: HTMLImageElement;
    libLastNinja2Hud: HTMLImageElement;
    // Verified 18-Game ROM & C64 Pixel-Art Atlases
    romBoulderDashAtlas: HTMLImageElement;
    romImpMisStrip: HTMLImageElement;
    romImpMisCover: HTMLImageElement;
    romGhostbustersStrip: HTMLImageElement;
    romBruceLeeAtlas: HTMLImageElement;
    romGianaCover: HTMLImageElement;
    romGianaAtlas: HTMLImageElement;
    romCaliSurfWave: HTMLImageElement;
    romCaliAtlas: HTMLImageElement;
    romBubbleBobbleAtlas: HTMLImageElement;
    romIkPlusAtlas: HTMLImageElement;
    romTurrican2Atlas: HTMLImageElement;
    romWizballAtlas: HTMLImageElement;
    romArchonAtlas: HTMLImageElement;
    romLn2Atlas: HTMLImageElement;
    romPiratesAtlas: HTMLImageElement;
    romDotcAtlas: HTMLImageElement;
    romScummAtlas: HTMLImageElement;
  };
}

interface InlineAssetBundle {
  rom: RomData;
  librarySids?: Record<string, RawSidTrack>;
  images: Record<string, string>;
}

declare global {
  interface Window {
    __C64_INLINE_ASSETS__?: InlineAssetBundle;
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ROM asset image: ${src.slice(0, 64)}`));
    img.src = src;
  });
}

function imgSrc(path: string): string {
  const inline = window.__C64_INLINE_ASSETS__;
  if (inline && inline.images[path]) {
    return inline.images[path];
  }
  return `/assets/${path}`;
}

async function loadRomData(): Promise<RomData> {
  if (window.__C64_INLINE_ASSETS__?.rom) {
    return window.__C64_INLINE_ASSETS__.rom;
  }
  const resp = await fetch('/assets/summer/rom_data.json');
  if (!resp.ok) {
    throw new Error(`Failed to load /assets/summer/rom_data.json (${resp.status})`);
  }
  return (await resp.json()) as RomData;
}

async function loadLibrarySids(): Promise<Record<string, RawSidTrack>> {
  if (window.__C64_INLINE_ASSETS__?.librarySids) {
    return window.__C64_INLINE_ASSETS__.librarySids;
  }
  try {
    const resp = await fetch('/assets/library/library_sids.json');
    if (!resp.ok) return {};
    return (await resp.json()) as Record<string, RawSidTrack>;
  } catch {
    return {};
  }
}

export async function loadAllAssets(): Promise<GameAssets> {
  const [
    rom,
    librarySids,
    openingBg,
    openingSprites,
    flags,
    fontMenu,
    fontTrack,
    trackBg,
    trackSpritesP1,
    trackSpritesP2,
    skeetBg,
    skeetSprites,
    polevaultBg,
    polevaultVaulter,
    polevaultPoles,
    divingBg,
    divingSprites,
    gymnasticsBg,
    gymnasticsSprites,
    swimBg,
    swimSprites,
    winterOpeningBg,
    winterOpeningSprites,
    winterSkiJumpBg,
    winterSkiJumpSprites,
    winterHotDogBg,
    winterBobsledBg,
    winterBiathlonBg,
    winterSpeedBg,
    winterSpeedSprites,
    libBruceLeeBg,
    libParanoidBg,
    libBoulderDashTitle,
    libLastNinja2Hud,
    romBoulderDashAtlas,
    romImpMisStrip,
    romImpMisCover,
    romGhostbustersStrip,
    romBruceLeeAtlas,
    romGianaCover,
    romGianaAtlas,
    romCaliSurfWave,
    romCaliAtlas,
    romBubbleBobbleAtlas,
    romIkPlusAtlas,
    romTurrican2Atlas,
    romWizballAtlas,
    romArchonAtlas,
    romLn2Atlas,
    romPiratesAtlas,
    romDotcAtlas,
    romScummAtlas,
  ] = await Promise.all([
    loadRomData(),
    loadLibrarySids(),
    loadImage(imgSrc('summer/opening_bg.png')),
    loadImage(imgSrc('summer/opening_sprites.png')),
    loadImage(imgSrc('summer/flags.png')),
    loadImage(imgSrc('summer/font_menu.png')),
    loadImage(imgSrc('summer/font_track.png')),
    loadImage(imgSrc('summer/track_bg.png')),
    loadImage(imgSrc('summer/track_sprites_p1.png')),
    loadImage(imgSrc('summer/track_sprites_p2.png')),
    loadImage(imgSrc('summer/skeet_bg.png')),
    loadImage(imgSrc('summer/skeet_sprites.png')),
    loadImage(imgSrc('summer/polevault_bg.png')),
    loadImage(imgSrc('summer/polevault_vaulter.png')),
    loadImage(imgSrc('summer/polevault_poles.png')),
    loadImage(imgSrc('summer/diving_bg.png')),
    loadImage(imgSrc('summer/diving_sprites.png')),
    loadImage(imgSrc('summer/gymnastics_bg.png')),
    loadImage(imgSrc('summer/gymnastics_sprites.png')),
    loadImage(imgSrc('summer/swim_bg.png')),
    loadImage(imgSrc('summer/swim_sprites.png')),
    loadImage(imgSrc('winter/opening_bg.png')),
    loadImage(imgSrc('winter/opening_sprites.png')),
    loadImage(imgSrc('winter/skijump_bg.png')),
    loadImage(imgSrc('winter/skijump_sprites.png')),
    loadImage(imgSrc('winter/hotdog_bg.png')),
    loadImage(imgSrc('winter/bobsled_bg.png')),
    loadImage(imgSrc('winter/biathlon_bg.png')),
    loadImage(imgSrc('winter/speed_bg.png')),
    loadImage(imgSrc('winter/speed_sprites.png')),
    loadImage(imgSrc('library/bruce_lee_bg.png')),
    loadImage(imgSrc('library/paranoid_bg.png')),
    loadImage(imgSrc('library/boulder_dash_title.png')),
    loadImage(imgSrc('library/last_ninja_2_hud.png')),
    loadImage(imgSrc('library/rom/boulder_dash_atlas.png')),
    loadImage(imgSrc('library/rom/impmis_clean_strip.png')),
    loadImage(imgSrc('library/rom/impmis_cover.png')),
    loadImage(imgSrc('library/rom/ghostbusters_clean_strip.png')),
    loadImage(imgSrc('library/rom/bruce_lee_atlas.png')),
    loadImage(imgSrc('library/rom/giana_cover.png')),
    loadImage(imgSrc('library/rom/giana_atlas.png')),
    loadImage(imgSrc('library/rom/cali_surfing_wave.png')),
    loadImage(imgSrc('library/rom/cali_atlas.png')),
    loadImage(imgSrc('library/rom/bubble_bobble_atlas.png')),
    loadImage(imgSrc('library/rom/ik_plus_atlas.png')),
    loadImage(imgSrc('library/rom/turrican_2_atlas.png')),
    loadImage(imgSrc('library/rom/wizball_atlas.png')),
    loadImage(imgSrc('library/rom/archon_atlas.png')),
    loadImage(imgSrc('library/rom/ln2_atlas.png')),
    loadImage(imgSrc('library/rom/pirates_atlas.png')),
    loadImage(imgSrc('library/rom/dotc_atlas.png')),
    loadImage(imgSrc('library/rom/scumm_atlas.png')),
  ]);

  return {
    rom,
    librarySids,
    images: {
      openingBg,
      openingSprites,
      flags,
      fontMenu,
      fontTrack,
      trackBg,
      trackSpritesP1,
      trackSpritesP2,
      skeetBg,
      skeetSprites,
      polevaultBg,
      polevaultVaulter,
      polevaultPoles,
      divingBg,
      divingSprites,
      gymnasticsBg,
      gymnasticsSprites,
      swimBg,
      swimSprites,
      winterOpeningBg,
      winterOpeningSprites,
      winterSkiJumpBg,
      winterSkiJumpSprites,
      winterHotDogBg,
      winterBobsledBg,
      winterBiathlonBg,
      winterSpeedBg,
      winterSpeedSprites,
      libBruceLeeBg,
      libParanoidBg,
      libBoulderDashTitle,
      libLastNinja2Hud,
      romBoulderDashAtlas,
      romImpMisStrip,
      romImpMisCover,
      romGhostbustersStrip,
      romBruceLeeAtlas,
      romGianaCover,
      romGianaAtlas,
      romCaliSurfWave,
      romCaliAtlas,
      romBubbleBobbleAtlas,
      romIkPlusAtlas,
      romTurrican2Atlas,
      romWizballAtlas,
      romArchonAtlas,
      romLn2Atlas,
      romPiratesAtlas,
      romDotcAtlas,
      romScummAtlas,
    },
  };
}
