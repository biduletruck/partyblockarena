import { loadSave, updateSave, type Lang } from './storage';

const FR = {
  tagline: 'Pose. Aligne. Explose.',
  play: 'JOUER',
  versus: '1 VS 1',
  comingSoon: 'Bientôt disponible',
  best: 'MEILLEUR SCORE',
  score: 'SCORE',
  lines: 'LIGNES',
  combo: 'COMBO',
  pause: 'PAUSE',
  resume: 'REPRENDRE',
  restart: 'REJOUER',
  menu: 'MENU',
  settings: 'RÉGLAGES',
  language: 'Langue',
  sound: 'Son',
  haptics: 'Vibrations',
  on: 'OUI',
  off: 'NON',
  close: 'FERMER',
  gameOver: 'PARTIE TERMINÉE',
  newRecord: 'NOUVEAU RECORD !',
  finalScore: 'SCORE FINAL',
  maxCombo: 'COMBO MAX',
  playAgain: 'REJOUER',
  howTo: 'COMMENT JOUER',
  howToText:
    "Glisse les pièces sur la grille.\nRemplis une ligne ou une colonne pour l'effacer.\nEnchaîne les effacements pour multiplier ton score.\nLa partie s'arrête quand aucune pièce ne rentre.",
  dragHint: 'GLISSE UNE PIÈCE SUR LA GRILLE',
  version: 'version',
  linesCleared: '{n} LIGNE(S)',
  comboX: 'COMBO x{n}',
  points: '+{n}',
  player: 'Joueur',
  opponent: 'Adversaire',
  friends: 'AMIS',
  online: 'En ligne',
  inGame: 'En partie',
  offline: 'Hors ligne',
  invite: 'DÉFIER',
  search: 'RECHERCHER',
  addFriend: 'AJOUTER UN AMI',
  code: 'CODE',
  copy: 'COPIER',
  copied: 'Copié !',
  waiting: 'En attente…',
  matchStarting: 'Le duel commence…',
  youWin: 'VICTOIRE !',
  youLose: 'DÉFAITE',
  draw: 'ÉGALITÉ',
  rematch: 'REVANCHE',
  leave: 'QUITTER',
  connecting: 'Connexion…',

  // 1v1 lobby
  back: 'RETOUR',
  tabOnline: 'EN LIGNE',
  tabFriends: 'AMIS',
  playersOnline: 'JOUEURS EN LIGNE',
  noPlayers: 'Personne en ligne pour le moment.',
  noPlayersHint: 'Ouvre le jeu sur un autre appareil pour tester un duel.',
  noFriends: 'Aucun ami pour le moment.',
  noFriendsHint: 'Ajoute un ami avec son code à 6 caractères.',
  myCode: 'MON CODE',
  pseudo: 'PSEUDO',
  edit: 'MODIFIER',
  addFriendTitle: 'AJOUTER UN AMI',
  addFriendMessage: 'Entre le code à 6 caractères de ton ami.',
  addFriendPlaceholder: 'CODE',
  add: 'AJOUTER',
  cancel: 'ANNULER',
  save: 'ENREGISTRER',
  requests: 'DEMANDES',
  accept: 'ACCEPTER',
  decline: 'REFUSER',
  remove: 'RETIRER',
  pseudoTitle: 'TON PSEUDO',
  pseudoMessage: 'De 3 à 16 caractères. Visible par les autres joueurs.',
  inviteSent: 'Invitation envoyée à {name}',
  waitingFor: 'En attente de {name}…',
  inviteFrom: '{name} te défie !',
  inviteSubtitle: 'Course de 90 secondes, mêmes pièces pour les deux.',
  retry: 'RÉESSAYER',
  serverOffline: 'Serveur injoignable',
  adsNotice: 'Des publicités financent le jeu.',
  serverOfflineHint: 'Vérifie que le serveur tourne sur le port 3000.',
  inMatch: 'EN DUEL',
  duelReady: 'PRÊT ?',
  duelGo: 'GO !',
  time: 'TEMPS',
  you: 'TOI',
  waitingOpponent: "En attente de l'adversaire…",
  opponentLeft: "L'adversaire a quitté la partie.",
  rematchSent: 'Demande de revanche envoyée',
  copyHint: 'Appuie sur ton code pour le copier',
  noticeDefault: 'Action impossible pour le moment.',
  noticeFriendRequested: 'Demande envoyée !',
  noticeFriendAccepted: 'Ami ajouté !',
  noticeFriendNotFound: 'Aucun joueur avec ce code.',
  noticeFriendAlready: 'Vous êtes déjà amis.',
  noticeFriendSelf: "C'est ton propre code.",
  noticeFriendCode: 'Entre un code valide.',
  noticeFriendNoRequest: 'Aucune demande en attente.',
  noticeFriendRemoved: 'Ami retiré.',
  noticeInviteSelf: 'Tu ne peux pas te défier toi-même.',
  noticeInviteBusy: 'Tu es déjà en duel.',
  noticeInviteTargetBusy: 'Ce joueur est déjà en duel.',
  noticeInviteOffline: "Ce joueur n'est plus en ligne.",
  noticeInviteExpired: "L'invitation a expiré.",
  noticeInviteStranger: 'Duel entre inconnus : reste fair-play !',
  noticeMatchTimeout: 'Temps écoulé.',
  noticeMatchLeft: "L'adversaire a quitté la partie.",
  noticeMatchAdjusted: 'Score vérifié par le serveur.',

  // Phase B: hint, tutorial, leaderboard, history, friend removal
  hint: 'INDICE',
  noHintsLeft: 'Plus aucun indice pour cette partie.',
  tutorialTitle: 'BIENVENUE !',
  tutorialStep1: '1. Glisse une pièce du bas sur la grille 8×8.',
  tutorialStep2: '2. Complète une ligne ou une colonne pour l’effacer.',
  tutorialStep3: '3. Enchaîne les effacements pour multiplier ton score !',
  tutorialStart: "C'EST PARTI !",
  leaderboard: 'CLASSEMENT',
  leaderboardEmpty: 'Aucun score enregistré pour le moment.',
  leaderboardLoading: 'Chargement du classement…',
  leaderboardError: 'Impossible de charger le classement.',
  yourRank: 'TON RANG',
  unranked: 'Non classé',
  pts: 'pts',
  tabHistory: 'HISTORIQUE',
  noMatches: 'Aucun duel joué pour le moment.',
  noMatchesHint: 'Défie un joueur en ligne ou un ami pour démarrer !',
  matchWin: 'VICTOIRE',
  matchLoss: 'DÉFAITE',
  matchDraw: 'ÉGALITÉ',
  removeFriendTitle: 'RETIRER CET AMI ?',
  removeFriendMessage: 'Voulez-vous vraiment retirer {name} de vos amis ?',
  confirm: 'CONFIRMER',

  // 1v1 combat bonuses & maluses
  duelShield: 'BOUCLIER',
  duelFever: 'FEVER ×2',
  duelShieldBlocked: 'BOUCLIER ! ATTAQUE PARÉE',
  duelStoneCleared: '-1 PIERRE !',
  duelBonus50: '+50 BONUS !',
  duelComboBroken: 'COMBO BRISÉ !',
  duelSlotFrozen: 'PIÈCE GELÉE 5s !',
  duelStonesIncoming: '+{n} PIERRE(S) !',

  // Solo revive (rewarded ad)
  reviveTitle: 'CONTINUER ?',
  reviveSubtitle: 'Regarde une vidéo pour libérer le centre du plateau',
  reviveWatch: 'CONTINUER (PUB)',
  reviveSkip: 'NON MERCI',
  reviveLoading: 'Chargement de la pub…',
  reviveGranted: 'SECONDE CHANCE !',
  reviveFailed: 'Pub indisponible ou interrompue.',
  perfectClear: 'PLATEAU VIDE !',
  newTheme: 'THÈME : {name}',

  // Advanced scoring badges
  bonusCross: 'CROIX +150',
  bonusClutch: 'SAUVETAGE ×1.5',
  bonusTraySweep: 'LOT PARFAIT +200',
  bonusPerfectClear: '+500 · ×5 (2×)',
  boostBadge: '⚡ ×5 ({n})',
  levelBadge: 'NIV.{n}',
} as const;

