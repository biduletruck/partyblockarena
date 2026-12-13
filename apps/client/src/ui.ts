import Phaser from 'phaser';
import { sfx } from './audio';
import {
  ACCENT,
  COLORS,
  DANGER,
  FONT_BODY,
  FONT_TITLE,
  H,
  INK,
  MUTED,
  PANEL,
  STROKE,
  TEXT,
  W,
} from './theme';

export type ButtonVariant = 'primary' | 'ghost' | 'danger';

export interface ButtonOptions {
  variant?: ButtonVariant;
  fontSize?: number;
  fontFamily?: string;
  onClick: () => void;
  disabled?: boolean;
}

function paintButton(
  graphics: Phaser.GameObjects.Graphics,
  width: number,
  height: number,
  variant: ButtonVariant,
): void {
  const radius = Math.min(26, height / 2);
  graphics.clear();

  if (variant === 'primary') {
    graphics.fillGradientStyle(0xa9dcff, 0xa9dcff, ACCENT, ACCENT, 1);
    graphics.fillRoundedRect(0, 0, width, height, radius);
    graphics.fillStyle(0xffffff, 0.24);
    graphics.fillRoundedRect(8, 6, width - 16, height * 0.4, Math.max(8, radius - 8));
    graphics.lineStyle(2, 0xffffff, 0.38);
    graphics.strokeRoundedRect(1, 1, width - 2, height - 2, radius);
    return;
  }

  if (variant === 'danger') {
    graphics.fillGradientStyle(0xff9a9a, 0xff9a9a, DANGER, DANGER, 1);
    graphics.fillRoundedRect(0, 0, width, height, radius);
    graphics.fillStyle(0xffffff, 0.18);
    graphics.fillRoundedRect(8, 6, width - 16, height * 0.4, Math.max(8, radius - 8));
    graphics.lineStyle(2, 0xffffff, 0.3);
    graphics.strokeRoundedRect(1, 1, width - 2, height - 2, radius);
    return;
  }

  graphics.fillStyle(PANEL, 0.94);
  graphics.fillRoundedRect(0, 0, width, height, radius);
  graphics.fillStyle(0xffffff, 0.035);
  graphics.fillRoundedRect(8, 6, width - 16, height * 0.4, Math.max(8, radius - 8));
  graphics.lineStyle(2, STROKE, 0.95);
  graphics.strokeRoundedRect(1, 1, width - 2, height - 2, radius);
}

export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  text: string,
  options: ButtonOptions,
): Phaser.GameObjects.Container {
  const variant = options.variant ?? 'primary';
  const container = scene.add.container(x, y);
  const background = scene.add.graphics();
  paintButton(background, width, height, variant);

  const color = variant === 'ghost' ? TEXT : INK;
  const label = scene.add
    .text(width / 2, height / 2, text, {
      fontFamily: options.fontFamily ?? FONT_TITLE,
      fontSize: `${options.fontSize ?? 34}px`,
      color,
      fontStyle: 'bold',
      align: 'center',
      padding: { x: 8, y: 4 },
    })
    .setOrigin(0.5)
    .setName('label');

  container.add([background, label]);
  container.setSize(width, height);

  if (options.disabled) {
    container.setAlpha(0.42);
    return container;
  }

  // Phaser Containers always have origin (0.5, 0.5), so `setSize(width, height)`
  // shifts hit-test coordinates by (+width/2, +height/2). Offset the hit
  // rectangle by the same amount so it matches the drawn [0..width, 0..height].
  container.setInteractive(
    new Phaser.Geom.Rectangle(width / 2, height / 2, width, height),
    Phaser.Geom.Rectangle.Contains,
  );
  container.on('pointerover', () => container.setAlpha(0.92));
  container.on('pointerout', () => {
    container.setAlpha(1);
  });
  // Scaling a container on press breaks Phaser's pointer-up hit test, so the
  // press feedback uses alpha only.
  container.on('pointerdown', () => container.setAlpha(0.72));
  container.on('pointerup', () => {
    container.setAlpha(1);
    sfx.button();
    options.onClick();
  });

  return container;
}

export interface PanelOptions {
  fill?: number;
  stroke?: number;
  radius?: number;
  alpha?: number;
}

