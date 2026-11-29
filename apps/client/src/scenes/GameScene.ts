import Phaser from 'phaser';
import {
  BOARD_SIZE,
  canPlace,
  createGame,
  getPieceDef,
  place,
  type GameState,
  type PieceDef,
} from '@blockparty/game-core';
import type { MatchResult, PublicUser } from '@blockparty/protocol';
import { hideBanner, maybeShowInterstitial } from '../ads';
import { sfx } from '../audio';
import { haptic } from '../haptics';
import { t } from '../i18n';
import { net } from '../net/store';
import { loadSave, updateSave } from '../storage';
import {
  ACCENT_2,
  ACCENT_2_HEX,
  COLORS,
  DANGER,
  FONT_BODY,
  FONT_TITLE,
  H,
  HEX,
  INK,
  MUTED,
  PANEL,
  STROKE,
  TEXT,
  W,
} from '../theme';
import { createLayer, drawAvatar, drawDimmer, drawPanel, makeButton } from '../ui';

const CELL = 76;
const BOARD_PX = CELL * BOARD_SIZE;
const BOARD_X = (W - BOARD_PX) / 2;
const BOARD_Y = 300;

const TRAY_SLOT = 200;
const TRAY_GAP = 16;
const TRAY_X = (W - (TRAY_SLOT * 3 + TRAY_GAP * 2)) / 2;
const TRAY_Y = 1004;

const DRAG_LIFT = 64;

export interface DuelConfig {
  matchId: string;
  seed: number;
  startAt: number;
  durationMs: number;
  opponent: PublicUser;
}

export interface GameSceneData {
  seed?: number;
  duel?: DuelConfig;
}

interface DragState {
  slot: number;
  container: Phaser.GameObjects.Container;
  def: PieceDef;
}

