import './passPanel.css';
import {
  COSMETIC_CATALOG,
  CosmeticCategory,
  PASS_MISSIONS,
  PASS_SEASON,
  PASS_TIERS,
  PassState,
  getClaimableMissions,
  getClaimableTiers,
  getMissionProgress,
  getPendingNotificationCount,
  getTierCosmetics,
  getTierInfo,
  isCosmeticUnlocked,
} from '../progression/battlePass.js';
import type { BattlePassStore } from '../progression/storage.js';
import type { Voice } from '../voice/voice.js';
import { playChime } from '../audio/sfx.js';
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

type PassTab = 'track' | 'missions' | 'wardrobe';

export interface PassPanelHandle {
  showXpToast: (message: string, isUnlock?: boolean) => void;
  open: (initialTab?: PassTab) => void;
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
  pillBtn.title = 'Open Block 88 Reunion Pass, Missions & Wardrobe';
  buttonSlot.replaceChildren(pillBtn);

  overlayEl.classList.add('hidden');

  const modal = document.createElement('div');
  modal.className = 'ttt-pass-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'ttt-pass-title');
  overlayEl.replaceChildren(modal);

  let isOpen = false;
  let activeTab: PassTab = 'track';
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  const showXpToast = (message: string, isUnlock = false) => {
    if (toastTimer) clearTimeout(toastTimer);
    toastSlot.textContent = message;
    toastSlot.className = `ttt-xp-toast is-visible ${isUnlock ? 'is-unlock' : ''}`;
    toastTimer = setTimeout(() => {
      toastSlot.classList.remove('is-visible');
    }, isUnlock ? 4200 : 2800);
  };

  const renderPill = (state: PassState) => {
    const info = getTierInfo(state.xp);
    const pct = Math.round(info.progressFraction * 100);
    const pending = getPendingNotificationCount(state);
    pillBtn.classList.toggle('has-pending', pending > 0);
    pillBtn.innerHTML = `
      <span class="ttt-pass-pill-tier">Lv.${info.current.tier}</span>
      <span class="ttt-pass-pill-xp">${state.xp} XP</span>
      <span class="ttt-pass-pill-bar"><i style="width:${pct}%"></i></span>
      ${pending > 0 ? `<span class="ttt-pass-pill-badge" aria-label="${pending} rewards ready">${pending}</span>` : ''}
    `;
  };

