import Phaser from 'phaser';
import { ensureThemeTextures } from '../pieceThemes';
import { COLORS } from '../theme';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    this.createTextures();
    this.scene.start('Menu');
  }

  private createTextures(): void {
    const graphics = this.make.graphics({ x: 0, y: 0 }, false);

    // Empty board cell.
    graphics.fillStyle(0x18213d, 1);
    graphics.fillRoundedRect(0, 0, 64, 64, 14);
    graphics.lineStyle(2, 0x2a3766, 0.9);
    graphics.strokeRoundedRect(1, 1, 62, 62, 13);
    graphics.generateTexture('cell', 64, 64);
    graphics.clear();

    // Tray slot.
    graphics.fillStyle(0x141d36, 1);
    graphics.fillRoundedRect(0, 0, 64, 64, 20);
    graphics.lineStyle(2, 0x2a3766, 0.7);
    graphics.strokeRoundedRect(1, 1, 62, 62, 19);
    graphics.generateTexture('slot', 64, 64);
    graphics.clear();

    // Block sprites and their placement ghosts.
    for (let index = 0; index < COLORS.length; index++) {
      const color = COLORS[index]!;
      const base = Phaser.Display.Color.ValueToColor(color);
      const light = base.clone().lighten(18).color;
      const dark = base.clone().darken(24).color;

      graphics.fillStyle(dark, 1);
      graphics.fillRoundedRect(2, 5, 60, 59, 14);
      graphics.fillGradientStyle(light, light, color, color, 1);
      graphics.fillRoundedRect(2, 2, 60, 58, 14);
      graphics.fillStyle(0xffffff, 0.18);
      graphics.fillRoundedRect(9, 8, 46, 12, 6);
      graphics.lineStyle(2, 0xffffff, 0.12);
      graphics.strokeRoundedRect(2, 2, 60, 58, 14);
      graphics.generateTexture(`block-${index}`, 64, 64);
      graphics.clear();

      graphics.fillStyle(color, 0.28);
      graphics.fillRoundedRect(3, 3, 58, 58, 13);
      graphics.lineStyle(2, 0xffffff, 0.24);
      graphics.strokeRoundedRect(3, 3, 58, 58, 13);
      graphics.generateTexture(`ghost-${index}`, 64, 64);
      graphics.clear();
    }

    // Stone/garbage block texture for 1v1 duel attacks.
    graphics.fillStyle(0x283044, 1);
    graphics.fillRoundedRect(2, 5, 60, 59, 14);
    graphics.fillGradientStyle(0x64748b, 0x64748b, 0x3b455e, 0x3b455e, 1);
    graphics.fillRoundedRect(2, 2, 60, 58, 14);
    graphics.lineStyle(3, 0x1e293b, 0.7);
    graphics.beginPath();
    graphics.moveTo(16, 16);
    graphics.lineTo(30, 32);
    graphics.lineTo(24, 48);
    graphics.moveTo(30, 32);
    graphics.lineTo(48, 24);
    graphics.strokePath();
    graphics.lineStyle(2, 0x94a3b8, 0.35);
    graphics.strokeRoundedRect(2, 2, 60, 58, 14);
    graphics.generateTexture('block-stone', 64, 64);
    graphics.clear();

    graphics.fillStyle(0xffffff, 1);
    graphics.fillCircle(8, 8, 7);
    graphics.generateTexture('particle', 16, 16);
    graphics.clear();

    // Confetti textures (tinted dynamically during Perfect Clear celebration).
    graphics.fillStyle(0xffffff, 1);
    graphics.fillRoundedRect(0, 0, 16, 8, 2);
    graphics.generateTexture('confetti-rect', 16, 8);
    graphics.clear();

    graphics.fillStyle(0xffffff, 1);
    graphics.fillRoundedRect(0, 0, 22, 6, 3);
    graphics.generateTexture('confetti-ribbon', 22, 6);
    graphics.clear();

    graphics.fillStyle(0xffffff, 0.09);
    graphics.fillCircle(64, 64, 62);
    graphics.generateTexture('glow', 128, 128);
    graphics.clear();

    graphics.destroy();
    ensureThemeTextures(this, 0);
  }
}
