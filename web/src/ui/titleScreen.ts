import './titleScreen.css';
import { mountSignIn } from '../auth/auth.js';
import type { Voice } from '../voice/voice.js';
import {
  PLAYER_AVATARS,
  PlayerAvatarId,
  getPlayerAvatarSpec,
  loadSavedPlayerAvatar,
  savePlayerAvatar,
} from '../scene/characters.js';
import { CharacterPreviewHandle, mountCharacterPreview } from './characterPreview.js';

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

  const header = document.createElement('div');
  header.className = 'ttt-title-header';

  const badge = document.createElement('div');
  badge.className = 'ttt-title-badge';
  badge.textContent = 'BLK 88 VOID DECK · CNY EVENING';

  const heading = document.createElement('h1');
  heading.id = 'ttt-title-heading';
  heading.className = 'ttt-title-heading';
  heading.textContent = 'Block 88 Void Deck — Teh Tarik Tiles';

  const pitch = document.createElement('p');
  pitch.className = 'ttt-title-pitch';
  pitch.textContent = 'Pick your character, preview them in 3D, and learn Singapore mahjong by voice with family.';

  header.append(badge, heading, pitch);

  // Two-column layout: left = Live 3D Character Preview & Selector, right = Guide + Play + Auth
  const body = document.createElement('div');
  body.className = 'ttt-title-body';

  // --- Left Column: Live 3D Character Preview Stage ---
  const previewCol = document.createElement('div');
  previewCol.className = 'ttt-preview-col';

  const stageWrap = document.createElement('div');
  stageWrap.className = 'ttt-preview-stage';

  const previewCanvas = document.createElement('canvas');
  previewCanvas.className = 'ttt-preview-canvas';
  previewCanvas.setAttribute('aria-label', 'Interactive 3D character preview');

  const stageHint = document.createElement('span');
  stageHint.className = 'ttt-preview-hint';
  stageHint.textContent = 'Drag to spin';

  const testThrowBtn = document.createElement('button');
  testThrowBtn.type = 'button';
  testThrowBtn.className = 'ttt-preview-throw-btn';
  testThrowBtn.textContent = 'Test Throw';

  stageWrap.append(previewCanvas, stageHint, testThrowBtn);

  const charMeta = document.createElement('div');
  charMeta.className = 'ttt-preview-meta';

  const charNameEl = document.createElement('div');
  charNameEl.className = 'ttt-preview-name';

  const charBioEl = document.createElement('div');
  charBioEl.className = 'ttt-preview-bio';

  charMeta.append(charNameEl, charBioEl);

  const avatarRow = document.createElement('div');
  avatarRow.className = 'ttt-title-avatar-row';

  let selectedAvatar: PlayerAvatarId = loadSavedPlayerAvatar();
  const avatarBtns: HTMLButtonElement[] = [];
  let previewHandle: CharacterPreviewHandle | null = null;

  const syncAvatarSelection = () => {
    const spec = getPlayerAvatarSpec(selectedAvatar);
    charNameEl.textContent = spec.name;
    charBioEl.textContent = spec.bio;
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
      previewHandle?.setAvatar(av.id);
      options.onSelectAvatar?.(av.id);
    });
    avatarBtns.push(btn);
    avatarRow.append(btn);
  }
  syncAvatarSelection();

  previewCol.append(stageWrap, charMeta, avatarRow);

  // --- Right Column: Guide, Loading Progress, Play, Friends & Auth ---
  const infoCol = document.createElement('div');
  infoCol.className = 'ttt-info-col';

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

  // Pre-game loading progress strip (animates smoothly on Sit Down & Play)
  const loadingStrip = document.createElement('div');
  loadingStrip.className = 'ttt-loading-strip hidden';
  loadingStrip.innerHTML = `
    <div class="ttt-loading-text">Setting up Block 88 table…</div>
    <div class="ttt-loading-bar"><i class="ttt-loading-fill"></i></div>
  `;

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

  infoCol.append(guide, loadingStrip, actions);
  body.append(previewCol, infoCol);
  card.append(header, body);
  el.replaceChildren(card);

  // Mount live 3D character turntable preview once canvas is in DOM
  try {
    previewHandle = mountCharacterPreview(previewCanvas, selectedAvatar);
  } catch (err) {
    console.warn('[title] 3D character preview unavailable:', err);
  }

  const unmountAuth = mountSignIn(authSlot);

  let introPlayedNow = false;
  let starting = false;
  let startTimer: ReturnType<typeof setTimeout> | null = null;

  const playIntro = () => {
    introPlayedNow = true;
    markIntroHeard();
    listenBtn.textContent = '🔊 Ah Ma speaking…';
    void voice.speakText(introScript, { seat: 0, voice: 'Aoede', priority: true }).finally(() => {
      listenBtn.textContent = '🔊 Replay Ah Ma';
    });
  };

  const onTestThrowClick = () => {
    previewHandle?.triggerThrow();
  };

  const onListenClick = () => {
    playIntro();
  };

  const onPlayClick = () => {
    if (starting) return;
    starting = true;
    const firstVisit = shouldReadIntroOnFirstVisit();
    const spec = getPlayerAvatarSpec(selectedAvatar);

    playBtn.disabled = true;
    playBtn.textContent = 'Joining Table…';
    loadingStrip.classList.remove('hidden');
    const txt = loadingStrip.querySelector('.ttt-loading-text');
    if (txt) txt.textContent = `Pulling up a stool for ${spec.name} at Block 88…`;
    const fill = loadingStrip.querySelector('.ttt-loading-fill') as HTMLElement | null;
    if (fill) {
      fill.style.width = '18%';
      requestAnimationFrame(() => {
        fill.style.width = '100%';
      });
    }

    if (firstVisit && !introPlayedNow) {
      markIntroHeard();
      void voice.speakText(introScript, { seat: 0, voice: 'Aoede', priority: true });
    }

    startTimer = setTimeout(() => {
      previewHandle?.dispose();
      previewHandle = null;
      el.classList.add('hidden');
      onPlay(firstVisit);
    }, 460);
  };

  const onFriendsClick = () => {
    options.onPlayWithFriends?.();
  };

  testThrowBtn.addEventListener('click', onTestThrowClick);
  listenBtn.addEventListener('click', onListenClick);
  playBtn.addEventListener('click', onPlayClick);
  friendsBtn?.addEventListener('click', onFriendsClick);

  return () => {
    if (startTimer) clearTimeout(startTimer);
    testThrowBtn.removeEventListener('click', onTestThrowClick);
    listenBtn.removeEventListener('click', onListenClick);
    playBtn.removeEventListener('click', onPlayClick);
    friendsBtn?.removeEventListener('click', onFriendsClick);
    previewHandle?.dispose();
    unmountAuth();
    el.replaceChildren();
    el.classList.add('hidden');
  };
}