  const renderTrackTab = (state: PassState): HTMLElement => {
    const wrap = document.createElement('div');
    wrap.className = 'ttt-track-wrap';

    const info = getTierInfo(state.xp);
    const rail = document.createElement('div');
    rail.className = 'ttt-track-scroll';

    for (const tier of PASS_TIERS) {
      const reached = state.xp >= tier.xpRequired;
      const claimed = state.claimedTiers.includes(tier.tier);
      const claimable = reached && !claimed;
      const items = getTierCosmetics(tier.tier);
      const primary = items[0];

      const node = document.createElement('div');
      node.className = `ttt-tier-card rarity-${tier.rarity} ${claimed ? 'is-claimed' : claimable ? 'is-claimable' : 'is-locked'} ${info.current.tier === tier.tier ? 'is-current' : ''}`;

      const topBar = document.createElement('div');
      topBar.className = 'ttt-tier-card-top';
      topBar.innerHTML = `
        <span class="ttt-tier-lv">Tier ${tier.tier}</span>
        <span class="ttt-rarity-tag">${tier.rarity}</span>
      `;

      const visual = document.createElement('div');
      visual.className = 'ttt-tier-visual';
      if (items.length > 0) {
        for (const item of items.slice(0, 2)) {
          const swatch = document.createElement('span');
          swatch.className = 'ttt-tier-medallion';
          swatch.style.background = `linear-gradient(135deg, ${item.swatch} 0%, ${item.accent} 100%)`;
          swatch.title = item.name;
          visual.append(swatch);
        }
      }

      const nameEl = document.createElement('div');
      nameEl.className = 'ttt-tier-reward-name';
      nameEl.textContent = tier.rewardSummary;

      const titleEl = document.createElement('div');
      titleEl.className = 'ttt-tier-subtitle';
      titleEl.textContent = tier.title;

      const xpEl = document.createElement('div');
      xpEl.className = 'ttt-tier-xp-req';
      xpEl.textContent = tier.xpRequired === 0 ? 'Starter' : `${tier.xpRequired} XP`;

      const footer = document.createElement('div');
      footer.className = 'ttt-tier-footer';

      if (claimable) {
        const claimBtn = document.createElement('button');
        claimBtn.type = 'button';
        claimBtn.className = 'ttt-tier-claim-btn';
        claimBtn.textContent = 'CLAIM';
        claimBtn.addEventListener('click', () => {
          const unlocked = store.claimTier(tier.tier);
          if (unlocked) {
            playChime();
            showXpToast(`Claimed Tier ${tier.tier}: ${tier.rewardSummary}!`, true);
          }
        });
        footer.append(claimBtn);
      } else if (claimed && primary) {
        const isEq = state.equipped[primary.category] === primary.id;
        const eqBtn = document.createElement('button');
        eqBtn.type = 'button';
        eqBtn.className = `ttt-tier-equip-btn ${isEq ? 'is-active' : ''}`;
        eqBtn.disabled = isEq;
        eqBtn.textContent = isEq ? '✓ Equipped' : 'Equip';
        eqBtn.addEventListener('click', () => {
          store.equip(primary.category, primary.id);
        });
        footer.append(eqBtn);

        if (primary.voiceText) {
          const playBtn = document.createElement('button');
          playBtn.type = 'button';
          playBtn.className = 'ttt-cosmetic-play';
          playBtn.textContent = '▶';
          playBtn.title = 'Hear Ah Ma cheer';
          playBtn.addEventListener('click', () => {
            void voice.speakText(primary.voiceText!, { seat: 0, voice: 'Aoede', priority: true });
          });
          footer.append(playBtn);
        }
      } else {
        const lockLabel = document.createElement('span');
        lockLabel.className = 'ttt-tier-locked-label';
        lockLabel.textContent = `🔒 ${Math.max(0, tier.xpRequired - state.xp)} XP left`;
        footer.append(lockLabel);
      }

      node.append(topBar, visual, nameEl, titleEl, xpEl, footer);
      rail.append(node);
    }

    const tip = document.createElement('div');
    tip.className = 'ttt-track-hint';
    tip.textContent = 'Scroll track → · Click glowing nodes to claim rewards, then equip them live on the Block 88 table.';

    wrap.append(rail, tip);
    return wrap;
  };

  const renderMissionsTab = (state: PassState): HTMLElement => {
    const wrap = document.createElement('div');
    wrap.className = 'ttt-missions-list';

    for (const mission of PASS_MISSIONS) {
      const prog = getMissionProgress(state, mission);
      const pct = Math.round((prog.current / prog.target) * 100);

      const card = document.createElement('div');
      card.className = `ttt-mission-card ${prog.claimable ? 'is-claimable' : prog.claimed ? 'is-claimed' : ''}`;

      const left = document.createElement('div');
      left.className = 'ttt-mission-main';
      left.innerHTML = `
        <div class="ttt-mission-head">
          <span class="ttt-mission-cat">${mission.category}</span>
          <strong>${mission.title}</strong>
        </div>
        <div class="ttt-mission-desc">${mission.description}</div>
        <div class="ttt-mission-bar-row">
          <div class="ttt-mission-bar"><i style="width:${pct}%"></i></div>
          <span class="ttt-mission-count">${prog.current}/${prog.target}</span>
        </div>
      `;

      const right = document.createElement('div');
      right.className = 'ttt-mission-action';

      if (prog.claimable) {
        const claimBtn = document.createElement('button');
        claimBtn.type = 'button';
        claimBtn.className = 'ttt-mission-claim-btn';
        claimBtn.textContent = `Claim +${mission.xpReward} XP`;
        claimBtn.addEventListener('click', () => {
          const res = store.claimMission(mission.id);
          if (res) {
            playChime();
            showXpToast(`Mission Complete: +${res.xpAdded} XP!`, true);
          }
        });
        right.append(claimBtn);
      } else if (prog.claimed) {
        const done = document.createElement('span');
        done.className = 'ttt-mission-done';
        done.textContent = '✓ Claimed';
        right.append(done);
      } else {
        const xpBadge = document.createElement('span');
        xpBadge.className = 'ttt-mission-xp-pill';
        xpBadge.textContent = `+${mission.xpReward} XP`;
        right.append(xpBadge);
      }

      card.append(left, right);
      wrap.append(card);
    }

    return wrap;
  };

