import './coachPanel.css';
import type { CoachReply, Voice } from './voice';

export interface CoachPanelOptions {
  onQuestionAsked?: (reply: CoachReply) => void;
  hintsEnabled?: () => boolean;
  onToggleHints?: (enabled: boolean) => void;
}

/** Update Ah Ma's speech bubble inside a mounted coach container (for intro / teaching hints). */
export function showCoachSpokenLine(el: HTMLElement, text: string, tag?: string): void {
  const bubble = el.querySelector('.ttt-coach-bubble') as HTMLElement | null;
  const heardEl = el.querySelector('.ttt-coach-heard') as HTMLElement | null;
  const answerEl = el.querySelector('.ttt-coach-answer') as HTMLElement | null;
  const statusEl = el.querySelector('.ttt-coach-status') as HTMLElement | null;
  if (!bubble || !answerEl) return;

  bubble.hidden = false;
  if (statusEl) statusEl.hidden = true;
  if (heardEl) {
    if (tag) {
      heardEl.hidden = false;
      heardEl.textContent = tag;
    } else {
      heardEl.hidden = true;
    }
  }

  answerEl.hidden = false;
  answerEl.replaceChildren();
  const label = document.createElement('span');
  label.className = 'ttt-coach-answer-label';
  label.textContent = 'Ah Ma:';
  answerEl.append(label, document.createTextNode(text));
}

export function setCoachTalking(el: HTMLElement, on: boolean): void {
  const panel = el.querySelector('.ttt-coach-panel');
  if (panel) {
    panel.classList.toggle('is-talking', on);
  }
}

