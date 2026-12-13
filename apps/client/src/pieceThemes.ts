import Phaser from 'phaser';
import { COLORS } from './theme';

export type PieceThemeStyle =
  | 'glossy'
  | 'candy'
  | 'crystal'
  | 'wood'
  | 'lava'
  | 'galaxy'
  | 'pixel'
  | 'gem'
  | 'neon';

export interface PieceTheme {
  id: string;
  name: { fr: string; en: string };
  style: PieceThemeStyle;
  colors: readonly number[];
  glowTint: number;
}

export const PIECE_THEMES: ReadonlyArray<PieceTheme> = [
  {
    id: 'pastel',
    name: { fr: 'Pastel Néon', en: 'Pastel Neon' },
    style: 'glossy',
    colors: COLORS,
    glowTint: 0x7cc6fe,
  },
  {
    id: 'candy',
    name: { fr: 'Bonbons', en: 'Candy Pop' },
    style: 'candy',
    colors: [0xff5ca8, 0xff9f1c, 0x2ec4b6, 0x6c63ff, 0xffbf69, 0x80ed99, 0xff6b6b, 0xf7b2ff],
    glowTint: 0xff5ca8,
  },
  {
    id: 'ocean',
    name: { fr: 'Océan', en: 'Deep Ocean' },
    style: 'crystal',
    colors: [0x00b4d8, 0x48cae4, 0x0077b6, 0x90e0ef, 0x38b000, 0x72efdd, 0x4361ee, 0xcaf0f8],
    glowTint: 0x00b4d8,
  },
  {
    id: 'forest',
    name: { fr: 'Forêt', en: 'Forest' },
    style: 'wood',
    colors: [0x52b788, 0x95d5b2, 0xd4a373, 0xbc6c25, 0x74c69d, 0xe9c46a, 0x606c38, 0xfaedcd],
    glowTint: 0x52b788,
  },
  {
    id: 'lava',
    name: { fr: 'Volcan', en: 'Magma' },
    style: 'lava',
    colors: [0xff4d4d, 0xff9100, 0xffea00, 0xff0055, 0xfb5607, 0xff6d00, 0xd90429, 0xffd166],
    glowTint: 0xff6d00,
  },
  {
    id: 'galaxy',
    name: { fr: 'Galaxie', en: 'Cosmic' },
    style: 'galaxy',
    colors: [0x9d4edd, 0x5a189a, 0x4cc9f0, 0xf72585, 0x7209b7, 0x4361ee, 0xb5179e, 0xe0aaff],
    glowTint: 0x9d4edd,
  },
  {
    id: 'arcade',
    name: { fr: 'Rétro Arcade', en: 'Retro Arcade' },
    style: 'pixel',
    colors: [0x00f5d4, 0xfee440, 0xf15bb5, 0x00bbf9, 0x9b5de5, 0xff5400, 0x38b000, 0xffffff],
    glowTint: 0x00f5d4,
  },
  {
    id: 'luxury',
    name: { fr: 'Gemmes', en: 'Royal Gems' },
    style: 'gem',
    colors: [0xe63946, 0x2a9d8f, 0x457b9d, 0xf4a261, 0x9b5de5, 0xe9c46a, 0x06d6a0, 0xf1faee],
    glowTint: 0xe9c46a,
  },
  {
    id: 'arctic',
    name: { fr: 'Arctique', en: 'Frost' },
    style: 'crystal',
    colors: [0xa2d2ff, 0xbde0fe, 0xcffafe, 0x7dd3fc, 0xc084fc, 0x67e8f9, 0xe0f2fe, 0xffffff],
    glowTint: 0x7dd3fc,
  },
  {
    id: 'sunset',
    name: { fr: 'Crépuscule', en: 'Sunset' },
    style: 'neon',
    colors: [0xff595e, 0xff924c, 0xffca3a, 0xc77dff, 0xff758f, 0xff85a1, 0xfb8500, 0xffe5ec],
    glowTint: 0xff758f,
  },
];

export function pickNextThemeIndex(currentIndex: number): number {
  const count = PIECE_THEMES.length;
  if (count <= 1) return 0;
  const offset = 1 + Math.floor(Math.random() * (count - 1));
  return (currentIndex + offset) % count;
}

export function blockTextureKey(themeIndex: number, colorIndex: number): string {
  const safeTheme = ((themeIndex % PIECE_THEMES.length) + PIECE_THEMES.length) % PIECE_THEMES.length;
  const theme = PIECE_THEMES[safeTheme]!;
  const safeColor = ((colorIndex % theme.colors.length) + theme.colors.length) % theme.colors.length;
  return `block-t${safeTheme}-${safeColor}`;
}