  const renderWardrobeTab = (state: PassState): HTMLElement => {
    const wardrobe = document.createElement('div');
    wardrobe.className = 'ttt-pass-wardrobe';

    // Selectable 3D player character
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
        const unlocked = isCosmeticUnlocked(state.xp, item.id, state.claimedTiers);
        const xpReached = getTierInfo(state.xp).current.tier >= item.tier;
        const equipped = state.equipped[cat] === item.id;

        const card = document.createElement('div');
        card.className = `ttt-cosmetic-card rarity-${item.rarity} ${unlocked ? 'is-unlocked' : 'is-locked'} ${equipped ? 'is-equipped' : ''}`;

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
        metaEl.textContent = unlocked
          ? equipped
            ? 'Equipped'
            : `${item.rarity.toUpperCase()} · Owned`
          : xpReached
            ? `Ready to claim at Tier ${item.tier}`
            : `Tier ${item.tier} reward`;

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
        if (!unlocked && xpReached) {
          equipBtn.textContent = 'Claim';
          equipBtn.addEventListener('click', () => {
            if (store.claimTier(item.tier)) {
              playChime();
              store.equip(cat, item.id);
            }
          });
        } else {
          equipBtn.disabled = !unlocked || equipped;
          equipBtn.textContent = equipped ? 'Active' : unlocked ? 'Use' : `T${item.tier}`;
          equipBtn.addEventListener('click', () => {
            store.equip(cat, item.id);
          });
        }
        btnWrap.append(equipBtn);

        card.append(swatch, infoWrap, btnWrap);
        grid.append(card);
      }

