// src/ui/Theme.ts
 
/** Стиль отрисовки символов и подсветки последнего хода. */
export type StoneStyle = 'plain' | 'neon' | 'zen' | 'notebook';

export interface Theme {
  /** Стиль символов (по умолчанию plain). */
  readonly style?: StoneStyle;
  /** Акцентный цвет для рамки и пульса последнего хода (по умолчанию — цвет win). */
  readonly accent?: string;
  /** Фон игрового поля. */
  readonly background: string;
  /** Цвет линий сетки. */
  readonly grid: string;
  /** Цвет символа X. */
  readonly x: string;
  /** Цвет символа O. */
  readonly o: string;
  /** Подсветка последнего хода. */
  readonly last: string;
  /** Цвет выигрышной линии. */
  readonly win: string;
  /** Цвет прицела выбранной клетки. */
  readonly hover: string;
  /** Цвет подсветки угрозы в обучении (по умолчанию красный). */
  readonly danger?: string;
}
 
export const lightTheme: Theme = {
  background: '#F8FAFC',
  grid: '#D7DEE8',
  x: '#2563EB',
  o: '#D97706',
  last: 'rgba(59, 130, 246, 0.13)',
  win: '#16A34A',
  hover: '#64748B',
};
 
export const darkTheme: Theme = {
  background: '#111827',
  grid: '#374151',
  x: '#60A5FA',
  o: '#FBBF24',
  last: 'rgba(96, 165, 250, 0.18)',
  win: '#4ADE80',
  hover: '#9CA3AF',
};

