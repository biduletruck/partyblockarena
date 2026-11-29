import Phaser from 'phaser';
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

    graphics.fillStyle(0xffffff, 1);
    graphics.fillCircle(8, 8, 7);
    graphics.generateTexture('particle', 16, 16);
    graphics.clear();

    graphics.fillStyle(0xffffff, 0.09);
    graphics.fillCircle(64, 64, 62);
    graphics.generateTexture('glow', 128, 128);
    graphics.clear();

    graphics.destroy();
  }
}
