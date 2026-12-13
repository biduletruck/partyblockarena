import Phaser from 'phaser';
import { sfx } from '../audio';
import { showBanner } from '../ads';
import { getLang, setLang, t } from '../i18n';
import { ensureSession, fetchLeaderboard } from '../net/api';
import { net } from '../net/store';
import { loadSave, updateSave } from '../storage';
import {
  ACCENT_2,
  ACCENT_2_HEX,
  COLORS,
  FONT_BODY,
  FONT_TITLE,
  H,
  HEX,
  INK,
  MUTED,
  PANEL,
  STROKE,
  TEXT,
  VERSION,
  W,
} from '../theme';
import { createLayer, drawAvatar, drawDimmer, drawPanel, makeButton, toast } from '../ui';

export class MenuScene extends Phaser.Scene {
  private modal: ReturnType<typeof createLayer> | null = null;
  private modalCleanup: (() => void) | null = null;
  private versusBadge: Phaser.GameObjects.Text | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor() {
    super('Menu');
  }

  create(): void {
    sfx.enabled = loadSave().sound;
    this.modal = null;
    this.versusBadge = null;
    this.drawBackground();
    this.buildHeader();
    this.buildHero();
    this.buildActions();
    this.buildFooter();
    this.cameras.main.fadeIn(220, 15, 23, 42);

    // Connect straight away so the player shows up in other lobbies and can
    // receive a challenge while sitting on the menu.
    void net.connect().catch(() => undefined);
    void showBanner();
    this.unsubscribe = net.subscribe(() => this.updateVersusBadge());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.closeModal();
      this.unsubscribe?.();
      this.unsubscribe = null;
    });
  }

  private drawBackground(): void {
    const background = this.add.graphics();
    background.fillGradientStyle(0x16224a, 0x101a33, 0x090f1f, 0x090f1f, 1);
    background.fillRect(0, 0, W, H);

    const glow = this.add
      .image(W / 2, 300, 'glow')
      .setScale(5.2)
      .setTint(0x7cc6fe)
      .setAlpha(0.2)
      .setBlendMode(Phaser.BlendModes.ADD);

    this.tweens.add({
      targets: glow,
      alpha: 0.34,
      scale: 5.6,
      duration: 2800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    for (let index = 0; index < 14; index++) {
      const x = Phaser.Math.Between(-40, W + 40);
      const y = Phaser.Math.Between(80, H - 80);
      const size = Phaser.Math.Between(44, 112);
      const image = this.add
        .image(x, y, `block-${index % COLORS.length}`)
        .setDisplaySize(size, size)
        .setAlpha(Phaser.Math.FloatBetween(0.05, 0.14))
        .setAngle(Phaser.Math.Between(-24, 24));

      this.tweens.add({
        targets: image,
        y: y + Phaser.Math.Between(-30, 30),
        angle: image.angle + Phaser.Math.Between(-8, 8),
        duration: Phaser.Math.Between(4200, 8200),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
  }

  private buildHeader(): void {
    makeButton(this, 24, 26, 150, 52, t('settings'), {
      variant: 'ghost',
      fontSize: 20,
      onClick: () => this.openSettings(),
    });

    makeButton(this, W - 124, 26, 100, 52, getLang().toUpperCase(), {
      variant: 'ghost',
      fontSize: 20,
      onClick: () => {
        setLang(getLang() === 'fr' ? 'en' : 'fr');
        this.scene.restart();
      },
    });
  }

  private buildHero(): void {
    this.add
      .text(W / 2, 174, 'PARTY BLOCK', {
        fontFamily: FONT_TITLE,
        fontSize: '72px',
        color: TEXT,
        fontStyle: 'bold',
        stroke: '#0b1224',
        strokeThickness: 10,
      })
      .setOrigin(0.5, 0)
      .setShadow(0, 8, '#000000', 16, true, true);

    this.add
      .text(W / 2, 256, 'ARENA', {
        fontFamily: FONT_TITLE,
        fontSize: '108px',
        color: TEXT,
        fontStyle: 'bold',
        stroke: '#0b1224',
        strokeThickness: 12,
      })
      .setOrigin(0.5, 0)
      .setShadow(0, 8, '#000000', 16, true, true);

    const underline = this.add.graphics();
    underline.fillStyle(ACCENT_2, 0.95);
    underline.fillRoundedRect(W / 2 - 90, 386, 180, 10, 5);

    this.add
      .text(W / 2, 418, t('tagline'), {
        fontFamily: FONT_BODY,
        fontSize: '26px',
        color: MUTED,
      })
      .setOrigin(0.5, 0);

    drawPanel(this, 160, 500, 400, 128, { radius: 30 });
    this.add
      .text(W / 2, 524, t('best'), {
        fontFamily: FONT_BODY,
        fontSize: '17px',
        color: MUTED,
      })
      .setOrigin(0.5, 0);
    this.add
      .text(W / 2, 554, String(loadSave().best), {
        fontFamily: FONT_TITLE,
        fontSize: '50px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);
  }

  private buildActions(): void {
    makeButton(this, 140, 690, 440, 112, t('play'), {
      fontSize: 46,
      onClick: () => this.scene.start('Game', {}),
    });

    const versus = makeButton(this, 140, 826, 440, 104, t('versus'), {
      variant: 'ghost',
      fontSize: 34,
      onClick: () => this.scene.start('Versus'),
    });

    this.versusBadge = this.add
      .text(330, 8, '', {
        fontFamily: FONT_BODY,
        fontSize: '15px',
        color: INK,
        backgroundColor: '#8ae1c1',
        padding: { x: 10, y: 5 },
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0)
      .setVisible(false);

    versus.add(this.versusBadge);
    this.updateVersusBadge();

    makeButton(this, 140, 956, 212, 58, t('leaderboard'), {
      variant: 'ghost',
      fontSize: 18,
      onClick: () => void this.openLeaderboard(),
    });

    makeButton(this, 368, 956, 212, 58, t('howTo'), {
      variant: 'ghost',
      fontSize: 18,
      onClick: () => this.openHowTo(),
    });
  }

  private updateVersusBadge(): void {
    if (!this.versusBadge) return;

    const pending = net.pending.length + (net.incoming ? 1 : 0);
    if (pending > 0) {
      this.versusBadge.setText(pending > 9 ? '9+' : String(pending)).setVisible(true);
    } else {
      this.versusBadge.setVisible(false);
    }
  }

  private buildFooter(): void {
    this.add
      .text(W / 2, 1064, `v${VERSION}  ·  ycdesign.fr`, {
        fontFamily: FONT_BODY,
        fontSize: '18px',
        color: MUTED,
      })
      .setOrigin(0.5)
      .setAlpha(0.65);
  }

  private openSettings(): void {
    if (this.modal) return;

    const layer = createLayer(this, 900);
    const dim = drawDimmer(this, 0.7);
    const panel = drawPanel(this, 80, 280, 560, 660, { radius: 34 });

    const title = this.add
      .text(W / 2, 330, t('settings'), {
        fontFamily: FONT_TITLE,
        fontSize: '40px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    const languageLabel = this.add
      .text(120, 430, t('language'), {
        fontFamily: FONT_BODY,
        fontSize: '24px',
        color: TEXT,
      })
      .setOrigin(0, 0.5);

    const language = getLang();
    const frButton = makeButton(this, 400, 404, 90, 52, 'FR', {
      variant: language === 'fr' ? 'primary' : 'ghost',
      fontSize: 22,
      onClick: () => {
        setLang('fr');
        this.scene.restart();
      },
    });
    const enButton = makeButton(this, 500, 404, 90, 52, 'EN', {
      variant: language === 'en' ? 'primary' : 'ghost',
      fontSize: 22,
      onClick: () => {
        setLang('en');
        this.scene.restart();
      },
    });

    const save = loadSave();

    const soundButton = makeButton(
      this,
      430,
      514,
      150,
      52,
      `${save.sound ? t('on') : t('off')}`,
      {
        variant: 'ghost',
        fontSize: 20,
        onClick: () => {
          const next = updateSave({ sound: !loadSave().sound });
          sfx.enabled = next.sound;
          const label = soundButton.getByName('label') as Phaser.GameObjects.Text;
          label.setText(next.sound ? t('on') : t('off'));
        },
      },
    );

    const soundLabel = this.add
      .text(120, 540, t('sound'), {
        fontFamily: FONT_BODY,
        fontSize: '24px',
        color: TEXT,
      })
      .setOrigin(0, 0.5);

    const hapticsButton = makeButton(
      this,
      430,
      624,
      150,
      52,
      `${save.haptics ? t('on') : t('off')}`,
      {
        variant: 'ghost',
        fontSize: 20,
        onClick: () => {
          const next = updateSave({ haptics: !loadSave().haptics });
          const label = hapticsButton.getByName('label') as Phaser.GameObjects.Text;
          label.setText(next.haptics ? t('on') : t('off'));
        },
      },
    );

    const hapticsLabel = this.add
      .text(120, 650, t('haptics'), {
        fontFamily: FONT_BODY,
        fontSize: '24px',
        color: TEXT,
      })
      .setOrigin(0, 0.5);

    const divider = this.add.graphics();
    divider.lineStyle(1, 0x2f3d6b, 0.8);
    divider.lineBetween(120, 716, W - 120, 716);

    const version = this.add
      .text(W / 2, 744, `${t('version')} ${VERSION}`, {
        fontFamily: FONT_BODY,
        fontSize: '18px',
        color: MUTED,
      })
      .setOrigin(0.5, 0);

    const close = makeButton(this, W / 2 - 120, 828, 240, 64, t('close'), {
      variant: 'ghost',
      fontSize: 24,
      onClick: () => this.closeModal(),
    });

    layer.add([
      dim,
      panel,
      title,
      languageLabel,
      frButton,
      enButton,
      soundLabel,
      soundButton,
      hapticsLabel,
      hapticsButton,
      divider,
      version,
      close,
    ]);
    this.modal = layer;
  }

  private openHowTo(): void {
    if (this.modal) return;

    const layer = createLayer(this, 900);
    const dim = drawDimmer(this, 0.7);
    const panel = drawPanel(this, 80, 320, 560, 580, { radius: 34 });

    const title = this.add
      .text(W / 2, 368, t('howTo'), {
        fontFamily: FONT_TITLE,
        fontSize: '36px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    const body = this.add
      .text(W / 2, 442, t('howToText'), {
        fontFamily: FONT_BODY,
        fontSize: '23px',
        color: TEXT,
        align: 'center',
        lineSpacing: 12,
        wordWrap: { width: 470 },
      })
      .setOrigin(0.5, 0);

    const close = makeButton(this, W / 2 - 120, 792, 240, 64, t('close'), {
      variant: 'ghost',
      fontSize: 24,
      onClick: () => this.closeModal(),
    });

    layer.add([dim, panel, title, body, close]);
    this.modal = layer;
  }

  private async openLeaderboard(): Promise<void> {
    if (this.modal) return;

    const layer = createLayer(this, 900);
    const dim = drawDimmer(this, 0.72);
    const panel = drawPanel(this, 46, 130, 628, 980, { radius: 34 });

    const title = this.add
      .text(W / 2, 168, t('leaderboard'), {
        fontFamily: FONT_TITLE,
        fontSize: '36px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    const status = this.add
      .text(W / 2, 520, t('leaderboardLoading'), {
        fontFamily: FONT_BODY,
        fontSize: '21px',
        color: MUTED,
        align: 'center',
      })
      .setOrigin(0.5);

    const close = makeButton(this, W / 2 - 120, 1022, 240, 62, t('close'), {
      variant: 'ghost',
      fontSize: 22,
      onClick: () => this.closeModal(),
    });

    layer.add([dim, panel, title, status, close]);
    this.modal = layer;

    try {
      await ensureSession().catch(() => undefined);
      const data = await fetchLeaderboard(20);
      if (this.modal !== layer) return;

      status.destroy();

      // Player rank bar
      const rankPanel = drawPanel(this, 76, 926, 568, 72, { fill: 0x141d36, radius: 20 });
      const rankLabel =
        data.me && data.me.rank !== null
          ? `${t('yourRank')}  ·  #${data.me.rank}  ·  ${data.me.bestScore} ${t('pts')}`
          : `${t('yourRank')}  ·  ${t('unranked')}`;
      const rankText = this.add
        .text(W / 2, 962, rankLabel, {
          fontFamily: FONT_TITLE,
          fontSize: '21px',
          color: ACCENT_2_HEX,
          fontStyle: 'bold',
        })
        .setOrigin(0.5);
      layer.add([rankPanel, rankText]);

      if (data.players.length === 0) {
        const empty = this.add
          .text(W / 2, 520, t('leaderboardEmpty'), {
            fontFamily: FONT_BODY,
            fontSize: '21px',
            color: MUTED,
            align: 'center',
            wordWrap: { width: 480 },
          })
          .setOrigin(0.5);
        layer.add([empty]);
        return;
      }

      const view = { x: 76, y: 232, w: 568, h: 672 };
      const rowH = 68;
      const rowGap = 10;
      const listContainer = this.add.container(view.x, view.y).setDepth(902);
      const maskShape = this.make.graphics({ x: 0, y: 0 }, false);
      maskShape.fillStyle(0xffffff, 1);
      maskShape.fillRoundedRect(view.x, view.y, view.w, view.h, 20);
      listContainer.setMask(maskShape.createGeometryMask());

      const myId = net.me?.id;
      let y = 0;
      data.players.forEach((player, index) => {
        const rank = index + 1;
        const isMe = Boolean(myId && player.id === myId);
        const rowG = this.add.graphics();
        rowG.fillStyle(isMe ? 0x223854 : 0x141d36, 0.96);
        rowG.fillRoundedRect(0, y, view.w, rowH, 18);
        rowG.lineStyle(2, isMe ? ACCENT_2 : STROKE, isMe ? 0.85 : 0.6);
        rowG.strokeRoundedRect(0, y, view.w, rowH, 18);
        listContainer.add(rowG);

        const medalColor =
          rank === 1 ? '#ffd166' : rank === 2 ? '#d4d8e8' : rank === 3 ? '#f4a261' : MUTED;
        const rankTxt = this.add
          .text(28, y + rowH / 2, `#${rank}`, {
            fontFamily: FONT_TITLE,
            fontSize: '22px',
            color: medalColor,
            fontStyle: 'bold',
          })
          .setOrigin(0.5);

        const avatar = drawAvatar(this, 86, y + rowH / 2, 20, player.avatar, player.pseudo);

        const pseudoTxt = this.add
          .text(122, y + rowH / 2, player.pseudo, {
            fontFamily: FONT_TITLE,
            fontSize: '21px',
            color: isMe ? ACCENT_2_HEX : TEXT,
            fontStyle: 'bold',
          })
          .setOrigin(0, 0.5);

        const scoreTxt = this.add
          .text(view.w - 20, y + rowH / 2, `${player.bestScore}`, {
            fontFamily: FONT_TITLE,
            fontSize: '22px',
            color: HEX[2],
            fontStyle: 'bold',
          })
          .setOrigin(1, 0.5);

        listContainer.add([rankTxt, avatar, pseudoTxt, scoreTxt]);
        y += rowH + rowGap;
      });

      const contentH = y;
      let scroll = 0;
      let scrollStart = 0;
      const applyScroll = (val: number): void => {
        const min = Math.min(0, view.h - contentH);
        scroll = Phaser.Math.Clamp(val, min, 0);
        listContainer.setY(view.y + scroll);
      };

      const zone = this.add
        .zone(view.x + view.w / 2, view.y + view.h / 2, view.w, view.h)
        .setDepth(901)
        .setInteractive();
      this.input.setDraggable(zone);
      zone.on('dragstart', () => {
        scrollStart = scroll;
      });
      zone.on('drag', (_p: Phaser.Input.Pointer, _dx: number, dragY: number) => {
        applyScroll(scrollStart + (dragY - zone.y));
      });

      const onWheel = (pointer: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number): void => {
        if (
          pointer.x >= view.x &&
          pointer.x <= view.x + view.w &&
          pointer.y >= view.y &&
          pointer.y <= view.y + view.h
        ) {
          applyScroll(scroll - dy * 0.6);
        }
      };
      this.input.on('wheel', onWheel);

      layer.add([zone, listContainer]);
      this.modalCleanup = () => {
        this.input.off('wheel', onWheel);
        maskShape.destroy();
      };
    } catch {
      if (this.modal !== layer) return;
      status.setText(t('leaderboardError'));
    }
  }

  private closeModal(): void {
    this.modalCleanup?.();
    this.modalCleanup = null;
    this.modal?.destroy();
    this.modal = null;
  }
}