export type TranslationKey = keyof typeof FR;

const EN: Record<TranslationKey, string> = {
  tagline: 'Drop. Align. Blast.',
  play: 'PLAY',
  versus: '1 VS 1',
  comingSoon: 'Coming soon',
  best: 'BEST SCORE',
  score: 'SCORE',
  lines: 'LINES',
  combo: 'COMBO',
  pause: 'PAUSE',
  resume: 'RESUME',
  restart: 'RESTART',
  menu: 'MENU',
  settings: 'SETTINGS',
  language: 'Language',
  sound: 'Sound',
  haptics: 'Haptics',
  on: 'ON',
  off: 'OFF',
  close: 'CLOSE',
  gameOver: 'GAME OVER',
  newRecord: 'NEW RECORD!',
  finalScore: 'FINAL SCORE',
  maxCombo: 'MAX COMBO',
  playAgain: 'PLAY AGAIN',
  howTo: 'HOW TO PLAY',
  howToText:
    'Drag pieces onto the board.\nFill a row or a column to clear it.\nChain clears to multiply your score.\nThe game ends when no piece fits.',
  dragHint: 'DRAG A PIECE ONTO THE BOARD',
  version: 'version',
  linesCleared: '{n} LINE(S)',
  comboX: 'COMBO x{n}',
  points: '+{n}',
  player: 'Player',
  opponent: 'Opponent',
  friends: 'FRIENDS',
  online: 'Online',
  inGame: 'In game',
  offline: 'Offline',
  invite: 'CHALLENGE',
  search: 'SEARCH',
  addFriend: 'ADD FRIEND',
  code: 'CODE',
  copy: 'COPY',
  copied: 'Copied!',
  waiting: 'Waiting…',
  matchStarting: 'Match starting…',
  youWin: 'YOU WIN!',
  youLose: 'YOU LOSE',
  draw: 'DRAW',
  rematch: 'REMATCH',
  leave: 'LEAVE',
  connecting: 'Connecting…',

  back: 'BACK',
  tabOnline: 'ONLINE',
  tabFriends: 'FRIENDS',
  playersOnline: 'PLAYERS ONLINE',
  noPlayers: 'Nobody is online right now.',
  noPlayersHint: 'Open the game on another device to try a duel.',
  noFriends: 'No friends yet.',
  noFriendsHint: 'Add a friend with their 6-character code.',
  myCode: 'MY CODE',
  pseudo: 'NICKNAME',
  edit: 'EDIT',
  addFriendTitle: 'ADD A FRIEND',
  addFriendMessage: "Enter your friend's 6-character code.",
  addFriendPlaceholder: 'CODE',
  add: 'ADD',
  cancel: 'CANCEL',
  save: 'SAVE',
  requests: 'REQUESTS',
  accept: 'ACCEPT',
  decline: 'DECLINE',
  remove: 'REMOVE',
  pseudoTitle: 'YOUR NICKNAME',
  pseudoMessage: '3 to 16 characters. Visible to other players.',
  inviteSent: 'Invite sent to {name}',
  waitingFor: 'Waiting for {name}…',
  inviteFrom: '{name} is challenging you!',
  inviteSubtitle: '90-second race, same pieces for both players.',
  retry: 'RETRY',
  serverOffline: 'Server unreachable',
  adsNotice: 'Ads keep the game free.',
  serverOfflineHint: 'Make sure the server runs on port 3000.',
  inMatch: 'IN MATCH',
  duelReady: 'READY?',
  duelGo: 'GO!',
  time: 'TIME',
  you: 'YOU',
  waitingOpponent: 'Waiting for the opponent…',
  opponentLeft: 'The opponent left the match.',
  rematchSent: 'Rematch request sent',
  copyHint: 'Tap your code to copy it',
  noticeDefault: 'That action is not available right now.',
  noticeFriendRequested: 'Request sent!',
  noticeFriendAccepted: 'Friend added!',
  noticeFriendNotFound: 'No player with that code.',
  noticeFriendAlready: 'You are already friends.',
  noticeFriendSelf: 'That is your own code.',
  noticeFriendCode: 'Enter a valid code.',
  noticeFriendNoRequest: 'No pending request.',
  noticeFriendRemoved: 'Friend removed.',
  noticeInviteSelf: "You can't challenge yourself.",
  noticeInviteBusy: 'You are already in a match.',
  noticeInviteTargetBusy: 'That player is already in a match.',
  noticeInviteOffline: 'That player is offline now.',
  noticeInviteExpired: 'The invite expired.',
  noticeInviteStranger: 'Stranger duel: play fair!',
  noticeMatchTimeout: 'Time is up.',
  noticeMatchLeft: 'The opponent left the match.',
  noticeMatchAdjusted: 'Score checked by the server.',

  // Phase B: hint, tutorial, leaderboard, history, friend removal
  hint: 'HINT',
  noHintsLeft: 'No hints left for this run.',
  tutorialTitle: 'WELCOME!',
  tutorialStep1: '1. Drag a piece from the tray onto the 8×8 board.',
  tutorialStep2: '2. Fill a full row or column to clear it.',
  tutorialStep3: '3. Chain clears in a row to multiply your score!',
  tutorialStart: "LET'S PLAY!",
  leaderboard: 'LEADERBOARD',
  leaderboardEmpty: 'No scores recorded yet.',
  leaderboardLoading: 'Loading leaderboard…',
  leaderboardError: 'Could not load the leaderboard.',
  yourRank: 'YOUR RANK',
  unranked: 'Unranked',
  pts: 'pts',
  tabHistory: 'HISTORY',
  noMatches: 'No duels played yet.',
  noMatchesHint: 'Challenge an online player or a friend to start!',
  matchWin: 'WIN',
  matchLoss: 'LOSS',
  matchDraw: 'DRAW',
  removeFriendTitle: 'REMOVE FRIEND?',
  removeFriendMessage: 'Are you sure you want to remove {name} from your friends?',
  confirm: 'CONFIRM',

  // 1v1 combat bonuses & maluses
  duelShield: 'SHIELD',
  duelFever: 'FEVER ×2',
  duelShieldBlocked: 'SHIELD! ATTACK BLOCKED',
  duelStoneCleared: '-1 STONE!',
  duelBonus50: '+50 BONUS!',
  duelComboBroken: 'COMBO BROKEN!',
  duelSlotFrozen: 'PIECE FROZEN 5s!',
  duelStonesIncoming: '+{n} STONE(S)!',

  // Solo revive (rewarded ad)
  reviveTitle: 'CONTINUE?',
  reviveSubtitle: 'Watch a video to clear the center of the board',
  reviveWatch: 'CONTINUE (AD)',
  reviveSkip: 'NO THANKS',
  reviveLoading: 'Loading ad…',
  reviveGranted: 'SECOND CHANCE!',
  reviveFailed: 'Ad unavailable or skipped.',
  perfectClear: 'PERFECT CLEAR!',
  newTheme: 'THEME: {name}',

  // Advanced scoring badges
  bonusCross: 'CROSS +150',
  bonusClutch: 'CLUTCH ×1.5',
  bonusTraySweep: 'PERFECT TRAY +200',
  bonusPerfectClear: '+500 · ×5 (2×)',
  boostBadge: '⚡ ×5 ({n})',
  levelBadge: 'LVL.{n}',
};

