
export type Screen = 'menu' | 'game';
export type Theme = 'neon' | 'zen' | 'notebook';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type StatusKey =
  | 'your_turn'
  | 'computer_thinking'
  | 'you_won'
  | 'computer_won'
  | 'turn_x'
  | 'turn_o'
  | 'player_x_won'
  | 'player_o_won';
export type Mode = 'computer' | 'local';

export interface AppUIHandlers {
  onPlay(): void;
  onNewGame(): void;
  onSoundChange(on: boolean): void;
  onThemeChange(theme: Theme): void;
  onDifficultyChange(level: Difficulty): void;
  onModeChange(mode: Mode): void;
  onUndo(): void;
  onContinue(): void;
  onAgreementAccept?(): void;
  /** Кнопка «Обучение» в меню. */
  onTutorial?(): void;
  onTutorialSkip?(): void;
  onTutorialRetry?(): void;
  onTutorialNext?(): void;
  /** «Назад в меню» с экрана игры (в том числе из обучения). */
  onBackToMenu?(): void;
}

export interface AgreementDoc {
  title: string;
  short: string;
  fullTitle: string;
  full: ['h' | 'p', string][];
}

type ModalName = 'result' | 'settings' | 'howto' | 'agreement';
type Player = 'X' | 'O';

export class AppUI {
  private readonly root: HTMLElement;
  private readonly handlers: AppUIHandlers;
  private readonly strings: Record<string, string>;

  private readonly screenElements: Record<Screen, HTMLElement>;
  private readonly statusElement: HTMLElement;
  private readonly resultModal: HTMLElement;
  private readonly settingsModal: HTMLElement;
  private readonly howtoModal: HTMLElement;
  private readonly agreementModal: HTMLElement;
  private readonly resultTitle: HTMLElement;
  private readonly soundButton: HTMLButtonElement;
  private readonly themeSelect: HTMLSelectElement;
  private readonly tutorialPanel: HTMLElement;
  private readonly tutorialStep: HTMLElement;
  private readonly tutorialText: HTMLElement;
  private readonly tutorialRetry: HTMLElement;
  private readonly tutorialNext: HTMLElement;
  private tutorialTextKey = '';
  private tutorialSolved = false;
  private tutorialWrongTimer: number | null = null;

  private activeModal: ModalName | null = null;
  private modalReturnFocus: HTMLElement | null = null;
  private soundEnabled = false;
  private currentTheme: Theme = 'zen';
  private settingsSnapshot: { sound: boolean; theme: Theme } | null = null;
  private destroyed = false;

  constructor(
    root: HTMLElement,
    handlers: AppUIHandlers,
    strings: Record<string, string>,
  ) {
    this.root = root;
    this.handlers = handlers;
    this.strings = strings;

    this.screenElements = {
      menu: this.requireElement<HTMLElement>('[data-screen="menu"]'),
      game: this.requireElement<HTMLElement>('[data-screen="game"]'),
    };

    this.statusElement =
      this.requireElement<HTMLElement>('[data-status]');

    this.resultModal =
      this.requireElement<HTMLElement>('[data-modal="result"]');

    this.settingsModal =
      this.requireElement<HTMLElement>('[data-modal="settings"]');
    this.howtoModal =
      this.requireElement<HTMLElement>('[data-modal="howto"]');
    this.agreementModal =
      this.requireElement<HTMLElement>('[data-modal="agreement"]');

    this.resultTitle =
      this.requireElement<HTMLElement>('[data-result-title]');

    this.soundButton =
      this.requireElement<HTMLButtonElement>('[data-action="toggle-sound"]');

    this.themeSelect =
      this.requireElement<HTMLSelectElement>('[data-action="change-theme"]');

    this.tutorialPanel = this.requireElement<HTMLElement>('[data-tutorial-panel]');
    this.tutorialStep = this.requireElement<HTMLElement>('[data-tutorial-step]');
    this.tutorialText = this.requireElement<HTMLElement>('[data-tutorial-text]');
    this.tutorialRetry = this.requireElement<HTMLElement>('[data-tutorial-retry]');
    this.tutorialNext = this.requireElement<HTMLElement>('[data-tutorial-next]');

    this.applyTranslations();
    this.setTheme('zen');
    this.setSound(false);
    this.showScreen('menu');

    this.root.addEventListener('click', this.handleClick);
    this.root.addEventListener('change', this.handleChange);
    this.root.addEventListener('keydown', this.handleKeyDown);
  }

