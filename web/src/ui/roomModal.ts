import './roomModal.css';
import { getClientIdentity, RoomClient, RoomSessionState } from '../multiplayer/roomClient.js';
import { normalizeRoomCode } from '../multiplayer/roomLogic.js';

const WIND_LABELS = ['East', 'South', 'West', 'North'] as const;

export interface RoomModalHandle {
  open: (prefillCode?: string) => void;
  close: () => void;
  unmount: () => void;
}

export function mountRoomModal(
  buttonSlot: HTMLElement,
  overlayEl: HTMLElement,
  client: RoomClient,
  onEnterTable: () => void,
): RoomModalHandle {
  const pillBtn = document.createElement('button');
  pillBtn.type = 'button';
  pillBtn.className = 'ttt-room-pill';
  pillBtn.id = 'room-open-btn';
  pillBtn.textContent = 'Friends';
  pillBtn.title = 'Play with friends using a 4-letter room code';
  buttonSlot.replaceChildren(pillBtn);

  overlayEl.classList.add('hidden');
  const modal = document.createElement('div');
  modal.className = 'ttt-room-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'ttt-room-title');
  overlayEl.replaceChildren(modal);

  let isOpen = false;
  let busy = false;
  let errorMsg = '';
  let infoMsg = '';
  let draftName = getClientIdentity().name;
  let draftCode = '';

  const renderPill = (session: RoomSessionState) => {
    if (session.room) {
      pillBtn.textContent = `Room ${session.room.code}`;
      pillBtn.classList.add('is-connected');
    } else {
      pillBtn.textContent = 'Friends';
      pillBtn.classList.remove('is-connected');
    }
  };

  const renderModal = (session: RoomSessionState) => {
    modal.replaceChildren();

    const header = document.createElement('div');
    header.className = 'ttt-room-header';

    const titleWrap = document.createElement('div');
    const title = document.createElement('h2');
    title.id = 'ttt-room-title';
    title.textContent = session.room ? `Table ${session.room.code}` : 'Play with Friends';

    const sub = document.createElement('div');
    sub.className = 'ttt-room-sub';
    sub.textContent = session.room
      ? 'Share this 4-letter code. Any empty seats stay Auntie Mei, Uncle Lim, or Ah Boy.'
      : 'Create a 4-letter Block 88 table or join a friend. Empty seats stay bots.';
    titleWrap.append(title, sub);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ttt-room-close';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', 'Close friends modal');
    closeBtn.addEventListener('click', close);

    header.append(titleWrap, closeBtn);
    modal.append(header);

    if (errorMsg) {
      const errEl = document.createElement('div');
      errEl.className = 'ttt-room-alert is-error';
      errEl.textContent = errorMsg;
      modal.append(errEl);
    } else if (infoMsg) {
      const infoEl = document.createElement('div');
      infoEl.className = 'ttt-room-alert is-info';
      infoEl.textContent = infoMsg;
      modal.append(infoEl);
    }

    if (!session.room) {
      const nameRow = document.createElement('label');
      nameRow.className = 'ttt-room-field';
      nameRow.innerHTML = '<span>Your table name</span>';
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.maxLength = 20;
      nameInput.value = draftName;
      nameInput.placeholder = 'e.g. Wei Ming';
      nameInput.disabled = busy;
      nameInput.addEventListener('input', () => {
        draftName = nameInput.value;
      });
      nameRow.append(nameInput);

      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className = 'ttt-room-primary';
      createBtn.disabled = busy;
      createBtn.textContent = busy ? 'Setting up table…' : 'Create 4-Letter Table';
      createBtn.addEventListener('click', () => {
        if (busy) return;
        busy = true;
        errorMsg = '';
        infoMsg = '';
        renderModal(client.getSession());
        void client
          .createRoom(draftName)
          .then((doc) => {
            infoMsg = `Table ${doc.code} created! Share the code with family.`;
          })
          .catch((err) => {
            errorMsg = err instanceof Error ? err.message : 'Could not create room right now.';
          })
          .finally(() => {
            busy = false;
            renderModal(client.getSession());
          });
      });

      const divider = document.createElement('div');
      divider.className = 'ttt-room-divider';
      divider.textContent = 'or join a friend';

      const joinForm = document.createElement('form');
      joinForm.className = 'ttt-room-join-form';

      const codeInput = document.createElement('input');
      codeInput.type = 'text';
      codeInput.className = 'ttt-room-code-input';
      codeInput.maxLength = 4;
      codeInput.value = draftCode;
      codeInput.placeholder = 'ABCD';
      codeInput.disabled = busy;
      codeInput.setAttribute('aria-label', '4-letter room code');
      codeInput.addEventListener('input', () => {
        draftCode = normalizeRoomCode(codeInput.value);
        codeInput.value = draftCode;
      });

      const joinBtn = document.createElement('button');
      joinBtn.type = 'submit';
      joinBtn.className = 'ttt-room-secondary';
      joinBtn.disabled = busy;
      joinBtn.textContent = 'Join Table';

      joinForm.append(codeInput, joinBtn);
      joinForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (busy) return;
        const clean = normalizeRoomCode(codeInput.value);
        if (clean.length !== 4) {
          errorMsg = 'Enter a 4-letter table code (e.g. HUAT).';
          renderModal(client.getSession());
          return;
        }
        busy = true;
        errorMsg = '';
        infoMsg = '';
        renderModal(client.getSession());
        void client
          .joinRoom(clean, draftName)
          .then((doc) => {
            infoMsg = `Joined table ${doc.code}!`;
            if (doc.status === 'playing') {
              onEnterTable();
              close();
            }
          })
          .catch((err) => {
            errorMsg = err instanceof Error ? err.message : 'Could not join room.';
          })
          .finally(() => {
            busy = false;
            renderModal(client.getSession());
          });
      });

      modal.append(nameRow, createBtn, divider, joinForm);
      return;
    }

    // Active Room Lobby View
    const room = session.room;
    const codeBox = document.createElement('div');
    codeBox.className = 'ttt-room-code-banner';

    const codeLetters = document.createElement('span');
    codeLetters.className = 'ttt-room-code-big';
    codeLetters.textContent = room.code;

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'ttt-room-copy';
    copyBtn.textContent = 'Copy Invite Link';
    copyBtn.addEventListener('click', () => {
      const url = new URL(window.location.href);
      url.searchParams.set('room', room.code);
      void navigator.clipboard?.writeText(url.toString()).then(
        () => {
          infoMsg = `Copied invite link for ${room.code}!`;
          renderModal(client.getSession());
        },
        () => {
          infoMsg = `Share code: ${room.code}`;
          renderModal(client.getSession());
        },
      );
    });
    codeBox.append(codeLetters, copyBtn);

    const seatsList = document.createElement('div');
    seatsList.className = 'ttt-room-seats';
    for (const s of room.seats) {
      const row = document.createElement('div');
      row.className = `ttt-room-seat ${s.isBot ? 'is-bot' : 'is-human'} ${session.localSeat === s.seat ? 'is-me' : ''}`;
      const wind = WIND_LABELS[s.seat];
      const badge = s.isBot ? 'Bot' : s.uid === room.hostUid ? 'Host' : 'Friend';
      const meTag = session.localSeat === s.seat ? ' (You)' : '';
      row.innerHTML = `
        <span class="ttt-seat-wind">${wind}</span>
        <span class="ttt-seat-name">${s.name}${meTag}</span>
        <span class="ttt-seat-badge">${badge}</span>
      `;
      seatsList.append(row);
    }

    const footer = document.createElement('div');
    footer.className = 'ttt-room-footer';

    if (session.isHost) {
      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = 'ttt-room-primary';
      startBtn.disabled = busy;
      startBtn.textContent = room.status === 'playing' ? 'Deal Fresh Hand' : 'Start Hand at Block 88';
      startBtn.addEventListener('click', () => {
        if (busy) return;
        busy = true;
        renderModal(client.getSession());
        void client
          .startHand()
          .then(() => {
            onEnterTable();
            close();
          })
          .catch((err) => {
            errorMsg = err instanceof Error ? err.message : 'Could not start hand.';
          })
          .finally(() => {
            busy = false;
            renderModal(client.getSession());
          });
      });
      footer.append(startBtn);
    } else if (room.status === 'playing') {
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'ttt-room-primary';
      backBtn.textContent = 'Return to Table';
      backBtn.addEventListener('click', () => {
        onEnterTable();
        close();
      });
      footer.append(backBtn);
    } else {
      const waitNote = document.createElement('div');
      waitNote.className = 'ttt-room-wait';
      waitNote.textContent = 'Waiting for host to start the hand…';
      footer.append(waitNote);
    }

    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'ttt-room-leave';
    leaveBtn.textContent = 'Leave Table (Solo Mode)';
    leaveBtn.addEventListener('click', () => {
      void client.leaveRoom().then(() => {
        infoMsg = '';
        errorMsg = '';
        renderModal(client.getSession());
      });
    });
    footer.append(leaveBtn);

    modal.append(codeBox, seatsList, footer);
  };

  const open = (prefillCode?: string) => {
    if (prefillCode) {
      draftCode = normalizeRoomCode(prefillCode);
    }
    draftName = getClientIdentity().name;
    errorMsg = '';
    infoMsg = '';
    isOpen = true;
    overlayEl.classList.remove('hidden');
    renderModal(client.getSession());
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

  let prevStatus: string | null = null;
  const unsub = client.onChange((session) => {
    renderPill(session);
    if (session.room && prevStatus === 'lobby' && session.room.status === 'playing') {
      onEnterTable();
      close();
    }
    prevStatus = session.room?.status ?? null;
    if (isOpen) {
      renderModal(session);
    }
  });

  return {
    open,
    close,
    unmount: () => {
      unsub();
      overlayEl.removeEventListener('click', onOverlayClick);
      window.removeEventListener('keydown', onKeyDown);
      buttonSlot.replaceChildren();
      overlayEl.replaceChildren();
      overlayEl.classList.add('hidden');
    },
  };
}