      section.append(grid);
      wardrobe.append(section);
    }

    return wardrobe;
  };

  const renderModal = (state: PassState, synced: boolean) => {
    const info = getTierInfo(state.xp);
    const pct = Math.round(info.progressFraction * 100);
    const claimableTiers = getClaimableTiers(state);
    const claimableMissions = getClaimableMissions(state);
    const pendingTotal = claimableTiers.length + claimableMissions.length;
    const nextLabel = info.next
      ? `${state.xp} / ${info.next.xpRequired} XP · Next: Tier ${info.next.tier} (${info.next.rewardSummary})`
      : `${state.xp} XP · Max Tier Reached — Huat Ah!`;

    modal.replaceChildren();

    // Season Banner Header
    const header = document.createElement('div');
    header.className = 'ttt-pass-header';

    const titleWrap = document.createElement('div');
    const seasonTag = document.createElement('div');
    seasonTag.className = 'ttt-pass-season-tag';
    seasonTag.textContent = `SEASON ${PASS_SEASON.number} · FREE FAMILY PASS`;

    const title = document.createElement('h2');
    title.id = 'ttt-pass-title';
    title.textContent = PASS_SEASON.name;

    const sub = document.createElement('div');
    sub.className = 'ttt-pass-sub';
    sub.textContent = `${PASS_SEASON.subtitle} · ${synced ? 'Synced with Google' : 'Saved locally (guest)'}`;
    titleWrap.append(seasonTag, title, sub);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ttt-pass-close';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', 'Close Reunion Pass');
    closeBtn.addEventListener('click', close);

    header.append(titleWrap, closeBtn);

    // Level Crest + Big XP Rail + Claim All Button
    const heroBar = document.createElement('div');
    heroBar.className = 'ttt-pass-hero';

    const crest = document.createElement('div');
    crest.className = 'ttt-pass-crest';
    crest.innerHTML = `<span>LV</span><strong>${info.current.tier}</strong>`;

    const barWrap = document.createElement('div');
    barWrap.className = 'ttt-pass-hero-progress';
    barWrap.innerHTML = `
      <div class="ttt-pass-progress-top">
        <strong>${info.current.title}</strong>
        <span>${nextLabel}</span>
      </div>
      <div class="ttt-pass-bar"><i style="width:${pct}%"></i></div>
      <div class="ttt-pass-stats">
        <span>Hands: <b>${state.handsPlayed}</b> (+35)</span>
        <span>Wins: <b>${state.handsWon}</b> (+65)</span>
        <span>Melds: <b>${state.meldsCalled}</b> (+15)</span>
        <span>Asked Ah Ma: <b>${state.questionsAsked}</b> (+25)</span>
      </div>
    `;

    heroBar.append(crest, barWrap);

    if (pendingTotal > 0) {
      const claimAllBtn = document.createElement('button');
      claimAllBtn.type = 'button';
      claimAllBtn.className = 'ttt-claim-all-btn';
      claimAllBtn.textContent = `Claim All (${pendingTotal})`;
      claimAllBtn.addEventListener('click', () => {
        const sweep = store.claimAll();
        playChime();
        const parts: string[] = [];
        if (sweep.xpAdded > 0) parts.push(`+${sweep.xpAdded} XP`);
        if (sweep.tiersClaimed > 0) parts.push(`${sweep.tiersClaimed} reward${sweep.tiersClaimed > 1 ? 's' : ''}`);
        showXpToast(`Claimed ${parts.join(' & ')}!`, true);
      });
      heroBar.append(claimAllBtn);
    }

    // Navigation Tabs: Reward Track | Missions | Wardrobe
    const tabBar = document.createElement('div');
    tabBar.className = 'ttt-pass-tabs';
    tabBar.setAttribute('role', 'tablist');

    const tabs: Array<{ id: PassTab; label: string; badge: number }> = [
      { id: 'track', label: 'Reward Track', badge: claimableTiers.length },
      { id: 'missions', label: 'Missions', badge: claimableMissions.length },
      { id: 'wardrobe', label: 'Wardrobe', badge: 0 },
    ];

    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.className = `ttt-pass-tab ${activeTab === t.id ? 'is-active' : ''}`;
      btn.setAttribute('aria-selected', String(activeTab === t.id));
      btn.innerHTML = `${t.label}${t.badge > 0 ? `<span class="ttt-tab-badge">${t.badge}</span>` : ''}`;
      btn.addEventListener('click', () => {
        activeTab = t.id;
        renderModal(store.getState(), store.isSyncedToCloud());
      });
      tabBar.append(btn);
    }

    const content =
      activeTab === 'track'
        ? renderTrackTab(state)
        : activeTab === 'missions'
          ? renderMissionsTab(state)
          : renderWardrobeTab(state);

    modal.append(header, heroBar, tabBar, content);
  };

  const open = (initialTab?: PassTab) => {
    const st = store.getState();
    if (initialTab) {
      activeTab = initialTab;
    } else if (getClaimableMissions(st).length > 0 && getClaimableTiers(st).length === 0) {
      activeTab = 'missions';
    } else {
      activeTab = 'track';
    }
    isOpen = true;
    overlayEl.classList.remove('hidden');
    renderModal(st, store.isSyncedToCloud());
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

  pillBtn.addEventListener('click', () => open());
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
      overlayEl.removeEventListener('click', onOverlayClick);
      window.removeEventListener('keydown', onKeyDown);
      buttonSlot.replaceChildren();
      overlayEl.replaceChildren();
      overlayEl.classList.add('hidden');
    },
  };
}