  private t(key: string): string {
    return this.strings[key] ?? key;
  }

  private requireElement<T extends HTMLElement>(selector: string): T {
    const element = this.root.querySelector<T>(selector);

    if (!element) {
      throw new Error(`AppUI: required element not found: ${selector}`);
    }

    return element;
  }

  private applyTranslations(): void {
    this.refreshDifficultyHint();
    this.root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((element) => {
      const key = element.dataset.i18n;

      if (key) {
        element.textContent = this.t(key);
      }
    });

    this.root.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach(
      (element) => {
        const key = element.dataset.i18nAria;

        if (key) {
          element.setAttribute('aria-label', this.t(key));
        }
      },
    );

    const canvas = this.root.querySelector<HTMLCanvasElement>('[data-board]');

    if (canvas) {
      canvas.setAttribute('aria-label', this.t('controls_hint'));
    }

    this.themeSelect.querySelectorAll<HTMLOptionElement>('option').forEach(
      (option) => {
        const key = `theme_${option.value}`;

        option.textContent = this.t(key);
      },
    );
  }

  showScreen(screen: Screen): void {
    if (this.destroyed) return;

    this.closeModal(false);

    for (const name of Object.keys(this.screenElements) as Screen[]) {
      this.screenElements[name].hidden = name !== screen;
    }
  }

  setStatus(key: StatusKey): void {
    if (this.destroyed) return;

    const thinking = key === 'computer_thinking';
    const text = this.t(key);
    // Многоточие рисуется анимированными точками в CSS.
    this.statusElement.textContent = thinking ? text.replace(/[….]+$/u, '') : text;
    this.statusElement.classList.toggle('is-thinking', thinking);
    const badge = this.root.querySelector<HTMLElement>('[data-turn-badge]');
    if (badge) {
      const who: Record<string, string> = {
        your_turn: 'X', computer_thinking: 'O', turn_x: 'X', turn_o: 'O',
        you_won: 'X', computer_won: 'O', player_x_won: 'X', player_o_won: 'O',
      };
      badge.dataset.turn = who[key] ?? '';
    }
  }

  /** Включает или выключает режим обучения: панель подсказки вместо обычного подвала. */
  setTutorialMode(on: boolean): void {
    if (this.destroyed) return;
    this.root.classList.toggle('is-tutorial', on);
    this.tutorialPanel.hidden = !on;
    this.clearTutorialWrongTimer();
    this.tutorialSolved = false;
    if (on) {
      this.statusElement.textContent = this.t('tutorial_title');
      this.statusElement.classList.remove('is-thinking');
      const badge = this.root.querySelector<HTMLElement>('[data-turn-badge]');
      if (badge) badge.dataset.turn = '';
    }
  }

  /** Новый урок: номер шага, подсказка, кнопки «Дальше» и «Заново» спрятаны. */
  setTutorialStep(index: number, count: number, textKey: string): void {
    if (this.destroyed) return;
    this.clearTutorialWrongTimer();
    this.tutorialSolved = false;
    this.tutorialTextKey = textKey;
    this.tutorialStep.textContent = this.t('tutorial_step')
      .replace('{n}', String(index + 1))
      .replace('{m}', String(count));
    this.setTutorialText(textKey, null);
    this.tutorialRetry.hidden = true;
    this.tutorialNext.hidden = true;
  }

