import Phaser from 'phaser';
import { sfx } from '../audio';
import { showBanner } from '../ads';
import { getLang, setLang, t } from '../i18n';
import { net } from '../net/store';
import { loadSave, updateSave } from '../storage';
import {
  ACCENT_2,
  COLORS,
  FONT_BODY,
  FONT_TITLE,
  H,
  INK,
  MUTED,
  PANEL,
  TEXT,
  VERSION,
  W,
} from '../theme';
import { drawDimmer, drawPanel, makeButton, makeTextButton, toast } from '../ui';

export class MenuScene extends Phaser.Scene {
  private modal: Phaser.GameObjects.Container | null = null;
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
      .text(W / 2, 164, 'BLOCK', {
        fontFamily: FONT_TITLE,
        fontSize: '104px',
        color: TEXT,
        fontStyle: 'bold',
        stroke: '#0b1224',
        strokeThickness: 12,
      })
      .setOrigin(0.5, 0)
      .setShadow(0, 8, '#000000', 16, true, true);

    this.add
      .text(W / 2, 266, 'PARTY', {
        fontFamily: FONT_TITLE,
        fontSize: '104px',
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

    makeTextButton(this, W / 2, 986, t('howTo'), () => this.openHowTo());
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
      .text(W / 2, H - 44, `v${VERSION}  ·  ycdesign.fr`, {
        fontFamily: FONT_BODY,
        fontSize: '18px',
        color: MUTED,
      })
      .setOrigin(0.5)
      .setAlpha(0.65);
  }

  private openSettings(): void {
    if (this.modal) return;

    const layer = this.add.container(0, 0).setDepth(1000);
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

    const layer = this.add.container(0, 0).setDepth(1000);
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

  private closeModal(): void {
    this.modal?.destroy();
    this.modal = null;
  }
}
