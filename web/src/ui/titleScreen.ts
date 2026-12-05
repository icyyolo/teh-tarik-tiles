import './titleScreen.css';
import { mountSignIn } from '../auth/auth.js';
import type { Voice } from '../voice/voice.js';
import {
  PLAYER_AVATARS,
  PlayerAvatarId,
  loadSavedPlayerAvatar,
  savePlayerAvatar,
} from '../scene/characters.js';

export const INTRO_STORAGE_KEY = 'ttt-intro-heard';

export const HOW_TO_PLAY_LINES = [
  'Collect four sets of three tiles and one matching pair, then call Win to complete your hand.',
  'Click any tile in your hand to discard, or tap Chow, Pung, Kong, and Win when a chance appears.',
  'Hold Ask Ah Ma anytime to ask a question out loud, and she will guide you right back.',
] as const;

export const AH_MA_INTRO_SCRIPT =
  'Welcome to Block 88 void deck! Collect four sets of three tiles and one matching pair to win. Click a tile to discard, tap Chow, Pung, or Win when they pop up, and hold Ask Ah Ma anytime if you need help.';

export function shouldReadIntroOnFirstVisit(storage?: Pick<Storage, 'getItem'>): boolean {
  try {
    const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!target) return true;
    return target.getItem(INTRO_STORAGE_KEY) !== '1';
  } catch {
    return true;
  }
}