  /** Игрок нажал не туда: на пару секунд показываем подсказку, потом возвращаем основной текст. */
  showTutorialWrong(wrongKey: string): void {
    if (this.destroyed || this.tutorialSolved) return;
    this.clearTutorialWrongTimer();
    this.setTutorialText(wrongKey, 'is-wrong');
    this.tutorialWrongTimer = window.setTimeout(() => {
      this.tutorialWrongTimer = null;
      if (!this.tutorialSolved) this.setTutorialText(this.tutorialTextKey, null);
    }, 2500);
  }

  /** Урок пройден: показываем итог и кнопки; `nextKey` — подпись кнопки «Дальше». */
  setTutorialSolved(doneKey: string, nextKey: string): void {
    if (this.destroyed) return;
    this.clearTutorialWrongTimer();
    this.tutorialSolved = true;
    this.setTutorialText(doneKey, 'is-done');
    this.tutorialNext.textContent = this.t(nextKey);
    this.tutorialNext.hidden = false;
    this.tutorialRetry.hidden = false;
  }

  private setTutorialText(key: string, mark: 'is-done' | 'is-wrong' | null): void {
    this.tutorialText.textContent = this.t(key);
    this.tutorialText.classList.toggle('is-done', mark === 'is-done');
    this.tutorialText.classList.toggle('is-wrong', mark === 'is-wrong');
  }

  private clearTutorialWrongTimer(): void {
    if (this.tutorialWrongTimer !== null) {
      window.clearTimeout(this.tutorialWrongTimer);
      this.tutorialWrongTimer = null;
    }
  }

  showResult(winner: Player | null, humanIs: Player, mode: Mode = 'computer'): void {
    if (this.destroyed) return;

    if (winner === null) {
      delete this.resultModal.dataset.result;
      if (this.activeModal === 'result') {
        this.closeModal();
      } else {
        this.resultModal.hidden = true;
      }

      return;
    }

    this.resultModal.dataset.result = mode === 'local' || winner === humanIs ? 'won' : 'lost';
    this.resultTitle.textContent = this.t(
      mode === 'local'
        ? winner === 'X'
          ? 'player_x_won'
          : 'player_o_won'
        : winner === humanIs
          ? 'you_won'
          : 'computer_won',
    );

    this.openModal('result');
  }

  setTheme(theme: Theme): void {
    if (this.destroyed) return;

    this.currentTheme = theme;
    this.root.dataset.theme = theme;
    this.themeSelect.value = theme;
  }

  private level: Difficulty = 'medium';

  private refreshDifficultyHint(): void {
    const hint = this.root.querySelector<HTMLElement>('[data-difficulty-hint]');
    if (hint) hint.textContent = this.t(`difficulty_hint_${this.level}`);
  }