export function mountCoach(
  el: HTMLElement,
  voice: Voice,
  getState: () => string,
  options: CoachPanelOptions = {},
): () => void {
  const panel = document.createElement('section');
  panel.className = 'ttt-coach-panel';
  panel.setAttribute('aria-label', 'Ask Ah Ma mahjong coach');

  const bubble = document.createElement('div');
  bubble.className = 'ttt-coach-bubble';
  bubble.setAttribute('aria-live', 'polite');
  bubble.hidden = true;

  const closeBubbleBtn = document.createElement('button');
  closeBubbleBtn.type = 'button';
  closeBubbleBtn.className = 'ttt-coach-bubble-close';
  closeBubbleBtn.textContent = '✕';
  closeBubbleBtn.setAttribute('aria-label', 'Dismiss Ah Ma message');
  closeBubbleBtn.title = 'Dismiss message';

  const heardEl = document.createElement('div');
  heardEl.className = 'ttt-coach-heard';
  heardEl.hidden = true;

  const answerEl = document.createElement('div');
  answerEl.className = 'ttt-coach-answer';
  answerEl.hidden = true;

  const statusEl = document.createElement('div');
  statusEl.className = 'ttt-coach-status';
  statusEl.hidden = true;

  bubble.append(closeBubbleBtn, heardEl, answerEl, statusEl);

  const controls = document.createElement('div');
  controls.className = 'ttt-coach-controls';

  const pttBtn = document.createElement('button');
  pttBtn.type = 'button';
  pttBtn.className = 'ttt-coach-ptt';
  pttBtn.textContent = 'Hold to ask Ah Ma';

  const muteBtn = document.createElement('button');
  muteBtn.type = 'button';
  muteBtn.className = 'ttt-coach-mute';

  let hintsBtn: HTMLButtonElement | null = null;
  if (options.hintsEnabled && options.onToggleHints) {
    hintsBtn = document.createElement('button');
    hintsBtn.type = 'button';
    hintsBtn.className = 'ttt-coach-hints';
    controls.append(pttBtn, hintsBtn, muteBtn);
  } else {
    controls.append(pttBtn, muteBtn);
  }

  const form = document.createElement('form');
  form.className = 'ttt-coach-form';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'ttt-coach-input';
  input.placeholder = 'Type a question for Ah Ma…';
  input.maxLength = 500;
  input.setAttribute('aria-label', 'Ask Ah Ma a question');

  const sendBtn = document.createElement('button');
  sendBtn.type = 'submit';
  sendBtn.className = 'ttt-coach-send';
  sendBtn.textContent = 'Ask';

  form.append(input, sendBtn);
  panel.append(bubble, controls, form);
  el.replaceChildren(panel);

  let holding = false;
  let sessionStarted = false;
  let activePointerId: number | null = null;
  let busy = false;
  let unmounted = false;

  const syncMuteButton = () => {
    const isMuted = voice.muted;
    muteBtn.setAttribute('aria-pressed', String(isMuted));
    muteBtn.textContent = isMuted ? 'Muted' : 'Sound On';
    muteBtn.title = isMuted ? 'Unmute voices' : 'Mute voices';
  };

  const syncHintsButton = () => {
    if (!hintsBtn || !options.hintsEnabled) return;
    const on = options.hintsEnabled();
    hintsBtn.setAttribute('aria-pressed', String(on));
    hintsBtn.textContent = on ? 'Hints On' : 'Hints Off';
    hintsBtn.title = on ? "Turn off Ah Ma's automatic hints" : "Turn on Ah Ma's automatic hints";
  };

  const setBusy = (nextBusy: boolean) => {
    busy = nextBusy;
    pttBtn.disabled = nextBusy;
    sendBtn.disabled = nextBusy;
    input.disabled = nextBusy;
    if (!nextBusy && !holding) {
      pttBtn.classList.remove('is-listening');
      pttBtn.textContent = 'Hold to ask Ah Ma';
    }
  };

  const showStatus = (message: string) => {
    bubble.hidden = false;
    statusEl.hidden = false;
    statusEl.textContent = message;
  };

  const showReply = (reply: CoachReply | null, fallbackHeard?: string) => {
    if (unmounted) return;
    bubble.hidden = false;
    statusEl.hidden = true;

    if (!reply) {
      heardEl.hidden = true;
      answerEl.hidden = true;
      showStatus('Ah Ma could not hear that. Try again or type below.');
      return;
    }

    const heardText = reply.heard || fallbackHeard;
    if (heardText) {
      heardEl.hidden = false;
      heardEl.textContent = `You: "${heardText}"`;
    } else {
      heardEl.hidden = true;
    }

    answerEl.hidden = false;
    answerEl.replaceChildren();
    const label = document.createElement('span');
    label.className = 'ttt-coach-answer-label';
    label.textContent = 'Ah Ma:';
    answerEl.append(label, document.createTextNode(reply.text));
    options.onQuestionAsked?.(reply);
  };

  const safeGetState = (): string => {
    try {
      return getState() || '';
    } catch {
      return '';
    }
  };

  const onMuteClick = () => {
    voice.muted = !voice.muted;
    syncMuteButton();
  };

  const onHintsClick = () => {
    if (!options.hintsEnabled || !options.onToggleHints) return;
    const next = !options.hintsEnabled();
    options.onToggleHints(next);
    syncHintsButton();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (busy || holding) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    event.preventDefault();
    holding = true;
    activePointerId = event.pointerId;
    try {
      pttBtn.setPointerCapture(event.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable.
    }

    pttBtn.classList.add('is-listening');
    pttBtn.textContent = 'Listening… release to ask';
    showStatus('Listening… speak your question to Ah Ma.');

    const stateSnapshot = safeGetState();
    void voice.startListening(stateSnapshot).then((started) => {
      if (unmounted) {
        if (started) void voice.stopListening();
        return;
      }

      if (!started) {
        holding = false;
        sessionStarted = false;
        activePointerId = null;
        pttBtn.classList.remove('is-listening');
        pttBtn.textContent = 'Hold to ask Ah Ma';
        showStatus('Microphone unavailable. Type your question below.');
        return;
      }

      sessionStarted = true;

      // If the user already released before getUserMedia resolved, finish immediately.
      if (!holding) {
        void finishVoiceQuestion();
      }
    });
  };

  const finishVoiceQuestion = async () => {
    if (busy) return;
    sessionStarted = false;
    setBusy(true);
    pttBtn.classList.remove('is-listening');
    pttBtn.textContent = 'Asking Ah Ma…';
    showStatus('Ah Ma is thinking…');

    try {
      const reply = await voice.stopListening(safeGetState());
      showReply(reply);
    } finally {
      if (!unmounted) {
        setBusy(false);
      }
    }
  };

  const onPointerRelease = (event: PointerEvent) => {
    if (!holding) return;
    if (activePointerId !== null && event.pointerId !== activePointerId) return;

    holding = false;
    try {
      if (activePointerId !== null && pttBtn.hasPointerCapture(activePointerId)) {
        pttBtn.releasePointerCapture(activePointerId);
      }
    } catch {
      // Ignore pointer capture release errors.
    }
    activePointerId = null;

    if (sessionStarted || voice.isListening) {
      void finishVoiceQuestion();
    } else {
      pttBtn.classList.remove('is-listening');
      pttBtn.textContent = 'Hold to ask Ah Ma';
    }
  };

  const onContextMenu = (event: Event) => {
    event.preventDefault();
  };

  const onFormSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    if (busy || holding) return;

    const question = input.value.trim();
    if (!question) return;

    input.value = '';
    setBusy(true);
    showStatus('Asking Ah Ma…');

    void voice
      .ask(question, safeGetState())
      .then((reply) => {
        showReply(reply, question);
      })
      .finally(() => {
        if (!unmounted) {
          setBusy(false);
        }
      });
  };

  const onDismissBubble = () => {
    bubble.hidden = true;
  };

  syncMuteButton();
  syncHintsButton();
  closeBubbleBtn.addEventListener('click', onDismissBubble);
  muteBtn.addEventListener('click', onMuteClick);
  hintsBtn?.addEventListener('click', onHintsClick);
  pttBtn.addEventListener('pointerdown', onPointerDown);
  pttBtn.addEventListener('pointerup', onPointerRelease);
  pttBtn.addEventListener('pointercancel', onPointerRelease);
  pttBtn.addEventListener('contextmenu', onContextMenu);
  form.addEventListener('submit', onFormSubmit);

  return () => {
    unmounted = true;
    holding = false;
    activePointerId = null;
    closeBubbleBtn.removeEventListener('click', onDismissBubble);
    muteBtn.removeEventListener('click', onMuteClick);
    hintsBtn?.removeEventListener('click', onHintsClick);
    pttBtn.removeEventListener('pointerdown', onPointerDown);
    pttBtn.removeEventListener('pointerup', onPointerRelease);
    pttBtn.removeEventListener('pointercancel', onPointerRelease);
    pttBtn.removeEventListener('contextmenu', onContextMenu);
    form.removeEventListener('submit', onFormSubmit);
    if (voice.isListening) {
      void voice.stopListening();
    }
    panel.remove();
  };
}