export function markIntroHeard(storage?: Pick<Storage, 'setItem'>): void {
  try {
    const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    if (!target) return;
    target.setItem(INTRO_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors (private browsing).
  }
}

export interface TitleScreenOptions {
  voice: Voice;
  onPlay: (firstVisit: boolean) => void;
  onPlayWithFriends?: () => void;
  onSelectAvatar?: (avatarId: PlayerAvatarId) => void;
  introScript?: string;
}

export function mountTitleScreen(el: HTMLElement, options: TitleScreenOptions): () => void {
  const { voice, onPlay } = options;
  const introScript = options.introScript ?? AH_MA_INTRO_SCRIPT;

  el.classList.remove('hidden');

  const card = document.createElement('div');
  card.className = 'ttt-title-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'ttt-title-heading');

  const badge = document.createElement('div');
  badge.className = 'ttt-title-badge';
  badge.textContent = 'BLK 88 VOID DECK · CNY EVENING';

  const heading = document.createElement('h1');
  heading.id = 'ttt-title-heading';
  heading.className = 'ttt-title-heading';
  heading.textContent = 'Block 88 Void Deck — Teh Tarik Tiles';

  const pitch = document.createElement('p');
  pitch.className = 'ttt-title-pitch';
  pitch.textContent = 'Learn Singapore mahjong by voice so you can play with family this Chinese New Year.';

  const guide = document.createElement('div');
  guide.className = 'ttt-title-guide';

  const guideHead = document.createElement('div');
  guideHead.className = 'ttt-title-guide-head';

  const guideTitle = document.createElement('span');
  guideTitle.className = 'ttt-title-guide-label';
  guideTitle.textContent = "Ah Ma's 3-Step Guide";

  const listenBtn = document.createElement('button');
  listenBtn.type = 'button';
  listenBtn.className = 'ttt-title-listen-btn';
  listenBtn.textContent = '🔊 Hear Ah Ma';

  guideHead.append(guideTitle, listenBtn);

  const list = document.createElement('ol');
  list.className = 'ttt-title-steps';
  for (const line of HOW_TO_PLAY_LINES) {
    const li = document.createElement('li');
    li.textContent = line;
    list.append(li);
  }

  guide.append(guideHead, list);

  // Selectable player character picker (controls your animated 3D sleeve & hand when throwing tiles)
  const avatarBox = document.createElement('div');
  avatarBox.className = 'ttt-title-avatars';

  const avatarLabel = document.createElement('div');
  avatarLabel.className = 'ttt-title-avatar-label';
  avatarLabel.textContent = 'Choose Your Character (3D Throwing Hand)';

  const avatarRow = document.createElement('div');
  avatarRow.className = 'ttt-title-avatar-row';

  let selectedAvatar: PlayerAvatarId = loadSavedPlayerAvatar();
  const avatarBtns: HTMLButtonElement[] = [];

  const syncAvatarSelection = () => {
    for (const b of avatarBtns) {
      const isSelected = b.dataset.avatarId === selectedAvatar;
      b.classList.toggle('is-selected', isSelected);
      b.setAttribute('aria-pressed', String(isSelected));
    }
  };

  for (const av of PLAYER_AVATARS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ttt-avatar-chip';
    btn.dataset.avatarId = av.id;
    btn.title = av.tagline;
    btn.innerHTML = `<span class="ttt-avatar-swatch" style="background:${av.swatchHex};border-color:${av.accentHex}"></span><span>${av.name}</span>`;
    btn.addEventListener('click', () => {
      selectedAvatar = av.id;
      savePlayerAvatar(av.id);
      syncAvatarSelection();
      options.onSelectAvatar?.(av.id);
    });
    avatarBtns.push(btn);
    avatarRow.append(btn);
  }
  syncAvatarSelection();
  avatarBox.append(avatarLabel, avatarRow);

  const actions = document.createElement('div');
  actions.className = 'ttt-title-actions';

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'ttt-title-play-btn';
  playBtn.id = 'title-play-btn';
  playBtn.textContent = 'Sit Down & Play';

  let friendsBtn: HTMLButtonElement | null = null;
  if (options.onPlayWithFriends) {
    friendsBtn = document.createElement('button');
    friendsBtn.type = 'button';
    friendsBtn.className = 'ttt-title-friends-btn';
    friendsBtn.textContent = 'Play with Friends (4-Letter Code)';
  }

  const authWrap = document.createElement('div');
  authWrap.className = 'ttt-title-auth';

  const authSlot = document.createElement('div');
  authSlot.className = 'ttt-title-auth-slot';

  const guestNote = document.createElement('span');
  guestNote.className = 'ttt-title-guest-note';
  guestNote.textContent = 'Guest play works right away — sign in to save your CNY rewards.';

  authWrap.append(authSlot, guestNote);
  if (friendsBtn) {
    actions.append(playBtn, friendsBtn, authWrap);
  } else {
    actions.append(playBtn, authWrap);
  }

  card.append(badge, heading, pitch, guide, avatarBox, actions);
  el.replaceChildren(card);

  const unmountAuth = mountSignIn(authSlot);

  let introPlayedNow = false;
  const playIntro = () => {
    introPlayedNow = true;
    markIntroHeard();
    listenBtn.textContent = '🔊 Ah Ma speaking…';
    void voice.speakText(introScript, { seat: 0, voice: 'Aoede', priority: true }).finally(() => {
      listenBtn.textContent = '🔊 Replay Ah Ma';
    });
  };

  const onListenClick = () => {
    playIntro();
  };

  const onPlayClick = () => {
    const firstVisit = shouldReadIntroOnFirstVisit();
    el.classList.add('hidden');
    if (firstVisit && !introPlayedNow) {
      markIntroHeard();
      void voice.speakText(introScript, { seat: 0, voice: 'Aoede', priority: true });
    }
    onPlay(firstVisit);
  };

  const onFriendsClick = () => {
    options.onPlayWithFriends?.();
  };

  listenBtn.addEventListener('click', onListenClick);
  playBtn.addEventListener('click', onPlayClick);
  friendsBtn?.addEventListener('click', onFriendsClick);

  return () => {
    listenBtn.removeEventListener('click', onListenClick);
    playBtn.removeEventListener('click', onPlayClick);
    friendsBtn?.removeEventListener('click', onFriendsClick);
    unmountAuth();
    el.replaceChildren();
    el.classList.add('hidden');
  };
}
