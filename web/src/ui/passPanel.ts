import './passPanel.css';
import {
  COSMETIC_CATALOG,
  CosmeticCategory,
  PASS_TIERS,
  PassState,
  getTierInfo,
  isCosmeticUnlocked,
} from '../progression/battlePass.js';
import type { BattlePassStore } from '../progression/storage.js';
import type { Voice } from '../voice/voice.js';
import {
  PLAYER_AVATARS,
  PlayerAvatarId,
  loadSavedPlayerAvatar,
  savePlayerAvatar,
} from '../scene/characters.js';

const CATEGORY_LABELS: Record<CosmeticCategory, string> = {
  tileBack: 'Tile Backs',
  tableFelt: 'Table Felt',
  lanternStyle: 'Lantern Styles',
  ahMaLine: 'Ah Ma Cheers',
};

export interface PassPanelHandle {
  showXpToast: (message: string, isUnlock?: boolean) => void;
  open: () => void;
  close: () => void;
  unmount: () => void;
}

export function mountPassPanel(
  buttonSlot: HTMLElement,
  overlayEl: HTMLElement,
  toastSlot: HTMLElement,
  store: BattlePassStore,
  voice: Voice,
  onSelectAvatar?: (avatarId: PlayerAvatarId) => void,
): PassPanelHandle {
  const pillBtn = document.createElement('button');
  pillBtn.type = 'button';
  pillBtn.className = 'ttt-pass-pill';
  pillBtn.id = 'pass-open-btn';
  pillBtn.title = 'Open CNY Family Pass & Cosmetics';
  buttonSlot.replaceChildren(pillBtn);

  overlayEl.classList.add('hidden');

  const modal = document.createElement('div');
  modal.className = 'ttt-pass-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'ttt-pass-title');
  overlayEl.replaceChildren(modal);

  let isOpen = false;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  const renderPill = (state: PassState) => {
    const info = getTierInfo(state.xp);
    const pct = Math.round(info.progressFraction * 100);
    pillBtn.innerHTML = `
      <span class="ttt-pass-pill-tier">Tier ${info.current.tier}</span>
      <span class="ttt-pass-pill-xp">${state.xp} XP</span>
      <span class="ttt-pass-pill-bar"><i style="width:${pct}%"></i></span>
    `;
  };

  const renderModal = (state: PassState, synced: boolean) => {
    const info = getTierInfo(state.xp);
    const pct = Math.round(info.progressFraction * 100);
    const nextLabel = info.next
      ? `${info.next.xpRequired - state.xp} XP to Tier ${info.next.tier} (${info.next.title})`
      : 'Max Tier Reached — Huat Ah!';

    modal.replaceChildren();

    const header = document.createElement('div');
    header.className = 'ttt-pass-header';

    const titleWrap = document.createElement('div');
    const title = document.createElement('h2');
    title.id = 'ttt-pass-title';
    title.textContent = 'Block 88 CNY Family Pass';

    const sub = document.createElement('div');
    sub.className = 'ttt-pass-sub';
    sub.textContent = `Tier ${info.current.tier}: ${info.current.title} · ${synced ? 'Synced with Google' : 'Saved locally (guest)'}`;
    titleWrap.append(title, sub);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ttt-pass-close';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', 'Close CNY Pass');
    closeBtn.addEventListener('click', close);

    header.append(titleWrap, closeBtn);

    const progressBox = document.createElement('div');
    progressBox.className = 'ttt-pass-progress';
    progressBox.innerHTML = `
      <div class="ttt-pass-progress-top">
        <strong>${state.xp} XP</strong>
        <span>${nextLabel}</span>
      </div>
      <div class="ttt-pass-bar"><i style="width:${pct}%"></i></div>
      <div class="ttt-pass-stats">
        <span>Hands: <b>${state.handsPlayed}</b> (+35 XP)</span>
        <span>Wins: <b>${state.handsWon}</b> (+65 XP)</span>
        <span>Asked Ah Ma: <b>${state.questionsAsked}</b> (+25 XP)</span>
      </div>
    `;

    // Tier track strip
    const track = document.createElement('div');
    track.className = 'ttt-pass-track';
    for (const tier of PASS_TIERS) {
      const reached = state.xp >= tier.xpRequired;
      const chip = document.createElement('div');
      chip.className = `ttt-pass-tier-node ${reached ? 'is-reached' : ''}`;
      chip.innerHTML = `<span class="ttt-tier-num">T${tier.tier}</span><span class="ttt-tier-xp">${tier.xpRequired}</span>`;
      chip.title = `${tier.title} (${tier.xpRequired} XP)`;
      track.append(chip);
    }

    // Cosmetics wardrobe sections
    const wardrobe = document.createElement('div');
    wardrobe.className = 'ttt-pass-wardrobe';

    // Selectable player character (first-person 3D sleeve & hand)
    const charSection = document.createElement('div');
    charSection.className = 'ttt-pass-section';
    const charHead = document.createElement('h3');
    charHead.textContent = 'Your Character (3D Throwing Hand)';
    charSection.append(charHead);

    const charGrid = document.createElement('div');
    charGrid.className = 'ttt-pass-grid';
    const currentAvatar = loadSavedPlayerAvatar();
    for (const av of PLAYER_AVATARS) {
      const equipped = av.id === currentAvatar;
      const card = document.createElement('div');
      card.className = `ttt-cosmetic-card is-unlocked ${equipped ? 'is-equipped' : ''}`;

      const swatch = document.createElement('span');
      swatch.className = 'ttt-cosmetic-swatch';
      swatch.style.background = av.swatchHex;
      swatch.style.borderColor = av.accentHex;

      const infoWrap = document.createElement('div');
      infoWrap.className = 'ttt-cosmetic-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'ttt-cosmetic-name';
      nameEl.textContent = av.name;
      const metaEl = document.createElement('div');
      metaEl.className = 'ttt-cosmetic-meta';
      metaEl.textContent = equipped ? 'Active' : av.tagline;
      infoWrap.append(nameEl, metaEl);

      const useBtn = document.createElement('button');
      useBtn.type = 'button';
      useBtn.className = 'ttt-cosmetic-btn';
      useBtn.disabled = equipped;
      useBtn.textContent = equipped ? 'Active' : 'Use';
      useBtn.addEventListener('click', () => {
        savePlayerAvatar(av.id);
        onSelectAvatar?.(av.id);
        renderModal(store.getState(), store.isSyncedToCloud());
      });

      card.append(swatch, infoWrap, useBtn);
      charGrid.append(card);
    }
    charSection.append(charGrid);
    wardrobe.append(charSection);

    const categories: CosmeticCategory[] = ['tileBack', 'tableFelt', 'lanternStyle', 'ahMaLine'];
    for (const cat of categories) {
      const section = document.createElement('div');
      section.className = 'ttt-pass-section';

      const heading = document.createElement('h3');
      heading.textContent = CATEGORY_LABELS[cat];
      section.append(heading);

      const grid = document.createElement('div');
      grid.className = 'ttt-pass-grid';

      const items = COSMETIC_CATALOG.filter((c) => c.category === cat);
      for (const item of items) {
        const unlocked = isCosmeticUnlocked(state.xp, item.id);
        const equipped = state.equipped[cat] === item.id;

        const card = document.createElement('div');
        card.className = `ttt-cosmetic-card ${unlocked ? 'is-unlocked' : 'is-locked'} ${equipped ? 'is-equipped' : ''}`;

        const swatch = document.createElement('span');
        swatch.className = 'ttt-cosmetic-swatch';
        swatch.style.background = item.swatch;
        swatch.style.borderColor = item.accent;

        const infoWrap = document.createElement('div');
        infoWrap.className = 'ttt-cosmetic-info';

        const nameEl = document.createElement('div');
        nameEl.className = 'ttt-cosmetic-name';
        nameEl.textContent = item.name;

        const metaEl = document.createElement('div');
        metaEl.className = 'ttt-cosmetic-meta';
        metaEl.textContent = unlocked ? (equipped ? 'Equipped' : 'Unlocked') : `Unlocks at Tier ${item.tier}`;

        infoWrap.append(nameEl, metaEl);

        const btnWrap = document.createElement('div');
        btnWrap.className = 'ttt-cosmetic-actions';

        if (item.voiceText && unlocked) {
          const playBtn = document.createElement('button');
          playBtn.type = 'button';
          playBtn.className = 'ttt-cosmetic-play';
          playBtn.textContent = '▶';
          playBtn.title = 'Hear Ah Ma say this line';
          playBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            void voice.speakText(item.voiceText!, { seat: 0, voice: 'Aoede', priority: true });
          });
          btnWrap.append(playBtn);
        }

        const equipBtn = document.createElement('button');
        equipBtn.type = 'button';
        equipBtn.className = 'ttt-cosmetic-btn';
        equipBtn.disabled = !unlocked || equipped;
        equipBtn.textContent = equipped ? 'Active' : unlocked ? 'Use' : `T${item.tier}`;
        equipBtn.addEventListener('click', () => {
          store.equip(cat, item.id);
        });
        btnWrap.append(equipBtn);

        card.append(swatch, infoWrap, btnWrap);
        grid.append(card);
      }

      section.append(grid);
      wardrobe.append(section);
    }

    modal.append(header, progressBox, track, wardrobe);
  };

  const open = () => {
    isOpen = true;
    overlayEl.classList.remove('hidden');
    renderModal(store.getState(), store.isSyncedToCloud());
  };

  const close = () => {
    isOpen = false;
    overlayEl.classList.add('hidden');
  };

  const onOverlayClick = (e: MouseEvent) => {
    if (e.target === overlayEl) close();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (isOpen && e.key === 'Escape') close();
  };

  const showXpToast = (message: string, isUnlock = false) => {
    if (toastTimer) clearTimeout(toastTimer);
    toastSlot.textContent = message;
    toastSlot.className = `ttt-xp-toast is-visible ${isUnlock ? 'is-unlock' : ''}`;
    toastTimer = setTimeout(() => {
      toastSlot.classList.remove('is-visible');
    }, isUnlock ? 4200 : 2600);
  };

  pillBtn.addEventListener('click', open);
  overlayEl.addEventListener('click', onOverlayClick);
  window.addEventListener('keydown', onKeyDown);

  const unsubscribe = store.onChange((state, synced) => {
    renderPill(state);
    if (isOpen) {
      renderModal(state, synced);
    }
  });

  return {
    showXpToast,
    open,
    close,
    unmount: () => {
      if (toastTimer) clearTimeout(toastTimer);
      unsubscribe();
      pillBtn.removeEventListener('click', open);
      overlayEl.removeEventListener('click', onOverlayClick);
      window.removeEventListener('keydown', onKeyDown);
      buttonSlot.replaceChildren();
      overlayEl.replaceChildren();
      overlayEl.classList.add('hidden');
    },
  };
}