function formatTime(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export class GameScene extends Phaser.Scene {
  private state!: GameState;
  private pendingSeed: number | undefined;
  private duel: DuelConfig | null = null;

  private boardLayer!: Phaser.GameObjects.Container;
  private trayLayer!: Phaser.GameObjects.Container;
  private hudLayer!: Phaser.GameObjects.Container;
  private ghost!: Phaser.GameObjects.Graphics;

  private blockSprites: Array<Array<Phaser.GameObjects.Image | null>> = [];
  private trayContainers: Array<Phaser.GameObjects.Container | null> = [null, null, null];
  private dragging: DragState | null = null;
  private moveLog: Array<{ slot: number; x: number; y: number }> = [];

  private busy = false;
  private locked = false;
  private displayScore = 0;

  private scoreText!: Phaser.GameObjects.Text;
  private bestValue!: Phaser.GameObjects.Text;
  private linesValue!: Phaser.GameObjects.Text;
  private comboBadge!: Phaser.GameObjects.Text;

  private duelTimerText: Phaser.GameObjects.Text | null = null;
  private duelOpponentScore: Phaser.GameObjects.Text | null = null;
  private duelOpponentStatus: Phaser.GameObjects.Text | null = null;
  private duelBar: Phaser.GameObjects.Graphics | null = null;

  private countdownEndsAt = 0;
  private duelEndsAt = 0;
  private duelFinished = false;
  private resultLayer: ReturnType<typeof createLayer> | null = null;
  private resultIsFinal = false;
  private progressTimer: Phaser.Time.TimerEvent | null = null;
  private unsubscribe: (() => void) | null = null;

  private gameOverLayer: ReturnType<typeof createLayer> | null = null;
  private pauseLayer: ReturnType<typeof createLayer> | null = null;

  constructor() {
    super('Game');
  }

  init(data: GameSceneData = {}): void {
    this.pendingSeed = data.seed;
    this.duel = data.duel ?? null;
  }

  create(): void {
    sfx.enabled = loadSave().sound;
    void hideBanner();
    this.state = createGame(this.duel?.seed ?? this.pendingSeed);
    this.busy = false;
    this.locked = Boolean(this.duel);
    this.dragging = null;
    this.displayScore = 0;
    this.moveLog = [];
    this.duelFinished = false;
    this.resultIsFinal = false;
    this.resultLayer = null;
    this.gameOverLayer = null;
    this.pauseLayer = null;
    this.duelTimerText = null;
    this.duelOpponentScore = null;
    this.duelOpponentStatus = null;
    this.duelBar = null;
    this.blockSprites = Array.from({ length: BOARD_SIZE }, () =>
      Array<Phaser.GameObjects.Image | null>(BOARD_SIZE).fill(null),
    );
    this.trayContainers = [null, null, null];

    this.drawBackground();
    this.buildBoard();
    this.buildTray();
    if (this.duel) this.buildDuelHud();
    else this.buildHud();

    this.ghost = this.add.graphics().setDepth(20);
    this.input.mouse?.disableContextMenu();
    this.input.on('dragstart', this.onDragStart, this);
    this.input.on('drag', this.onDrag, this);
    this.input.on('dragend', this.onDragEnd, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());

    this.syncBoard(false);
    this.syncTray(false);
    this.updateHud(0, false);
    this.cameras.main.fadeIn(220, 15, 23, 42);

    if (this.duel) this.startDuel();

    // Phaser keeps the previous `start()` payload when a scene is started
    // without data, which would silently replay an old duel. Clear it so a
    // plain `start('Game')` always means a fresh solo run.
    this.scene.settings.data = {};
  }

  private cleanup(): void {
    this.input.removeAllListeners();
    this.progressTimer?.remove(false);
    this.progressTimer = null;
    this.unsubscribe?.();
    this.unsubscribe = null;

    if (this.duel && !this.duelFinished) {
      // Leaving mid-match still reports what was scored, so the opponent is not
      // stuck waiting for a player who already walked away.
      this.sendDuelResult();
    }
    if (this.duel) net.setStatus('idle');
  }

  private drawBackground(): void {
    const background = this.add.graphics();
    background.fillGradientStyle(0x16224a, 0x101a33, 0x090f1f, 0x090f1f, 1);
    background.fillRect(0, 0, W, H);

    this.add
      .image(W / 2, BOARD_Y + BOARD_PX / 2, 'glow')
      .setScale(6.5)
      .setTint(0x7cc6fe)
      .setAlpha(0.13)
      .setBlendMode(Phaser.BlendModes.ADD);
  }

  private buildBoard(): void {
    this.boardLayer = this.add.container(0, 0).setDepth(10);

    const panel = this.add.graphics();
    panel.fillStyle(PANEL, 0.92);
    panel.fillRoundedRect(BOARD_X - 12, BOARD_Y - 12, BOARD_PX + 24, BOARD_PX + 24, 30);
    panel.lineStyle(2, STROKE, 0.9);
    panel.strokeRoundedRect(BOARD_X - 12, BOARD_Y - 12, BOARD_PX + 24, BOARD_PX + 24, 30);
    this.boardLayer.add(panel);

    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        const cell = this.add
          .image(BOARD_X + x * CELL + CELL / 2, BOARD_Y + y * CELL + CELL / 2, 'cell')
          .setDisplaySize(CELL - 6, CELL - 6);
        this.boardLayer.add(cell);
      }
    }
  }

  private buildTray(): void {
    this.trayLayer = this.add.container(0, 0).setDepth(5);

    const hint = this.add
      .text(W / 2, TRAY_Y - 34, t('dragHint'), {
        fontFamily: FONT_BODY,
        fontSize: '15px',
        color: MUTED,
      })
      .setOrigin(0.5)
      .setAlpha(0.7);
    this.trayLayer.add(hint);

    for (let slot = 0; slot < 3; slot++) {
      const x = TRAY_X + slot * (TRAY_SLOT + TRAY_GAP);
      const panel = this.add.graphics();
      panel.fillStyle(0x141d36, 0.96);
      panel.fillRoundedRect(x, TRAY_Y, TRAY_SLOT, TRAY_SLOT, 26);
      panel.lineStyle(2, STROKE, 0.75);
      panel.strokeRoundedRect(x, TRAY_Y, TRAY_SLOT, TRAY_SLOT, 26);
      this.trayLayer.add(panel);
    }
  }

  private buildHud(): void {
    this.hudLayer = this.add.container(0, 0).setDepth(50);

    const scoreLabel = this.add
      .text(W / 2, 36, t('score'), {
        fontFamily: FONT_BODY,
        fontSize: '18px',
        color: MUTED,
      })
      .setOrigin(0.5, 0);

    this.scoreText = this.add
      .text(W / 2, 58, '0', {
        fontFamily: FONT_TITLE,
        fontSize: '56px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    const bestPanel = drawPanel(this, 48, 172, 190, 58, { fill: 0x141d36, radius: 18 });
    const bestLabel = this.add
      .text(143, 179, t('best'), {
        fontFamily: FONT_BODY,
        fontSize: '12px',
        color: MUTED,
      })
      .setOrigin(0.5, 0);

    this.bestValue = this.add
      .text(143, 198, String(loadSave().best), {
        fontFamily: FONT_TITLE,
        fontSize: '24px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    const linesPanel = drawPanel(this, W - 238, 172, 190, 58, { fill: 0x141d36, radius: 18 });
    const linesLabel = this.add
      .text(W - 143, 179, t('lines'), {
        fontFamily: FONT_BODY,
        fontSize: '12px',
        color: MUTED,
      })
      .setOrigin(0.5, 0);

    this.linesValue = this.add
      .text(W - 143, 198, '0', {
        fontFamily: FONT_TITLE,
        fontSize: '24px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    this.comboBadge = this.add
      .text(W / 2, 198, '', {
        fontFamily: FONT_TITLE,
        fontSize: '28px',
        color: HEX[2],
        fontStyle: 'bold',
        stroke: '#0b1224',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setVisible(false);

    const pauseButton = makeButton(this, W - 72, 40, 48, 48, 'II', {
      variant: 'ghost',
      fontSize: 18,
      onClick: () => this.openPause(),
    });

    this.hudLayer.add([
      scoreLabel,
      this.scoreText,
      bestPanel,
      bestLabel,
      this.bestValue,
      linesPanel,
      linesLabel,
      this.linesValue,
      this.comboBadge,
      pauseButton,
    ]);
  }

  private buildDuelHud(): void {
    this.hudLayer = this.add.container(0, 0).setDepth(50);
    const duel = this.duel!;
    const save = loadSave();
    const myName = net.me?.pseudo ?? save.pseudo ?? t('you');

    // My side, left.
    const meAvatar = drawAvatar(this, 58, 56, 26, net.me?.avatar ?? save.avatar ?? 0, myName);
    const meName = this.add
      .text(94, 30, myName, {
        fontFamily: FONT_TITLE,
        fontSize: '20px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0, 0)
      .setFixedSize(150, 24);

    this.scoreText = this.add
      .text(94, 52, '0', {
        fontFamily: FONT_TITLE,
        fontSize: '34px',
        color: ACCENT_2_HEX,
        fontStyle: 'bold',
      })
      .setOrigin(0, 0);

    // Opponent, right.
    const opponentAvatar = drawAvatar(
      this,
      W - 58,
      56,
      26,
      duel.opponent.avatar,
      duel.opponent.pseudo,
    );
    const opponentName = this.add
      .text(W - 94, 30, duel.opponent.pseudo, {
        fontFamily: FONT_TITLE,
        fontSize: '20px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(1, 0);

    this.duelOpponentScore = this.add
      .text(W - 94, 52, '0', {
        fontFamily: FONT_TITLE,
        fontSize: '34px',
        color: HEX[0],
        fontStyle: 'bold',
      })
      .setOrigin(1, 0);

    this.duelOpponentStatus = this.add
      .text(W - 94, 96, '', {
        fontFamily: FONT_BODY,
        fontSize: '14px',
        color: MUTED,
      })
      .setOrigin(1, 0);

    // Timer, centre.
    this.duelTimerText = this.add
      .text(W / 2, 28, '1:30', {
        fontFamily: FONT_TITLE,
        fontSize: '42px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    const timerLabel = this.add
      .text(W / 2, 76, t('time'), {
        fontFamily: FONT_BODY,
        fontSize: '13px',
        color: MUTED,
      })
      .setOrigin(0.5, 0);

    this.duelBar = this.add.graphics();

    this.comboBadge = this.add
      .text(W / 2, 198, '', {
        fontFamily: FONT_TITLE,
        fontSize: '28px',
        color: HEX[2],
        fontStyle: 'bold',
        stroke: '#0b1224',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setVisible(false);

    const linesLabel = this.add
      .text(W / 2, 176, t('lines'), {
        fontFamily: FONT_BODY,
        fontSize: '13px',
        color: MUTED,
      })
      .setOrigin(0.5, 0);

    this.linesValue = this.add
      .text(W / 2, 196, '0', {
        fontFamily: FONT_TITLE,
        fontSize: '22px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    this.hudLayer.add([
      meAvatar,
      meName,
      this.scoreText,
      opponentAvatar,
      opponentName,
      this.duelOpponentScore,
      this.duelOpponentStatus,
      this.duelTimerText,
      timerLabel,
      this.duelBar,
      linesLabel,
      this.linesValue,
      this.comboBadge,
    ]);

    this.drawDuelBar();
  }

  private drawDuelBar(): void {
    if (!this.duelBar) return;
    const width = 360;
    const x = (W - width) / 2;
    const y = 100;
    const mine = Math.min(1, this.state.score / 3000);
    const theirs = Math.min(1, net.opponentProgress.score / 3000);

    this.duelBar.clear();
    this.duelBar.fillStyle(0x0b1224, 0.65);
    this.duelBar.fillRoundedRect(x, y, width, 10, 5);
    this.duelBar.fillStyle(ACCENT_2, 0.95);
    this.duelBar.fillRoundedRect(x, y, width * mine, 10, 5);
    this.duelBar.fillStyle(COLORS[0]!, 0.9);
    this.duelBar.fillRoundedRect(x + width * (1 - theirs), y, width * theirs, 10, 5);
  }

  // ---------------------------------------------------------------- duel

  private startDuel(): void {
    const duel = this.duel!;
    net.setStatus('in_game');

    const delay = Phaser.Math.Clamp(duel.startAt - Date.now(), 0, 8000);
    this.countdownEndsAt = Date.now() + delay;
    this.duelEndsAt = this.countdownEndsAt + duel.durationMs;

    if (this.duelTimerText) {
      this.duelTimerText.setText(formatTime(duel.durationMs));
    }

    this.unsubscribe = net.subscribe(() => {
      if (this.duelOpponentScore) {
        this.duelOpponentScore.setText(String(net.opponentProgress.score));
      }
      if (this.duelOpponentStatus) {
        this.duelOpponentStatus.setText(
          net.opponentProgress.lines > 0 ? `${net.opponentProgress.lines} ${t('lines')}` : '',
        );
      }
      this.drawDuelBar();

      const result = net.result;
      if (result && result.matchId === this.duel?.matchId) {
        if (!this.duelFinished) this.finishDuel(result);
        else if (!this.resultIsFinal) this.showFinalResult(result);
      }
    });

    const countdown = this.add
      .text(W / 2, BOARD_Y + BOARD_PX / 2, '', {
        fontFamily: FONT_TITLE,
        fontSize: '96px',
        color: TEXT,
        fontStyle: 'bold',
        stroke: '#0b1224',
        strokeThickness: 12,
      })
      .setOrigin(0.5)
      .setDepth(90);

    const tick = (): void => {
      const remaining = this.countdownEndsAt - Date.now();
      if (remaining <= 0) {
        countdown.setText(t('duelGo'));
        countdown.setColor(HEX[2]);
        this.tweens.add({
          targets: countdown,
          scale: { from: 1.3, to: 1.6 },
          alpha: 0,
          duration: 520,
          ease: 'Cubic.easeOut',
          onComplete: () => countdown.destroy(),
        });
        this.locked = false;
        this.startProgressLoop();
        return;
      }

      countdown.setText(String(Math.max(1, Math.ceil(remaining / 1000))));
      countdown.setScale(1.4);
      this.tweens.add({
        targets: countdown,
        scale: 1,
        duration: 260,
        ease: 'Back.easeOut',
      });
      this.time.delayedCall(250, tick);
    };

    tick();
  }

  private startProgressLoop(): void {
    if (!this.duel) return;
    this.progressTimer?.remove(false);
    this.progressTimer = this.time.addEvent({
      delay: 600,
      loop: true,
      callback: () => {
        if (!this.duel || this.duelFinished) return;
        net.sendProgress({
          matchId: this.duel.matchId,
          score: this.state.score,
          lines: this.state.lines,
          combo: this.state.combo,
        });
      },
    });
  }

  private sendDuelResult(): void {
    if (!this.duel) return;
    net.sendResult({
      matchId: this.duel.matchId,
      score: this.state.score,
      lines: this.state.lines,
      moves: this.moveLog.slice(0, 500),
    });
  }

  private finishDuel(result?: MatchResult): void {
    if (this.duelFinished) return;
    this.duelFinished = true;
    this.locked = true;
    this.busy = true;
    this.progressTimer?.remove(false);
    this.progressTimer = null;

    this.sendDuelResult();
    this.time.delayedCall(400, () => this.showResult(result ?? net.result));
  }

  /** Replaces the "waiting for opponent" panel once the server result lands. */
  private showFinalResult(result: MatchResult): void {
    this.resultLayer?.destroy();
    this.resultLayer = null;
    this.showResult(result);
  }

  private showResult(result: MatchResult | null): void {
    if (this.resultLayer) return;
    this.resultIsFinal = Boolean(result);
    this.resultLayer = createLayer(this, 900);

    const duel = this.duel!;
    const myId = net.me?.id;
    const mine = result ? (result.p1.user.id === myId ? result.p1 : result.p2) : null;
    const theirs = result ? (result.p1.user.id === myId ? result.p2 : result.p1) : null;

    const outcome = !result || !mine || !theirs
      ? 'waiting'
      : result.winnerId === null
        ? 'draw'
        : result.winnerId === myId
          ? 'win'
          : 'lose';

    const dim = drawDimmer(this, 0.76);
    const panel = drawPanel(this, 70, 330, 580, 560, { radius: 34 });

    const titleText =
      outcome === 'win'
        ? t('youWin')
        : outcome === 'lose'
          ? t('youLose')
          : outcome === 'draw'
            ? t('draw')
            : t('waitingOpponent');

    const title = this.add
      .text(W / 2, 372, titleText, {
        fontFamily: FONT_TITLE,
        fontSize: outcome === 'waiting' ? '30px' : '44px',
        color: outcome === 'win' ? HEX[2] : outcome === 'lose' ? HEX[0] : TEXT,
        fontStyle: 'bold',
        align: 'center',
        wordWrap: { width: 500 },
      })
      .setOrigin(0.5, 0);

    const rows: Phaser.GameObjects.GameObject[] = [];
    let y = 470;

    const addScoreRow = (name: string, score: number, color: string): void => {
      const label = this.add
        .text(150, y, name, {
          fontFamily: FONT_BODY,
          fontSize: '22px',
          color: MUTED,
        })
        .setOrigin(0, 0.5);
      const value = this.add
        .text(W - 150, y, String(score), {
          fontFamily: FONT_TITLE,
          fontSize: '34px',
          color,
          fontStyle: 'bold',
        })
        .setOrigin(1, 0.5);
      rows.push(label, value);
      y += 64;
    };

    addScoreRow(t('you'), mine?.score ?? this.state.score, ACCENT_2_HEX);
    addScoreRow(duel.opponent.pseudo, theirs?.score ?? net.opponentProgress.score, HEX[0]);

    const menu = makeButton(this, W / 2 - 190, 700, 380, 84, t('menu'), {
      fontSize: 28,
      onClick: () => this.scene.start('Menu'),
    });

    const rematch = makeButton(this, W / 2 - 190, 800, 380, 76, t('rematch'), {
      variant: 'ghost',
      fontSize: 24,
      onClick: () => {
        net.clearResult();
        net.sendInvite(duel.opponent.id);
        this.scene.start('Versus');
      },
    });

    this.resultLayer.add([dim, panel, title, ...rows, menu, rematch]);

    if (outcome === 'win') sfx.win();
    else if (outcome === 'lose') sfx.gameOver();
    haptic(outcome === 'win' ? 40 : 30);
  }

  override update(_time: number, _delta: number): void {
    if (!this.duel || this.duelFinished) return;

    const now = Date.now();
    if (now < this.countdownEndsAt) {
      if (this.duelTimerText) {
        this.duelTimerText.setText(formatTime(this.duel.durationMs));
      }
      return;
    }

    const remaining = Math.max(0, this.duelEndsAt - now);
    if (this.duelTimerText) {
      this.duelTimerText.setText(formatTime(remaining));
      this.duelTimerText.setColor(remaining <= 10_000 ? HEX[0] : TEXT);
    }

    if (remaining <= 0) this.finishDuel();
  }

  // ---------------------------------------------------------------- board

  private syncBoard(animateNew: boolean): void {
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        const value = this.state.board[y]![x]!;
        const existing = this.blockSprites[y]![x]!;

        if (value === null) {
          if (existing) {
            existing.destroy();
            this.blockSprites[y]![x] = null;
          }
          continue;
        }

        const centerX = BOARD_X + x * CELL + CELL / 2;
        const centerY = BOARD_Y + y * CELL + CELL / 2;

        if (!existing) {
          const image = this.add
            .image(centerX, centerY, `block-${value}`)
            .setDisplaySize(CELL - 6, CELL - 6);
          this.boardLayer.add(image);
          this.blockSprites[y]![x] = image;

          if (animateNew) {
            const targetX = image.scaleX;
            const targetY = image.scaleY;
            image.setScale(0);
            this.tweens.add({
              targets: image,
              scaleX: targetX,
              scaleY: targetY,
              duration: 160,
              ease: 'Back.easeOut',
            });
          }
        } else {
          const texture = `block-${value}`;
          if (existing.texture.key !== texture) existing.setTexture(texture);
          existing.setDisplaySize(CELL - 6, CELL - 6);
        }
      }
    }
  }

  private trayScale(def: PieceDef): number {
    return Math.min(1, 156 / (def.w * CELL), 156 / (def.h * CELL));
  }

  private trayPosition(slot: number, def: PieceDef, scale: number): { x: number; y: number } {
    const centerX = TRAY_X + slot * (TRAY_SLOT + TRAY_GAP) + TRAY_SLOT / 2;
    const centerY = TRAY_Y + TRAY_SLOT / 2;
    return {
      x: centerX - (def.w * CELL * scale) / 2,
      y: centerY - (def.h * CELL * scale) / 2,
    };
  }

  private buildPieceContainer(piece: { defId: string; color: number }): Phaser.GameObjects.Container {
    const def = getPieceDef(piece.defId);
    const container = this.add.container(0, 0);

    for (const [cellX, cellY] of def.cells) {
      const block = this.add
        .image(cellX * CELL + CELL / 2, cellY * CELL + CELL / 2, `block-${piece.color}`)
        .setDisplaySize(CELL - 6, CELL - 6);
      container.add(block);
    }

    container.setSize(def.w * CELL, def.h * CELL);
    return container;
  }

  private syncTray(animate: boolean): void {
    for (let slot = 0; slot < 3; slot++) {
      const existing = this.trayContainers[slot];
      if (existing) {
        existing.destroy();
        this.trayContainers[slot] = null;
      }
    }

    for (let slot = 0; slot < 3; slot++) {
      const piece = this.state.tray[slot];
      if (!piece) continue;

      const def = getPieceDef(piece.defId);
      const container = this.buildPieceContainer(piece);
      const scale = this.trayScale(def);
      const position = this.trayPosition(slot, def, scale);

      container
        .setPosition(position.x, position.y)
        .setScale(animate ? 0 : scale)
        .setDepth(30)
        .setData('slot', slot);
      container.setInteractive(
        new Phaser.Geom.Rectangle(0, 0, def.w * CELL, def.h * CELL),
        Phaser.Geom.Rectangle.Contains,
      );
      this.input.setDraggable(container);
      this.trayContainers[slot] = container;

      if (animate) {
        this.tweens.add({
          targets: container,
          scaleX: scale,
          scaleY: scale,
          duration: 220,
          ease: 'Back.easeOut',
        });
      }
    }
  }

  private onDragStart(pointer: Phaser.Input.Pointer, object: Phaser.GameObjects.GameObject): void {
    if (this.busy || this.locked || this.state.gameOver) return;

    const slot = object.getData('slot') as number | undefined;
    if (slot === undefined) return;

    const piece = this.state.tray[slot];
    if (!piece) return;

    const container = object as Phaser.GameObjects.Container;
    this.dragging = { slot, container, def: getPieceDef(piece.defId) };
    container.setDepth(40);
    container.setScale(1);
    this.positionDragged(pointer);
    this.updateGhost(pointer);
    sfx.pick();
    haptic(6);
  }

  private onDrag(pointer: Phaser.Input.Pointer, object: Phaser.GameObjects.GameObject): void {
    if (!this.dragging || object !== this.dragging.container) return;
    this.positionDragged(pointer);
    this.updateGhost(pointer);
  }

  private onDragEnd(_pointer: Phaser.Input.Pointer, object: Phaser.GameObjects.GameObject): void {
    const drag = this.dragging;
    if (!drag || object !== drag.container) return;

    this.dragging = null;
    this.ghost.clear();

    const gridX = Math.round((drag.container.x - BOARD_X) / CELL);
    const gridY = Math.round((drag.container.y - BOARD_Y) / CELL);

    if (this.state.gameOver || !canPlace(this.state.board, drag.def, gridX, gridY)) {
      this.returnToSlot(drag.slot, drag.container);
      sfx.error();
      haptic(20);
      return;
    }

    this.commitPlacement(drag.slot, gridX, gridY, drag.container);
  }

  private positionDragged(pointer: Phaser.Input.Pointer): void {
    const drag = this.dragging;
    if (!drag) return;
    drag.container.x = pointer.x - (drag.def.w * CELL) / 2;
    drag.container.y = pointer.y - drag.def.h * CELL - DRAG_LIFT;
  }

  private updateGhost(_pointer: Phaser.Input.Pointer): void {
    const drag = this.dragging;
    if (!drag) return;

    this.ghost.clear();
    const gridX = Math.round((drag.container.x - BOARD_X) / CELL);
    const gridY = Math.round((drag.container.y - BOARD_Y) / CELL);

    if (
      gridX < 0 ||
      gridY < 0 ||
      gridX + drag.def.w > BOARD_SIZE ||
      gridY + drag.def.h > BOARD_SIZE
    ) {
      return;
    }

    const valid = canPlace(this.state.board, drag.def, gridX, gridY);
    const color = valid ? ACCENT_2 : DANGER;
    this.ghost.fillStyle(color, 0.26);
    this.ghost.lineStyle(2, color, 0.7);

    for (const [cellX, cellY] of drag.def.cells) {
      const x = BOARD_X + (gridX + cellX) * CELL + 3;
      const y = BOARD_Y + (gridY + cellY) * CELL + 3;
      this.ghost.fillRoundedRect(x, y, CELL - 6, CELL - 6, 12);
      this.ghost.strokeRoundedRect(x, y, CELL - 6, CELL - 6, 12);
    }
  }

  private returnToSlot(slot: number, container: Phaser.GameObjects.Container): void {
    const piece = this.state.tray[slot];
    if (!piece) {
      container.destroy();
      return;
    }

    const def = getPieceDef(piece.defId);
    const scale = this.trayScale(def);
    const position = this.trayPosition(slot, def, scale);

    this.busy = true;
    container.setDepth(30);
    this.tweens.add({
      targets: container,
      x: position.x,
      y: position.y,
      scaleX: scale,
      scaleY: scale,
      duration: 180,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.busy = false;
      },
    });
  }

  private commitPlacement(
    slot: number,
    gridX: number,
    gridY: number,
    container: Phaser.GameObjects.Container,
  ): void {
    const before = this.state;
    const result = place(this.state, slot, gridX, gridY);

    if (!result.ok) {
      this.returnToSlot(slot, container);
      sfx.error();
      return;
    }

    this.busy = true;
    this.state = result.state;
    this.moveLog.push({ slot, x: gridX, y: gridY });
    container.destroy();
    this.trayContainers[slot] = null;

    this.syncBoard(true);
    this.spawnClearFx(before, result.cleared.cells);
    this.syncTray(true);
    this.updateHud(result.points, true);

    if (result.cleared.lines > 0) {
      sfx.clear(result.cleared.lines);
      if (result.combo > 1) sfx.combo(result.combo);
      haptic(24);
      this.cameras.main.shake(120, 0.004);
      this.showCombo(result.combo, result.cleared.lines);
    } else {
      sfx.place();
      haptic(8);
    }

    if (result.refilled) sfx.refill();

    if (result.gameOver) {
      if (this.duel) {
        this.time.delayedCall(500, () => this.finishDuel());
      } else {
        this.time.delayedCall(700, () => this.showGameOver());
      }
    }

    this.time.delayedCall(240, () => {
      this.busy = false;
    });
  }

  private spawnClearFx(
    before: GameState,
    cells: ReadonlyArray<readonly [number, number]>,
  ): void {
    for (const [x, y] of cells) {
      const color = before.board[y]?.[x];
      if (color === null || color === undefined) continue;

      const tint = COLORS[color % COLORS.length]!;
      const centerX = BOARD_X + x * CELL + CELL / 2;
      const centerY = BOARD_Y + y * CELL + CELL / 2;

      for (let index = 0; index < 3; index++) {
        const particle = this.add
          .image(centerX, centerY, 'particle')
          .setTint(tint)
          .setDepth(70)
          .setScale(Phaser.Math.FloatBetween(0.35, 0.9));

        this.tweens.add({
          targets: particle,
          x: centerX + Phaser.Math.Between(-70, 70),
          y: centerY + Phaser.Math.Between(-70, 70),
          alpha: 0,
          scale: 0.05,
          duration: Phaser.Math.Between(320, 620),
          ease: 'Cubic.easeOut',
          onComplete: () => particle.destroy(),
        });
      }
    }
  }

  private showCombo(combo: number, lines: number): void {
    const label = combo > 1 ? t('comboX', { n: combo }) : t('linesCleared', { n: lines });

    const text = this.add
      .text(W / 2, BOARD_Y + BOARD_PX / 2, label, {
        fontFamily: FONT_TITLE,
        fontSize: combo > 1 ? '54px' : '38px',
        color: combo > 1 ? HEX[2] : TEXT,
        fontStyle: 'bold',
        stroke: '#0b1224',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(80)
      .setScale(0.6)
      .setAlpha(0);

    this.tweens.add({
      targets: text,
      scale: 1.12,
      alpha: 1,
      duration: 180,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: text,
          alpha: 0,
          y: text.y - 40,
          duration: 420,
          delay: 220,
          onComplete: () => text.destroy(),
        });
      },
    });
  }

  private updateHud(points: number, animate: boolean): void {
    const target = this.state.score;
    const from = this.displayScore;

    if (animate) {
      this.tweens.addCounter({
        from,
        to: target,
        duration: 320,
        ease: 'Cubic.easeOut',
        onUpdate: (tween) => {
          const value = Math.round(Number(tween.getValue()));
          this.displayScore = value;
          this.scoreText.setText(String(value));
        },
      });
    } else {
      this.displayScore = target;
      this.scoreText.setText(String(target));
    }

    this.linesValue.setText(String(this.state.lines));
    if (this.bestValue) this.bestValue.setText(String(Math.max(loadSave().best, target)));

    if (this.state.combo > 1) {
      this.comboBadge.setText(`x${this.state.combo}`).setVisible(true);
      this.tweens.add({
        targets: this.comboBadge,
        scaleX: { from: 0.7, to: 1 },
        scaleY: { from: 0.7, to: 1 },
        duration: 160,
        ease: 'Back.easeOut',
      });
    } else {
      this.comboBadge.setVisible(false);
    }

    if (this.duel) this.drawDuelBar();

    if (animate && points > 0 && !this.duel) {
      const floating = this.add
        .text(W / 2, 142, t('points', { n: points }), {
          fontFamily: FONT_TITLE,
          fontSize: '26px',
          color: HEX[2],
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setDepth(60)
        .setAlpha(0);

      this.tweens.add({
        targets: floating,
        y: 110,
        alpha: { from: 0, to: 1 },
        duration: 220,
        yoyo: true,
        hold: 260,
        onComplete: () => floating.destroy(),
      });
    }
  }

  private openPause(): void {
    if (this.pauseLayer || this.gameOverLayer || this.duel) return;

    this.busy = true;
    const layer = createLayer(this, 900);
    const dim = drawDimmer(this, 0.68);
    const panel = drawPanel(this, 90, 360, 540, 560, { radius: 34 });

    const title = this.add
      .text(W / 2, 408, t('pause'), {
        fontFamily: FONT_TITLE,
        fontSize: '46px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    const resume = makeButton(this, W / 2 - 190, 500, 380, 88, t('resume'), {
      fontSize: 30,
      onClick: () => this.closePause(),
    });

    const restart = makeButton(this, W / 2 - 190, 610, 380, 78, t('restart'), {
      variant: 'ghost',
      fontSize: 26,
      onClick: () => this.scene.restart({}),
    });

    const menu = makeButton(this, W / 2 - 190, 706, 380, 78, t('menu'), {
      variant: 'ghost',
      fontSize: 26,
      onClick: () => this.scene.start('Menu'),
    });

    layer.add([dim, panel, title, resume, restart, menu]);
    this.pauseLayer = layer;
  }

  private closePause(): void {
    this.pauseLayer?.destroy();
    this.pauseLayer = null;
    this.busy = false;
  }

  private showGameOver(): void {
    if (this.gameOverLayer) return;

    this.busy = true;
    const save = loadSave();
    const isRecord = this.state.score > save.best;
    if (isRecord) updateSave({ best: this.state.score });

    sfx.gameOver();
    haptic(60);
    void maybeShowInterstitial();

    const layer = createLayer(this, 900);
    const dim = drawDimmer(this, 0.72);
    const panel = drawPanel(this, 70, 290, 580, 700, { radius: 34 });

    const title = this.add
      .text(W / 2, 340, t('gameOver'), {
        fontFamily: FONT_TITLE,
        fontSize: '38px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    const scoreLabel = this.add
      .text(W / 2, 414, t('finalScore'), {
        fontFamily: FONT_BODY,
        fontSize: '18px',
        color: MUTED,
      })
      .setOrigin(0.5, 0);

    const scoreValue = this.add
      .text(W / 2, 442, String(this.state.score), {
        fontFamily: FONT_TITLE,
        fontSize: '76px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    const bestText = this.add
      .text(W / 2, 544, `${t('best')}   ${Math.max(save.best, this.state.score)}`, {
        fontFamily: FONT_BODY,
        fontSize: '22px',
        color: MUTED,
      })
      .setOrigin(0.5, 0);

    const stats = this.add
      .text(
        W / 2,
        588,
        `${t('lines')} ${this.state.lines}   ·   ${t('maxCombo')} x${this.state.maxCombo}`,
        {
          fontFamily: FONT_BODY,
          fontSize: '20px',
          color: MUTED,
        },
      )
      .setOrigin(0.5, 0);

    layer.add([dim, panel, title, scoreLabel, scoreValue, bestText, stats]);

    if (isRecord) {
      const badge = this.add
        .text(W / 2, 638, t('newRecord'), {
          fontFamily: FONT_TITLE,
          fontSize: '22px',
          color: INK,
          backgroundColor: '#8ae1c1',
          padding: { x: 16, y: 8 },
          fontStyle: 'bold',
        })
        .setOrigin(0.5, 0);
      layer.add([badge]);
    }

    const replay = makeButton(this, W / 2 - 190, 712, 380, 92, t('playAgain'), {
      fontSize: 34,
      onClick: () => this.scene.restart({}),
    });

    const menu = makeButton(this, W / 2 - 190, 824, 380, 78, t('menu'), {
      variant: 'ghost',
      fontSize: 26,
      onClick: () => this.scene.start('Menu'),
    });

    layer.add([replay, menu]);
    this.gameOverLayer = layer;
  }
}