  setDifficulty(level: Difficulty): void {
    if (this.destroyed) return;
    this.level = level;
    this.root.dataset.level = level;
    this.refreshDifficultyHint();

    this.root.querySelectorAll<HTMLElement>('[data-action="set-difficulty"]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.level === level));
    });
  }

  setMode(mode: Mode): void {
    if (this.destroyed) return;

    this.root.dataset.mode = mode;
    this.root.querySelectorAll<HTMLElement>('[data-action="set-mode"]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    });
    this.root
      .querySelector<HTMLElement>('[data-difficulty-group]')
      ?.toggleAttribute('hidden', mode === 'local');
  }

  /** Показать кнопку «Продолжить партию» в меню. */
  setContinueVisible(visible: boolean): void {
    if (this.destroyed) return;
    this.root.querySelector<HTMLElement>('[data-continue]')?.toggleAttribute('hidden', !visible);
  }

  private agreementDocs: AgreementDoc[] = [];

  /** Окно принятия соглашения и политики (требование VK 1.1.4). Закрыть можно только кнопкой «Принимаю». */
  showAgreement(docs: AgreementDoc[]): void {
    if (this.destroyed) return;
    this.agreementDocs = docs;
    this.setAgreementView(-1);
    this.openModal('agreement');
  }

  /** index = -1 — краткий вид с двумя документами; иначе полный текст документа. */
  private setAgreementView(index: number): void {
    const body = this.agreementModal.querySelector<HTMLElement>('[data-agreement-body]');
    if (!body) return;
    body.replaceChildren();
    const doc = this.agreementDocs[index];
    if (doc) {
      const h = document.createElement('h3');
      h.textContent = doc.fullTitle;
      body.append(h);
      for (const [kind, text] of doc.full) {
        const el = document.createElement(kind === 'h' ? 'h3' : 'p');
        el.textContent = text;
        if (kind === 'p') el.className = 'agreement-p';
        body.append(el);
      }
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'ui-button ui-button--small';
      back.dataset.action = 'agreement-read';
      back.dataset.doc = '-1';
      back.textContent = this.t('agreement_back');
      body.append(back);
      back.focus();
      body.scrollTop = 0;
      return;
    }
    this.agreementDocs.forEach((d, i) => {
      const section = document.createElement('section');
      section.className = 'howto-section';
      const h = document.createElement('h3');
      h.textContent = d.title;
      const p = document.createElement('p');
      p.textContent = d.short;
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'ui-button ui-button--small';
      more.dataset.action = 'agreement-read';
      more.dataset.doc = String(i);
      more.textContent = this.t('agreement_read');
      section.append(h, p, more);
      body.append(section);
    });
  }

  /** Подпись кнопки отмены: с пометкой «видео», если отмена даётся за рекламу. */
  setUndoRewarded(rewarded: boolean): void {
    if (this.destroyed) return;
    const button = this.root.querySelector<HTMLButtonElement>('[data-undo]');
    const label = button?.querySelector<HTMLElement>('[data-undo-label]') ?? button;
    if (label) label.textContent = this.t(rewarded ? 'undo_rewarded' : 'undo');
  }

  setUndoEnabled(enabled: boolean): void {
    if (this.destroyed) return;
    const button = this.root.querySelector<HTMLButtonElement>('[data-undo]');
    if (button) button.disabled = !enabled;
  }

  setSound(on: boolean): void {
    if (this.destroyed) return;

    this.soundEnabled = on;
    this.soundButton.setAttribute('aria-checked', String(on));
    this.soundButton.textContent = this.t(on ? 'sound_on' : 'sound_off');
  }

  destroy(): void {
    if (this.destroyed) return;

    this.root.removeEventListener('click', this.handleClick);
    this.root.removeEventListener('change', this.handleChange);
    this.root.removeEventListener('keydown', this.handleKeyDown);

    this.closeModal(false);
    this.clearTutorialWrongTimer();
    this.destroyed = true;
  }

  private readonly handleClick = (event: Event): void => {
    const target = event.target;

    if (!(target instanceof Element)) return;

    const button = target.closest<HTMLElement>('[data-action]');

    if (!button || !this.root.contains(button)) return;

    switch (button.dataset.action) {
      case 'play':
        this.closeModal(false);
        this.showScreen('game');
        this.handlers.onPlay();
        break;

      case 'set-difficulty': {
        const level = button.dataset.level;

        if (level === 'easy' || level === 'medium' || level === 'hard') {
          this.setDifficulty(level);
          this.handlers.onDifficultyChange(level);
        }
        break;
      }

      case 'set-mode': {
        const mode = button.dataset.mode;

        if (mode === 'computer' || mode === 'local') {
          this.setMode(mode);
          this.handlers.onModeChange(mode);
        }
        break;
      }

      case 'continue':
        this.closeModal(false);
        this.showScreen('game');
        this.handlers.onContinue();
        break;

      case 'undo':
        this.closeModal(false);
        this.handlers.onUndo();
        break;

      case 'new-game':
        this.handlers.onNewGame();
        break;

      case 'back-to-menu':
        this.handlers.onBackToMenu?.();
        this.showScreen('menu');
        break;

      case 'open-tutorial':
        this.closeModal(false);
        this.showScreen('game');
        this.handlers.onTutorial?.();
        break;

      case 'tutorial-skip':
        this.handlers.onTutorialSkip?.();
        break;

      case 'tutorial-retry':
        this.handlers.onTutorialRetry?.();
        break;

      case 'tutorial-next':
        this.handlers.onTutorialNext?.();
        break;

      case 'agreement-accept':
        this.closeModal(false);
        this.handlers.onAgreementAccept?.();
        break;

      case 'agreement-read': {
        const index = Number(button.dataset.doc);
        this.setAgreementView(Number.isFinite(index) ? index : -1);
        break;
      }

      case 'open-howto':
        this.openModal('howto');
        break;

      case 'howto-close':
        this.closeModal();
        break;

      case 'open-settings':
        this.settingsSnapshot = {
          sound: this.soundEnabled,
          theme: this.currentTheme,
        };
        this.openModal('settings');
        break;

      case 'toggle-sound': {
        const next = !this.soundEnabled;

        this.setSound(next);
        this.handlers.onSoundChange(next);
        break;
      }

      case 'play-again':
        this.closeModal();
        this.showScreen('game');
        this.handlers.onNewGame();
        break;

      case 'result-close':
        this.closeModal();
        break;

      case 'settings-cancel':
        this.restoreSettingsSnapshot();
        this.closeModal();
        break;

      case 'settings-close':
        this.settingsSnapshot = null;
        this.closeModal();
        break;
    }
  };

  private readonly handleChange = (event: Event): void => {
    const target = event.target;

    if (!(target instanceof HTMLSelectElement)) return;
    if (target.dataset.action !== 'change-theme') return;

    const value = target.value;

    if (value !== 'neon' && value !== 'zen' && value !== 'notebook') {
      target.value = this.currentTheme;
      return;
    }

    this.setTheme(value);
    this.handlers.onThemeChange(value);
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.activeModal) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.activeModal === 'agreement') return; // принять условия обязательно

      if (this.activeModal === 'settings') {
        this.restoreSettingsSnapshot();
      }

      this.closeModal();
      return;
    }

    if (event.key !== 'Tab') return;

    const modal = this.getActiveModalElement();
    if (!modal) return;

    const focusable = Array.from(
      modal.querySelectorAll<HTMLElement>(
        'button:not(:disabled), select:not(:disabled), input:not(:disabled), ' +
          'textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true');

    if (focusable.length === 0) {
      event.preventDefault();
      modal.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  private openModal(name: ModalName): void {
    if (this.destroyed) return;

    if (this.activeModal) {
      this.closeModal(false);
    }

    this.modalReturnFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    this.activeModal = name;

    const modal = this.getModalElement(name);
    modal.hidden = false;

    const focusTarget =
      modal.querySelector<HTMLElement>('button:not(:disabled)') ?? modal;

    focusTarget.focus();
  }

  private closeModal(restoreFocus = true): void {
    if (!this.activeModal) return;

    const name = this.activeModal;
    const returnFocus = this.modalReturnFocus;

    this.getModalElement(name).hidden = true;

    this.activeModal = null;
    this.modalReturnFocus = null;

    if (restoreFocus && returnFocus?.isConnected) {
      returnFocus.focus();
    }
  }

  private getActiveModalElement(): HTMLElement | null {
    return this.activeModal
      ? this.getModalElement(this.activeModal)
      : null;
  }

  private getModalElement(name: ModalName): HTMLElement {
    if (name === 'result') return this.resultModal;
    if (name === 'howto') return this.howtoModal;
    if (name === 'agreement') return this.agreementModal;
    return this.settingsModal;
  }

  private restoreSettingsSnapshot(): void {
    const snapshot = this.settingsSnapshot;
    this.settingsSnapshot = null;

    if (!snapshot) return;

    if (this.soundEnabled !== snapshot.sound) {
      this.setSound(snapshot.sound);
      this.handlers.onSoundChange(snapshot.sound);
    }

    if (this.currentTheme !== snapshot.theme) {
      this.setTheme(snapshot.theme);
      this.handlers.onThemeChange(snapshot.theme);
    }
  }
}
