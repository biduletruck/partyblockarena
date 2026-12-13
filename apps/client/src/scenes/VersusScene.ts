import Phaser from 'phaser';
import type { PublicUser } from '@blockparty/protocol';
import { sfx } from '../audio';
import { domPrompt } from '../dom';
import { noticeText, t } from '../i18n';
import { ensureSession, fetchMatchHistory, updateProfile, type MatchHistoryEntry } from '../net/api';
import { net } from '../net/store';
import { loadSave, updateSave } from '../storage';
import {
  ACCENT,
  ACCENT_2,
  ACCENT_HEX,
  DANGER,
  DANGER_HEX,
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
import { createLayer, drawAvatar, drawDimmer, drawPanel, makeButton, toast } from '../ui';

const VIEW = { x: 32, y: 318, w: 656, h: 604 };
const ROW_H = 92;
const ROW_GAP = 12;

type Tab = 'online' | 'friends' | 'history';

export class VersusScene extends Phaser.Scene {
  private dynamic!: Phaser.GameObjects.Container;
  private modalLayer: ReturnType<typeof createLayer> | null = null;
  private listContent!: Phaser.GameObjects.Container;
  private listMask!: Phaser.Display.Masks.GeometryMask;

  private tab: Tab = 'online';
  private matches: MatchHistoryEntry[] = [];
  private matchesLoaded = false;
  private scroll = 0;
  private scrollStart = 0;
  private contentHeight = 0;

  private unsubscribe: (() => void) | null = null;
  private lastNoticeAt = 0;
  private inviteModalId: string | null = null;
  private waitingModalId: string | null = null;

  constructor() {
    super('Versus');
  }

  create(): void {
    sfx.enabled = loadSave().sound;
    this.tab = 'online';
    this.matches = [];
    this.matchesLoaded = false;
    this.scroll = 0;
    this.lastNoticeAt = 0;
    this.inviteModalId = null;
    this.waitingModalId = null;
    this.modalLayer = null;

    this.drawBackground();

    this.dynamic = this.add.container(0, 0).setDepth(10);

    this.listContent = this.add.container(0, VIEW.y).setDepth(11);
    const maskShape = this.make.graphics({ x: 0, y: 0 }, false);
    maskShape.fillStyle(0xffffff, 1);
    maskShape.fillRoundedRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h, 24);
    this.listMask = maskShape.createGeometryMask();
    this.listContent.setMask(this.listMask);

    this.buildTopBar();
    this.buildScroller();
    this.refresh();

    this.unsubscribe = net.subscribe(() => this.refresh());

    void this.bootstrap();

    this.cameras.main.fadeIn(200, 15, 23, 42);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribe?.();
      this.unsubscribe = null;
    });
  }

  private async bootstrap(): Promise<void> {
    try {
      await net.connect();
      const me = net.me;
      if (me) {
        updateSave({ pseudo: me.pseudo, avatar: me.avatar });
      }
    } catch {
      // The refresh loop renders the offline state with a retry button.
    }
    this.refresh();
  }

  // --------------------------------------------------------------- chrome

  private drawBackground(): void {
    const background = this.add.graphics();
    background.fillGradientStyle(0x16224a, 0x101a33, 0x090f1f, 0x090f1f, 1);
    background.fillRect(0, 0, W, H);

    this.add
      .image(W / 2, 240, 'glow')
      .setScale(4.6)
      .setTint(0xc3a6ff)
      .setAlpha(0.16)
      .setBlendMode(Phaser.BlendModes.ADD);
  }

  private buildTopBar(): void {
    makeButton(this, 24, 34, 132, 52, t('back'), {
      variant: 'ghost',
      fontSize: 20,
      onClick: () => {
        net.declineInvite();
        this.scene.start('Menu');
      },
    });

    this.add
      .text(W / 2, 60, t('versus'), {
        fontFamily: FONT_TITLE,
        fontSize: '34px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(10);
  }

  private buildScroller(): void {
    const zone = this.add
      .zone(VIEW.x + VIEW.w / 2, VIEW.y + VIEW.h / 2, VIEW.w, VIEW.h)
      .setDepth(9)
      .setInteractive();

    this.input.setDraggable(zone);

    zone.on('dragstart', () => {
      this.scrollStart = this.scroll;
    });

    zone.on('drag', (_pointer: Phaser.Input.Pointer, _dragX: number, dragY: number) => {
      const delta = dragY - zone.y;
      this.applyScroll(this.scrollStart + delta);
    });

    this.input.on(
      'wheel',
      (pointer: Phaser.Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
        if (!this.insideViewport(pointer)) return;
        this.applyScroll(this.scroll - dy * 0.6);
      },
    );
  }

  private insideViewport(pointer: Phaser.Input.Pointer): boolean {
    return (
      pointer.x >= VIEW.x &&
      pointer.x <= VIEW.x + VIEW.w &&
      pointer.y >= VIEW.y &&
      pointer.y <= VIEW.y + VIEW.h
    );
  }

  private applyScroll(value: number): void {
    const min = Math.min(0, VIEW.h - this.contentHeight);
    this.scroll = Phaser.Math.Clamp(value, min, 0);
    this.listContent.setY(VIEW.y + this.scroll);
  }

  // --------------------------------------------------------------- refresh

  private refresh(): void {
    this.dynamic.removeAll(true);

    this.buildProfile();
    this.buildTabs();

    this.contentHeight = this.buildList();
    this.applyScroll(this.scroll);

    this.buildFooter();
    this.syncInviteModal();
    this.syncWaitingModal();
    this.syncNotice();
  }

  private buildProfile(): void {
    const panel = drawPanel(this, 32, 112, 656, 116, { radius: 28 });
    this.dynamic.add(panel);

    const me = net.me;
    const pseudo = me?.pseudo ?? loadSave().pseudo ?? '…';
    const avatarIndex = me?.avatar ?? loadSave().avatar ?? 0;

    const avatar = drawAvatar(this, 84, 170, 34, avatarIndex, pseudo);
    this.dynamic.add(avatar);

    const name = this.add
      .text(136, 140, pseudo, {
        fontFamily: FONT_TITLE,
        fontSize: '28px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0, 0);
    this.dynamic.add(name);

    const code = me?.code ?? '------';
    const codeLabel = this.add
      .text(136, 182, `${t('myCode')} · ${code}`, {
        fontFamily: FONT_BODY,
        fontSize: '19px',
        color: ACCENT_HEX,
        fontStyle: 'bold',
      })
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });

    codeLabel.on('pointerup', () => {
      void this.copyCode(code);
    });
    this.dynamic.add(codeLabel);

    const edit = makeButton(this, 528, 146, 128, 48, t('edit'), {
      variant: 'ghost',
      fontSize: 18,
      onClick: () => this.openPseudoEditor(),
    });
    this.dynamic.add(edit);
  }

  private buildTabs(): void {
    this.makeTab(32, 244, 210, 56, t('tabOnline'), this.tab === 'online', () => {
      this.tab = 'online';
      this.scroll = 0;
      this.refresh();
    });

    const friendCount = net.friends.length + net.pending.length;
    const friendsLabel = friendCount > 0 ? `${t('tabFriends')} ${friendCount}` : t('tabFriends');
    this.makeTab(255, 244, 210, 56, friendsLabel, this.tab === 'friends', () => {
      this.tab = 'friends';
      this.scroll = 0;
      this.refresh();
    });

    this.makeTab(478, 244, 210, 56, t('tabHistory'), this.tab === 'history', () => {
      this.tab = 'history';
      this.scroll = 0;
      this.refresh();
      void this.loadHistory();
    });
  }

  private makeTab(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    active: boolean,
    onClick: () => void,
  ): void {
    const graphics = this.add.graphics();
    if (active) {
      graphics.fillStyle(ACCENT, 1);
      graphics.fillRoundedRect(x, y, width, height, 18);
    } else {
      graphics.fillStyle(PANEL, 0.9);
      graphics.fillRoundedRect(x, y, width, height, 18);
      graphics.lineStyle(2, STROKE, 0.9);
      graphics.strokeRoundedRect(x, y, width, height, 18);
    }

    const text = this.add
      .text(x + width / 2, y + height / 2, label, {
        fontFamily: FONT_TITLE,
        fontSize: '18px',
        color: active ? INK : TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const hit = this.add
      .zone(x + width / 2, y + height / 2, width, height)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => {
      sfx.button();
      onClick();
    });

    this.dynamic.add([graphics, text, hit]);
  }

  private buildList(): number {
    this.listContent.removeAll(true);

    if (this.tab === 'history') {
      return this.buildHistoryList();
    }

    const rows = this.tab === 'online' ? this.onlineRows() : this.friendRows();

    if (rows.length === 0) {
      const title = this.add
        .text(W / 2, 170, this.tab === 'online' ? t('noPlayers') : t('noFriends'), {
          fontFamily: FONT_BODY,
          fontSize: '22px',
          color: TEXT,
          align: 'center',
          wordWrap: { width: 520 },
        })
        .setOrigin(0.5, 0);

      const hint = this.add
        .text(W / 2, 212, this.tab === 'online' ? t('noPlayersHint') : t('noFriendsHint'), {
          fontFamily: FONT_BODY,
          fontSize: '18px',
          color: MUTED,
          align: 'center',
          wordWrap: { width: 480 },
        })
        .setOrigin(0.5, 0);

      this.listContent.add([title, hint]);
      return 300;
    }

    let y = 0;
    for (const row of rows) {
      this.buildRow(y, row);
      y += ROW_H + ROW_GAP;
    }

    return y;
  }

  private onlineRows(): Array<{ user: PublicUser; kind: 'online' }> {
    const me = net.me;
    return net.players
      .filter((user) => user.id !== me?.id)
      .map((user) => ({ user, kind: 'online' as const }));
  }

  private friendRows(): Array<{ user: PublicUser; kind: 'friend' | 'request' }> {
    const requests = net.pending.map((user) => ({ user, kind: 'request' as const }));
    const friends = net.friends.map((user) => ({ user, kind: 'friend' as const }));
    return [...requests, ...friends];
  }

  private buildRow(
    offsetY: number,
    entry: { user: PublicUser; kind: 'online' | 'friend' | 'request' },
  ): void {
    const { user, kind } = entry;
    const y = offsetY;
    const width = VIEW.w;

    const panel = this.add.graphics();
    panel.fillStyle(kind === 'request' ? 0x243a52 : PANEL, 0.94);
    panel.fillRoundedRect(0, y, width, ROW_H, 22);
    panel.lineStyle(2, kind === 'request' ? ACCENT_2 : STROKE, kind === 'request' ? 0.7 : 0.85);
    panel.strokeRoundedRect(0, y, width, ROW_H, 22);
    this.listContent.add(panel);

    const avatar = drawAvatar(this, 52, y + ROW_H / 2, 26, user.avatar, user.pseudo);
    this.listContent.add(avatar);

    const name = this.add
      .text(94, y + 20, user.pseudo, {
        fontFamily: FONT_TITLE,
        fontSize: '23px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0, 0);
    this.listContent.add(name);

    const subtitle =
      kind === 'request'
        ? t('requests')
        : user.online
          ? user.status === 'in_game'
            ? t('inGame')
            : t('online')
          : t('offline');

    const statusColor = kind === 'request' ? HEX[2] : user.online ? HEX[2] : MUTED;

    const sub = this.add
      .text(94, y + 50, `#${user.code} · ${subtitle}`, {
        fontFamily: FONT_BODY,
        fontSize: '16px',
        color: statusColor,
      })
      .setOrigin(0, 0);
    this.listContent.add(sub);

    if (kind === 'request') {
      const accept = makeButton(this, width - 158, y + 20, 142, 52, t('accept'), {
        fontSize: 18,
        onClick: () => net.acceptFriend(user.id),
      });
      this.listContent.add(accept);
      return;
    }

    const canInvite = user.online && user.status !== 'in_game';
    const inviteX = kind === 'friend' ? width - 216 : width - 158;
    const inviteW = kind === 'friend' ? 140 : 142;
    const invite = makeButton(this, inviteX, y + 20, inviteW, 52, t('invite'), {
      variant: canInvite ? 'primary' : 'ghost',
      fontSize: 18,
      disabled: !canInvite,
      onClick: () => {
        if (!canInvite) return;
        net.sendInvite(user.id);
        toast(this, t('inviteSent', { name: user.pseudo }), 1150);
      },
    });
    this.listContent.add(invite);

    if (kind === 'friend') {
      const remove = makeButton(this, width - 66, y + 20, 50, 52, '×', {
        variant: 'ghost',
        fontSize: 24,
        onClick: () => this.openRemoveFriendConfirm(user),
      });
      this.listContent.add(remove);
    }
  }

  private async loadHistory(): Promise<void> {
    try {
      await ensureSession();
      this.matches = await fetchMatchHistory();
      this.matchesLoaded = true;
      if (this.tab === 'history') this.refresh();
    } catch {
      this.matchesLoaded = true;
      if (this.tab === 'history') this.refresh();
    }
  }

  private buildHistoryList(): number {
    if (!this.matchesLoaded && this.matches.length === 0) {
      const loading = this.add
        .text(W / 2, 180, t('connecting'), {
          fontFamily: FONT_BODY,
          fontSize: '21px',
          color: MUTED,
        })
        .setOrigin(0.5, 0);
      this.listContent.add(loading);
      return 300;
    }

    if (this.matches.length === 0) {
      const title = this.add
        .text(W / 2, 170, t('noMatches'), {
          fontFamily: FONT_BODY,
          fontSize: '22px',
          color: TEXT,
          align: 'center',
          wordWrap: { width: 520 },
        })
        .setOrigin(0.5, 0);

      const hint = this.add
        .text(W / 2, 212, t('noMatchesHint'), {
          fontFamily: FONT_BODY,
          fontSize: '18px',
          color: MUTED,
          align: 'center',
          wordWrap: { width: 480 },
        })
        .setOrigin(0.5, 0);

      this.listContent.add([title, hint]);
      return 300;
    }

    const width = VIEW.w;
    let y = 0;
    for (const match of this.matches) {
      const isWin = match.outcome === 'win';
      const isLoss = match.outcome === 'loss';
      const accentColor = isWin ? ACCENT_2 : isLoss ? DANGER : STROKE;
      const badgeText = isWin ? t('matchWin') : isLoss ? t('matchLoss') : t('matchDraw');
      const badgeColor = isWin ? '#8ae1c1' : isLoss ? '#ff8e9e' : '#ffd166';

      const panel = this.add.graphics();
      panel.fillStyle(PANEL, 0.94);
      panel.fillRoundedRect(0, y, width, ROW_H, 22);
      panel.lineStyle(2, accentColor, isWin || isLoss ? 0.65 : 0.8);
      panel.strokeRoundedRect(0, y, width, ROW_H, 22);
      this.listContent.add(panel);

      const avatar = drawAvatar(
        this,
        52,
        y + ROW_H / 2,
        26,
        match.opponent.avatar,
        match.opponent.pseudo,
      );

      const oppName = this.add
        .text(94, y + 18, `vs ${match.opponent.pseudo}`, {
          fontFamily: FONT_TITLE,
          fontSize: '22px',
          color: TEXT,
          fontStyle: 'bold',
        })
        .setOrigin(0, 0);

      const dateStr = new Date(match.endedAt ?? match.startedAt).toLocaleDateString(undefined, {
        day: '2-digit',
        month: '2-digit',
      });
      const scoreLine = this.add
        .text(94, y + 50, `${match.myScore} – ${match.opponentScore}  ·  ${dateStr}`, {
          fontFamily: FONT_BODY,
          fontSize: '17px',
          color: MUTED,
        })
        .setOrigin(0, 0);

      const badge = this.add
        .text(width - 24, y + ROW_H / 2, badgeText, {
          fontFamily: FONT_TITLE,
          fontSize: '17px',
          color: INK,
          backgroundColor: badgeColor,
          padding: { x: 14, y: 8 },
          fontStyle: 'bold',
        })
        .setOrigin(1, 0.5);

      this.listContent.add([avatar, oppName, scoreLine, badge]);
      y += ROW_H + ROW_GAP;
    }

    return y;
  }

  private openRemoveFriendConfirm(user: PublicUser): void {
    this.clearModal();
    const dim = drawDimmer(this, 0.72);
    const panel = drawPanel(this, 74, 420, 572, 340, { radius: 32 });

    const title = this.add
      .text(W / 2, 466, t('removeFriendTitle'), {
        fontFamily: FONT_TITLE,
        fontSize: '30px',
        color: TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    const msg = this.add
      .text(W / 2, 524, t('removeFriendMessage', { name: user.pseudo }), {
        fontFamily: FONT_BODY,
        fontSize: '21px',
        color: MUTED,
        align: 'center',
        wordWrap: { width: 480 },
      })
      .setOrigin(0.5, 0);

    const cancel = makeButton(this, 108, 650, 240, 68, t('cancel'), {
      variant: 'ghost',
      fontSize: 22,
      onClick: () => this.clearModal(),
    });

    const confirm = makeButton(this, 372, 650, 240, 68, t('confirm'), {
      variant: 'danger',
      fontSize: 22,
      onClick: () => {
        this.clearModal();
        net.removeFriend(user.id);
      },
    });

    this.addModal([dim, panel, title, msg, cancel, confirm]);
  }

  private buildFooter(): void {
    const connection = net.connection;

    if (connection === 'online') {
      const add = makeButton(this, W / 2 - 220, 986, 440, 74, t('addFriend'), {
        variant: 'ghost',
        fontSize: 24,
        onClick: () => this.openAddFriend(),
      });
      this.dynamic.add(add);

      const hint = this.add
        .text(W / 2, 1084, t('copyHint'), {
          fontFamily: FONT_BODY,
          fontSize: '16px',
          color: MUTED,
        })
        .setOrigin(0.5, 0)
        .setAlpha(0.7);
      this.dynamic.add(hint);
      return;
    }

    const label =
      connection === 'connecting'
        ? t('connecting')
        : connection === 'error'
          ? t('serverOffline')
          : t('connecting');

    const message = this.add
      .text(W / 2, 960, label, {
        fontFamily: FONT_BODY,
        fontSize: '20px',
        color: connection === 'error' ? DANGER_HEX : MUTED,
      })
      .setOrigin(0.5, 0);
    this.dynamic.add(message);

    if (connection === 'error' || connection === 'offline') {
      const retry = makeButton(this, W / 2 - 160, 1006, 320, 66, t('retry'), {
        fontSize: 24,
        onClick: () => {
          void this.bootstrap();
        },
      });
      this.dynamic.add(retry);

      const hint = this.add
        .text(W / 2, 1090, t('serverOfflineHint'), {
          fontFamily: FONT_BODY,
          fontSize: '16px',
          color: MUTED,
          align: 'center',
          wordWrap: { width: 480 },
        })
        .setOrigin(0.5, 0);
      this.dynamic.add(hint);
    }
  }

  // --------------------------------------------------------------- modals

  private clearModal(): void {
    this.modalLayer?.destroy();
    this.modalLayer = null;
  }

  /** Modal pieces sit on the scene display list so buttons stay clickable. */
  private addModal(objects: Phaser.GameObjects.GameObject[]): void {
    if (!this.modalLayer) this.modalLayer = createLayer(this, 900);
    this.modalLayer.add(objects);
  }

  private syncNotice(): void {
    const notice = net.notice;
    if (!notice || notice.at <= this.lastNoticeAt) return;
    this.lastNoticeAt = notice.at;
    net.clearNotice();
    toast(this, noticeText(notice.code), 1150);
  }

  private syncInviteModal(): void {
    const invite = net.incoming;

    if (!invite) {
      if (this.inviteModalId) {
        this.clearModal();
        this.inviteModalId = null;
      }
      return;
    }

    if (this.inviteModalId === invite.id) return;

    this.clearModal();
    this.inviteModalId = invite.id;

    const dim = drawDimmer(this, 0.72);
    const panel = drawPanel(this, 60, 420, 600, 420, { radius: 32 });

    const title = this.add
      .text(W / 2, 470, t('inviteFrom', { name: invite.from.pseudo }), {
        fontFamily: FONT_TITLE,
        fontSize: '30px',
        color: TEXT,
        fontStyle: 'bold',
        align: 'center',
        wordWrap: { width: 520 },
      })
      .setOrigin(0.5, 0);

    const avatar = drawAvatar(this, W / 2, 590, 40, invite.from.avatar, invite.from.pseudo);

    const subtitle = this.add
      .text(W / 2, 646, t('inviteSubtitle'), {
        fontFamily: FONT_BODY,
        fontSize: '18px',
        color: MUTED,
        align: 'center',
        wordWrap: { width: 500 },
      })
      .setOrigin(0.5, 0);

    const accept = makeButton(this, W / 2 - 250, 716, 240, 76, t('accept'), {
      fontSize: 26,
      onClick: () => {
        this.clearModal();
        this.inviteModalId = null;
        net.acceptInvite();
      },
    });

    const decline = makeButton(this, W / 2 + 10, 716, 240, 76, t('decline'), {
      variant: 'ghost',
      fontSize: 24,
      onClick: () => {
        this.clearModal();
        this.inviteModalId = null;
        net.declineInvite();
      },
    });

    this.addModal([dim, panel, title, avatar, subtitle, accept, decline]);
  }

  private syncWaitingModal(): void {
    const invite = net.outgoing;

    if (!invite) {
      if (this.waitingModalId) {
        this.clearModal();
        this.waitingModalId = null;
      }
      return;
    }

    if (this.waitingModalId === invite.id) return;

    this.clearModal();
    this.waitingModalId = invite.id;

    const dim = drawDimmer(this, 0.7);
    const panel = drawPanel(this, 70, 470, 580, 320, { radius: 32 });

    const title = this.add
      .text(W / 2, 520, t('waitingFor', { name: invite.to.pseudo }), {
        fontFamily: FONT_TITLE,
        fontSize: '26px',
        color: TEXT,
        fontStyle: 'bold',
        align: 'center',
        wordWrap: { width: 500 },
      })
      .setOrigin(0.5, 0);

    const dots = this.add
      .text(W / 2, 578, '• • •', {
        fontFamily: FONT_BODY,
        fontSize: '30px',
        color: ACCENT_HEX,
      })
      .setOrigin(0.5, 0);

    const cancel = makeButton(this, W / 2 - 120, 650, 240, 68, t('cancel'), {
      variant: 'ghost',
      fontSize: 22,
      onClick: () => {
        this.clearModal();
        this.waitingModalId = null;
        net.cancelOutgoing();
      },
    });

    this.addModal([dim, panel, title, dots, cancel]);
  }

  // --------------------------------------------------------------- actions

  private async copyCode(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      toast(this, t('copied'), 1150);
    } catch {
      toast(this, code, 1150);
    }
  }

  private openAddFriend(): void {
    domPrompt({
      title: t('addFriendTitle'),
      message: t('addFriendMessage'),
      placeholder: t('addFriendPlaceholder'),
      maxLength: 8,
      uppercase: true,
      confirmLabel: t('add'),
      cancelLabel: t('cancel'),
      onSubmit: (value) => {
        if (value.length < 4) {
          toast(this, t('noticeFriendCode'), 1150);
          return;
        }
        net.requestFriend(value);
      },
    });
  }

  private openPseudoEditor(): void {
    const current = net.me?.pseudo ?? loadSave().pseudo ?? '';
    domPrompt({
      title: t('pseudoTitle'),
      message: t('pseudoMessage'),
      value: current,
      maxLength: 16,
      confirmLabel: t('save'),
      cancelLabel: t('cancel'),
      onSubmit: (value) => {
        if (value.length < 3) {
          toast(this, t('pseudoMessage'), 1150);
          return;
        }
        updateSave({ pseudo: value });
        void (async () => {
          try {
            await ensureSession();
            const user = await updateProfile({ pseudo: value });
            if (net.me) net.me = { ...net.me, ...user, online: true };
            toast(this, t('save'), 1150);
            this.refresh();
          } catch {
            toast(this, t('serverOffline'), 1150);
          }
        })();
      },
    });
  }
}