function drawStyledBlock(
  graphics: Phaser.GameObjects.Graphics,
  color: number,
  style: PieceThemeStyle,
): void {
  const base = Phaser.Display.Color.ValueToColor(color);
  const light = base.clone().lighten(20).color;
  const dark = base.clone().darken(26).color;

  if (style === 'pixel') {
    graphics.fillStyle(dark, 1);
    graphics.fillRect(2, 2, 60, 60);
    graphics.fillStyle(color, 1);
    graphics.fillRect(6, 6, 52, 52);
    graphics.fillStyle(light, 0.85);
    graphics.fillRect(6, 6, 52, 8);
    graphics.fillRect(6, 6, 8, 52);
    graphics.fillStyle(dark, 0.55);
    graphics.fillRect(6, 50, 52, 8);
    graphics.fillRect(50, 6, 8, 52);
    graphics.fillStyle(0xffffff, 0.35);
    graphics.fillRect(10, 10, 10, 10);
    return;
  }

  // Base 3D rounded block body shared across organic/crystal/neon styles.
  graphics.fillStyle(dark, 1);
  graphics.fillRoundedRect(2, 5, 60, 59, 14);
  graphics.fillGradientStyle(light, light, color, color, 1);
  graphics.fillRoundedRect(2, 2, 60, 58, 14);

  switch (style) {
    case 'candy':
      graphics.fillStyle(0xffffff, 0.34);
      graphics.fillEllipse(20, 15, 22, 10);
      graphics.fillCircle(44, 15, 4);
      graphics.fillStyle(0xffffff, 0.14);
      graphics.fillRoundedRect(8, 38, 48, 14, 7);
      break;
    case 'crystal':
      graphics.fillStyle(0xffffff, 0.25);
      graphics.fillTriangle(6, 6, 56, 6, 6, 48);
      graphics.fillStyle(dark, 0.2);
      graphics.fillTriangle(58, 56, 58, 12, 16, 56);
      break;
    case 'gem':
      graphics.fillStyle(light, 0.42);
      graphics.fillRoundedRect(14, 14, 36, 34, 8);
      graphics.lineStyle(2, 0xffffff, 0.45);
      graphics.strokeRoundedRect(14, 14, 36, 34, 8);
      graphics.fillStyle(0xffffff, 0.35);
      graphics.fillCircle(20, 20, 4);
      break;
    case 'wood':
      graphics.fillStyle(dark, 0.22);
      graphics.fillRoundedRect(8, 14, 48, 5, 2);
      graphics.fillRoundedRect(12, 30, 40, 4, 2);
      graphics.fillRoundedRect(8, 44, 44, 5, 2);
      graphics.fillStyle(0xffffff, 0.14);
      graphics.fillRoundedRect(9, 7, 46, 8, 4);
      break;
    case 'lava':
      graphics.fillStyle(0xfff3b0, 0.38);
      graphics.fillRoundedRect(10, 10, 44, 42, 10);
      graphics.lineStyle(3, 0xffd166, 0.55);
      graphics.beginPath();
      graphics.moveTo(14, 44);
      graphics.lineTo(28, 28);
      graphics.lineTo(48, 34);
      graphics.strokePath();
      break;
    case 'galaxy':
      graphics.fillStyle(0x0b1224, 0.26);
      graphics.fillRoundedRect(6, 6, 52, 50, 12);
      graphics.fillStyle(0xffffff, 0.75);
      graphics.fillCircle(18, 18, 2.5);
      graphics.fillCircle(44, 22, 2);
      graphics.fillCircle(28, 42, 2.2);
      graphics.fillCircle(46, 44, 1.5);
      graphics.fillStyle(light, 0.28);
      graphics.fillEllipse(32, 30, 34, 16);
      break;
    case 'neon':
      graphics.fillStyle(0x0b1224, 0.35);
      graphics.fillRoundedRect(8, 8, 48, 46, 11);
      graphics.lineStyle(3, 0xffffff, 0.65);
      graphics.strokeRoundedRect(8, 8, 48, 46, 11);
      graphics.fillStyle(0xffffff, 0.24);
      graphics.fillRoundedRect(12, 11, 40, 10, 5);
      break;
    case 'glossy':
    default:
      graphics.fillStyle(0xffffff, 0.18);
      graphics.fillRoundedRect(9, 8, 46, 12, 6);
      break;
  }

  graphics.lineStyle(2, 0xffffff, style === 'neon' ? 0.35 : 0.16);
  graphics.strokeRoundedRect(2, 2, 60, 58, 14);
}

export function ensureThemeTextures(scene: Phaser.Scene, themeIndex: number): void {
  const safeTheme = ((themeIndex % PIECE_THEMES.length) + PIECE_THEMES.length) % PIECE_THEMES.length;
  const theme = PIECE_THEMES[safeTheme]!;
  const firstKey = blockTextureKey(safeTheme, 0);
  if (scene.textures.exists(firstKey)) return;

  const graphics = scene.make.graphics({ x: 0, y: 0 }, false);
  for (let colorIndex = 0; colorIndex < theme.colors.length; colorIndex++) {
    const key = blockTextureKey(safeTheme, colorIndex);
    if (scene.textures.exists(key)) continue;
    graphics.clear();
    drawStyledBlock(graphics, theme.colors[colorIndex]!, theme.style);
    graphics.generateTexture(key, 64, 64);
  }
  graphics.destroy();
}