export function drawPanel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  options: PanelOptions = {},
): Phaser.GameObjects.Graphics {
  const graphics = scene.add.graphics();
  const radius = options.radius ?? 24;

  graphics.fillStyle(options.fill ?? PANEL, options.alpha ?? 1);
  graphics.fillRoundedRect(x, y, width, height, radius);
  graphics.fillStyle(0xffffff, 0.025);
  graphics.fillRoundedRect(x + 8, y + 6, width - 16, Math.min(48, height * 0.25), Math.max(8, radius - 8));
  graphics.lineStyle(2, options.stroke ?? STROKE, 0.9);
  graphics.strokeRoundedRect(x, y, width, height, radius);
  return graphics;
}

export function drawDimmer(scene: Phaser.Scene, alpha = 0.68): Phaser.GameObjects.Rectangle {
  return scene.add.rectangle(W / 2, H / 2, W, H, 0x000000, alpha).setInteractive();
}

/** Round avatar badge: coloured disc plus the first letter of the nickname. */
export function drawAvatar(
  scene: Phaser.Scene,
  x: number,
  y: number,
  radius: number,
  index: number,
  pseudo: string,
): Phaser.GameObjects.Container {
  const color = COLORS[Math.abs(index) % COLORS.length]!;
  const container = scene.add.container(x, y);

  const graphics = scene.add.graphics();
  graphics.fillStyle(0x0b1224, 0.5);
  graphics.fillCircle(0, radius * 0.12, radius);
  graphics.fillStyle(color, 1);
  graphics.fillCircle(0, 0, radius);
  graphics.fillStyle(0xffffff, 0.22);
  graphics.fillEllipse(0, -radius * 0.45, radius * 1.3, radius * 0.7);
  graphics.lineStyle(2, 0xffffff, 0.24);
  graphics.strokeCircle(0, 0, radius);

  const initial = (pseudo.trim()[0] ?? '?').toUpperCase();
  const label = scene.add
    .text(0, 0, initial, {
      fontFamily: FONT_TITLE,
      fontSize: `${Math.round(radius * 1.05)}px`,
      color: INK,
      fontStyle: 'bold',
    })
    .setOrigin(0.5);

  container.add([graphics, label]);
  return container;
}


export function makeTextButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  onClick: () => void,
  fontSize = 22,
): Phaser.GameObjects.Text {
  const label = scene.add
    .text(x, y, text, {
      fontFamily: FONT_BODY,
      fontSize: `${fontSize}px`,
      color: MUTED,
    })
    .setOrigin(0.5);

  label.setInteractive({ useHandCursor: true });
  label.on('pointerover', () => label.setColor(TEXT));
  label.on('pointerout', () => label.setColor(MUTED));
  label.on('pointerup', () => {
    sfx.button();
    onClick();
  });

  return label;
}

export interface Layer {
  add(objects: Phaser.GameObjects.GameObject[]): void;
  destroy(): void;
}

/**
 * Lightweight replacement for a Phaser container holding a modal.
 *
 * Interactive children of a Container all share the container's position in
 * the render list, so Phaser's top-only hit test sees them as tied and picks
 * whichever registered first (usually the full-screen dimmer). Keeping every
 * piece on the scene display list with its own depth keeps buttons clickable.
 */
export function createLayer(scene: Phaser.Scene, baseDepth = 900): Layer {
  const objects: Phaser.GameObjects.GameObject[] = [];

  return {
    add(items) {
      items.forEach((item, index) => {
        (item as unknown as Phaser.GameObjects.Components.Depth).setDepth(baseDepth + index);
        objects.push(item);
      });
    },
    destroy() {
      for (const object of objects) object.destroy();
      objects.length = 0;
    },
  };
}

export function toast(scene: Phaser.Scene, message: string, y = 1170): void {
  const label = scene.add
    .text(W / 2, y, message, {
      fontFamily: FONT_BODY,
      fontSize: '24px',
      color: TEXT,
      backgroundColor: '#1b2542',
      padding: { x: 22, y: 12 },
      align: 'center',
    })
    .setOrigin(0.5)
    .setDepth(900)
    .setAlpha(0);

  scene.tweens.add({
    targets: label,
    alpha: 1,
    y: y - 16,
    duration: 180,
    ease: 'Cubic.easeOut',
    onComplete: () => {
      scene.time.delayedCall(1400, () => {
        scene.tweens.add({
          targets: label,
          alpha: 0,
          duration: 250,
          onComplete: () => label.destroy(),
        });
      });
    },
  });
}
