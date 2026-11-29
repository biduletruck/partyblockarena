import Phaser from 'phaser';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import './style.css';
import type { MatchStart } from '@blockparty/protocol';
import { sfx } from './audio';
import { net } from './net/store';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';
import { VersusScene } from './scenes/VersusScene';
import { loadSave } from './storage';

function launchDuel(game: Phaser.Game, match: MatchStart): void {
  for (const scene of game.scene.getScenes(true)) {
    if (scene.scene.key !== 'Game') scene.scene.stop();
  }

  game.scene.start('Game', {
    duel: {
      matchId: match.matchId,
      seed: match.seed,
      startAt: match.startAt,
      durationMs: match.durationMs,
      opponent: match.opponent,
    },
  });
}

async function start(): Promise<void> {
  sfx.enabled = loadSave().sound;

  try {
    await Promise.all([
      document.fonts.load('700 64px Fredoka'),
      document.fonts.load('600 32px Fredoka'),
      document.fonts.load('400 24px Nunito'),
      document.fonts.load('600 24px Nunito'),
      document.fonts.load('700 24px Nunito'),
    ]);
  } catch {
    // The game still runs with fallback fonts.
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'app',
    backgroundColor: '#0f172a',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: 720,
      height: 1280,
    },
    scene: [BootScene, MenuScene, VersusScene, GameScene],
    render: {
      antialias: true,
      powerPreference: 'high-performance',
    },
    input: {
      activePointers: 2,
    },
  });

  net.onMatchStart((match) => launchDuel(game, match));

  // A challenge received while browsing the menu should surface immediately
  // instead of waiting for the player to open the 1v1 screen.
  let lastInviteId: string | null = null;
  net.subscribe(() => {
    const id = net.incoming?.id ?? null;
    if (id && id !== lastInviteId) {
      const active = game.scene.getScenes(true).map((scene) => scene.scene.key);
      if (!active.includes('Game') && !active.includes('Versus')) {
        game.scene.start('Versus');
      }
    }
    lastInviteId = id;
  });

  if (import.meta.env.DEV) {
    (window as unknown as { __blockparty?: Phaser.Game }).__blockparty = game;
    (window as unknown as { __net?: typeof net }).__net = net;
  }

  window.addEventListener('pointerdown', () => sfx.unlock(), { once: true });
  window.addEventListener('contextmenu', (event) => event.preventDefault());
}

void start();
