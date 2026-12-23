// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ru from '../src/i18n/ru.json';
import html from '../src/ui/app.html?raw';
import { AppUI, type AppUIHandlers } from '../src/ui/AppUI';

const strings = ru as Record<string, string>;

function mount(over: Partial<AppUIHandlers> = {}) {
  document.body.innerHTML = `<div id="app">${html}</div>`;
  const root = document.querySelector<HTMLElement>('.app-ui') as HTMLElement;
  const calls: string[] = [];
  const handlers: AppUIHandlers = {
    onPlay: () => calls.push('play'),
    onNewGame: () => calls.push('newGame'),
    onSoundChange: () => undefined,
    onThemeChange: () => undefined,
    onDifficultyChange: () => undefined,
    onModeChange: () => undefined,
    onUndo: () => undefined,
    onContinue: () => undefined,
    onTutorial: () => calls.push('tutorial'),
    onTutorialSkip: () => calls.push('skip'),
    onTutorialRetry: () => calls.push('retry'),
    onTutorialNext: () => calls.push('next'),
    onBackToMenu: () => calls.push('back'),
    ...over,
  };
  const ui = new AppUI(root, handlers, strings);
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel) as T;
  const click = (action: string): void => q(`[data-action="${action}"]`).click();
  return { ui, root, calls, q, click };
}

describe('AppUI: обучение', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('разметка содержит всё нужное: интерфейс создаётся без ошибок', () => {
    const { q } = mount();
    expect(q('[data-tutorial-panel]')).toBeTruthy();
    expect(q('[data-action="open-tutorial"]').textContent).toContain('Обучение');
  });

  it('кнопка «Обучение» в меню открывает экран игры и вызывает обработчик', () => {
    const { calls, click, q } = mount();
    click('open-tutorial');
    expect(calls).toEqual(['tutorial']);
    expect(q('[data-screen="game"]').hidden).toBe(false);
    expect(q('[data-screen="menu"]').hidden).toBe(true);
  });

  it('режим обучения прячет обычный подвал и показывает панель', () => {
    const { ui, root, q } = mount();
    expect(q('[data-tutorial-panel]').hidden).toBe(true);
    ui.setTutorialMode(true);
    expect(root.classList.contains('is-tutorial')).toBe(true);
    expect(q('[data-tutorial-panel]').hidden).toBe(false);
    expect(q('[data-status]').textContent).toBe('Обучение');
    ui.setTutorialMode(false);
    expect(root.classList.contains('is-tutorial')).toBe(false);
    expect(q('[data-tutorial-panel]').hidden).toBe(true);
  });

  it('шаг: номер «Шаг n из m», текст подсказки, кнопки «Дальше» и «Заново» скрыты', () => {
    const { ui, q } = mount();
    ui.setTutorialMode(true);
    ui.setTutorialStep(1, 4, 'tut_five_text');
    expect(q('[data-tutorial-step]').textContent).toBe('Шаг 2 из 4');
    expect(q('[data-tutorial-text]').textContent).toBe(strings.tut_five_text);
    expect(q('[data-tutorial-next]').hidden).toBe(true);
    expect(q('[data-tutorial-retry]').hidden).toBe(true);
  });

  it('неверный ход: показывается подсказка, через 2,5 с возвращается основной текст', () => {
    const { ui, q } = mount();
    ui.setTutorialMode(true);
    ui.setTutorialStep(0, 4, 'tut_place_text');
    ui.showTutorialWrong('tut_place_wrong');
    const text = q('[data-tutorial-text]');
    expect(text.textContent).toBe(strings.tut_place_wrong);
    expect(text.classList.contains('is-wrong')).toBe(true);
    vi.advanceTimersByTime(2499);
    expect(text.textContent).toBe(strings.tut_place_wrong);
    vi.advanceTimersByTime(1);
    expect(text.textContent).toBe(strings.tut_place_text);
    expect(text.classList.contains('is-wrong')).toBe(false);
  });

  it('урок пройден: итог, кнопки «Дальше» (с нужной подписью) и «Заново»; подсказка об ошибке не затирает итог', () => {
    const { ui, q } = mount();
    ui.setTutorialMode(true);
    ui.setTutorialStep(3, 4, 'tut_pan_text');
    ui.showTutorialWrong('tut_pan_wrong');
    ui.setTutorialSolved('tut_pan_done', 'tutorial_finish_play');
    const text = q('[data-tutorial-text]');
    expect(text.textContent).toBe(strings.tut_pan_done);
    expect(text.classList.contains('is-done')).toBe(true);
    expect(q('[data-tutorial-next]').hidden).toBe(false);
    expect(q('[data-tutorial-next]').textContent).toBe('Играть!');
    expect(q('[data-tutorial-retry]').hidden).toBe(false);
    vi.advanceTimersByTime(5000); // старый таймер ошибки не должен вернуть текст урока
    expect(text.textContent).toBe(strings.tut_pan_done);
    ui.showTutorialWrong('tut_pan_wrong'); // после прохождения подсказки об ошибке не показываем
    expect(text.textContent).toBe(strings.tut_pan_done);
  });

  it('кнопки панели вызывают обработчики; «Назад в меню» сообщает приложению', () => {
    const { ui, calls, click, q } = mount();
    ui.setTutorialMode(true);
    ui.setTutorialSolved('tut_place_done', 'tutorial_next');
    click('tutorial-skip');
    click('tutorial-retry');
    click('tutorial-next');
    click('back-to-menu');
    expect(calls).toEqual(['skip', 'retry', 'next', 'back']);
    expect(q('[data-screen="menu"]').hidden).toBe(false);
  });
});
