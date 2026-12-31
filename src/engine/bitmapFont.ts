/**
 * Renders authentic 8x8 pixel text directly from the extracted 1984 Epyx C64 charsets
 * (font_menu.png / font_track.png), tinted cleanly to any of the 16 C64 palette colors.
 */

// 8x8 C64 pixel fallbacks ONLY for punctuation slots repurposed by Epyx for flag tiles
const EXTRA_GLYPHS: Record<string, number[]> = {
  '!': [0x18, 0x18, 0x18, 0x18, 0x18, 0x00, 0x18, 0x00],
  '+': [0x00, 0x18, 0x18, 0x7e, 0x18, 0x18, 0x00, 0x00],
  ',': [0x00, 0x00, 0x00, 0x00, 0x00, 0x18, 0x18, 0x30],
  '=': [0x00, 0x00, 0x7e, 0x00, 0x7e, 0x00, 0x00, 0x00],
  '*': [0x00, 0x66, 0x3c, 0xff, 0x3c, 0x66, 0x00, 0x00],
  '"': [0x66, 0x66, 0x24, 0x00, 0x00, 0x00, 0x00, 0x00],
  '>': [0x00, 0x30, 0x18, 0x0c, 0x18, 0x30, 0x00, 0x00],
  '<': [0x00, 0x0c, 0x18, 0x30, 0x18, 0x0c, 0x00, 0x00],
  '[': [0x3c, 0x30, 0x30, 0x30, 0x30, 0x30, 0x3c, 0x00],
  ']': [0x3c, 0x0c, 0x0c, 0x0c, 0x0c, 0x0c, 0x3c, 0x00],
  '%': [0x62, 0x64, 0x08, 0x10, 0x26, 0x46, 0x00, 0x00],
  'Ä': [0x66, 0x00, 0x3c, 0x66, 0x7e, 0x66, 0x66, 0x00],
  'Ö': [0x66, 0x00, 0x3c, 0x66, 0x66, 0x66, 0x3c, 0x00],
  'Ü': [0x66, 0x00, 0x66, 0x66, 0x66, 0x66, 0x3c, 0x00],
  'ß': [0x3c, 0x66, 0x6c, 0x66, 0x66, 0x6c, 0x60, 0x00],
};

// Valid ASCII glyph codes in font_menu.png ($2000) directly from the ROM
const MENU_ROM_VALID = new Set<number>([
  0x20, 0x23, 0x28, 0x29, 0x2d, 0x2e, 0x2f, 0x3a, 0x3f,
  ...Array.from({ length: 10 }, (_, i) => 0x30 + i),
  ...Array.from({ length: 26 }, (_, i) => 0x41 + i),
]);

export class BitmapFont {
  private tintedCache = new Map<string, HTMLCanvasElement>();
  private source: HTMLImageElement;

  constructor(source: HTMLImageElement) {
    this.source = source;
  }

  private getTinted(color: string): HTMLCanvasElement {
    let cached = this.tintedCache.get(color);
    if (!cached) {
      cached = document.createElement('canvas');
      cached.width = this.source.width;
      cached.height = this.source.height;
      const g = cached.getContext('2d')!;
      g.drawImage(this.source, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = color;
      g.fillRect(0, 0, cached.width, cached.height);
      this.tintedCache.set(color, cached);
    }
    return cached;
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    color = '#ffffff',
    scale = 1,
    align: 'left' | 'center' | 'right' = 'left'
  ): void {
    const upper = text.toUpperCase();
    const charW = 8 * scale;
    const totalW = upper.length * charW;
    let dx = Math.round(x);
    if (align === 'center') dx = Math.round(x - totalW / 2);
    else if (align === 'right') dx = Math.round(x - totalW);
    const dy = Math.round(y);
    const tinted = this.getTinted(color);

    for (let i = 0; i < upper.length; i++) {
      const ch = upper[i];
      const code = ch.charCodeAt(0);
      const px = dx + i * charW;
      if (MENU_ROM_VALID.has(code)) {
        const sx = (code % 16) * 8;
        const sy = Math.floor(code / 16) * 8;
        ctx.drawImage(tinted, sx, sy, 8, 8, px, dy, charW, charW);
      } else if (EXTRA_GLYPHS[ch]) {
        ctx.fillStyle = color;
        const rows = EXTRA_GLYPHS[ch];
        for (let r = 0; r < 8; r++) {
          const bits = rows[r];
          for (let c = 0; c < 8; c++) {
            if (bits & (0x80 >> c)) {
              ctx.fillRect(px + c * scale, dy + r * scale, scale, scale);
            }
          }
        }
      }
    }
  }
}