export function getLang(): Lang {
  return loadSave().lang;
}

export function setLang(lang: Lang): void {
  updateSave({ lang });
}

export function t(key: TranslationKey, vars?: Record<string, string | number>): string {
  const lang = getLang();
  let text: string = lang === 'fr' ? FR[key] : EN[key];
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

/** Maps a server feedback code (`friend:not-found`, …) to a localised sentence. */
export function noticeText(code: string | undefined): string {
  if (!code) return t('noticeDefault');

  switch (code) {
    case 'friend:requested':
      return t('noticeFriendRequested');
    case 'friend:accepted':
      return t('noticeFriendAccepted');
    case 'friend:not-found':
      return t('noticeFriendNotFound');
    case 'friend:already-friends':
      return t('noticeFriendAlready');
    case 'friend:self':
      return t('noticeFriendSelf');
    case 'friend:code-required':
      return t('noticeFriendCode');
    case 'friend:no-request':
      return t('noticeFriendNoRequest');
    case 'friend:removed':
      return t('noticeFriendRemoved');
    case 'invite:self':
      return t('noticeInviteSelf');
    case 'invite:busy':
      return t('noticeInviteBusy');
    case 'invite:target-busy':
      return t('noticeInviteTargetBusy');
    case 'invite:target-offline':
    case 'invite:not-found':
      return t('noticeInviteOffline');
    case 'invite:expired':
      return t('noticeInviteExpired');
    case 'invite:stranger':
      return t('noticeInviteStranger');
    case 'match:timeout':
      return t('noticeMatchTimeout');
    case 'match:opponent-left':
      return t('noticeMatchLeft');
    case 'match:invalid-moves':
    case 'match:score-adjusted':
      return t('noticeMatchAdjusted');
    default:
      return code.startsWith('friend:') || code.startsWith('invite:')
        ? t('noticeDefault')
        : code;
  }
}
