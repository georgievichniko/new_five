// src/ui/BoardView.ts
import type { Cell, GameView, Move } from '../core/types';
import { cellKey } from '../core/Board';
import { lightTheme, type Theme } from './Theme';
import { edgeArrow, hintPulse } from './hints';
import {
  APPEAR_MS,
  CONFETTI_MS,
  PULSE_MS,
  RIPPLE_MS,
  WIN_LINE_MS,
  appearAlpha,
  appearScale,
  cellSeed,
  createConfetti,
  decayVelocity,
  dentDepth,
  easeOutCubic,
  jitter,
  clamp01,
  particleAt,
  pulseAt,
  winBounceScale,
  winDurationMs,
  type Particle,
} from './effects';
 
export interface BoardViewHandlers {
  onCellConfirm(cell: Cell): void;
}
 
/** Подсветка клеток для обучения: target — куда ходить, threat — опасная линия соперника. */
export interface BoardHint {
  readonly kind: 'target' | 'threat';
  readonly cells: readonly Cell[];
}

export interface BoardViewOptions {
  /** true: на сенсорном экране нужен второй тап по той же клетке. */
  confirmTap?: boolean;
  theme?: Theme;
  minCellSize?: number;
  maxCellSize?: number;
  /** Анимации и «залипательные» эффекты. По умолчанию — выключены при prefers-reduced-motion. */
  effects?: boolean;
}

interface AppearInfo {
  start: number;
  player: 'X' | 'O';
}

interface DentInfo {
  cell: Cell;
  start: number;
  /** Клетка выбрана (ждёт подтверждения): вмятина остаётся неглубокой. */
  hold: boolean;
  release: number | null;
}

const DENT_RELEASE_MS = 160;
const CONFETTI_COUNT = 48;
const INERTIA_MIN_SPEED = 0.12;
 
interface PointerInfo {
  x: number;
  y: number;
  startX: number;
  startY: number;
  pointerType: string;
  button: number;
}
 
interface PendingTap {
  cell: Cell;
  time: number;
}
 
interface Point {
  x: number;
  y: number;
}
 
const DRAG_THRESHOLD = 6;
const TAP_TIMEOUT_MS = 1800;
 
export class BoardView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly handlers: BoardViewHandlers;
 
  private theme: Theme;
  private readonly confirmTap: boolean;
  private readonly minCellSize: number;
  private readonly maxCellSize: number;
 
  private game: GameView | null = null;
  private hints: readonly BoardHint[] = [];
  private inputEnabled = true;
  private dirty = true;
  private destroyed = false;
 
  /** Размер клетки в CSS-пикселях. */
  private cellSize = 48;
 
  /** Смещение камеры относительно центра canvas. */
  private offsetX = 0;
  private offsetY = 0;
 
  private width = 0;
  private height = 0;
  private dpr = 1;
 
  private readonly pointers = new Map<number, PointerInfo>();
  private gestureMoved = false;
  private pinchStartDistance = 0;
  private pinchStartCellSize = 48;
  private pinchWorldAnchor: Point = { x: 0, y: 0 };
 
  private pendingTap: PendingTap | null = null;
  private aimedCell: Cell | null = null;
 
  private resizeObserver: ResizeObserver | null = null;
  private readonly previousTouchAction: string;
 
  private dragLast: Point | null = null;

  private effects: boolean;
  private readonly appear = new Map<string, AppearInfo>();
  private knownMoves = 0;
  private synced = false;
  private winStart: number | null = null;
  private winIndex = new Map<string, number>();
  private winLineLength = 0;
  private particles: Particle[] = [];
  private dent: DentInfo | null = null;
  private pulse: { key: string; start: number } | null = null;
  private velocity: Point = { x: 0, y: 0 };
  private lastMoveTime = 0;
  private lastFrame = 0;
  private raf = 0;
  private frameNow = 0;
 
  private readonly boundPointerDown = (event: PointerEvent): void => {
    this.handlePointerDown(event);
  };
  private readonly boundPointerMove = (event: PointerEvent): void => {
    this.handlePointerMove(event);
  };
  private readonly boundPointerUp = (event: PointerEvent): void => {
    this.handlePointerUp(event);
  };
  private readonly boundPointerCancel = (event: PointerEvent): void => {
    this.handlePointerCancel(event);
  };
  private readonly boundWheel = (event: WheelEvent): void => {
    this.handleWheel(event);
  };
  private readonly boundContextMenu = (event: Event): void => {
    event.preventDefault();
  };
 
  constructor(
    canvas: HTMLCanvasElement,
    handlers: BoardViewHandlers,
    options: BoardViewOptions = {},
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('BoardView: Canvas 2D недоступен.');
    }
 
    this.canvas = canvas;
    this.ctx = ctx;
    this.handlers = handlers;
    this.theme = options.theme ?? lightTheme;
    this.confirmTap = options.confirmTap ?? true;
    this.effects = options.effects ?? !prefersReducedMotion();
    this.minCellSize = options.minCellSize ?? 12;
    this.maxCellSize = options.maxCellSize ?? 96;
 
    if (
      !Number.isFinite(this.minCellSize) ||
      !Number.isFinite(this.maxCellSize) ||
      this.minCellSize <= 0 ||
      this.maxCellSize < this.minCellSize
    ) {
      throw new RangeError('BoardView: некорректные границы масштаба.');
    }
 
    this.cellSize = Math.max(this.minCellSize, Math.min(this.maxCellSize, 48));
    this.previousTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
 
    canvas.addEventListener('pointerdown', this.boundPointerDown);
    canvas.addEventListener('pointermove', this.boundPointerMove);
    canvas.addEventListener('pointerup', this.boundPointerUp);
    canvas.addEventListener('pointercancel', this.boundPointerCancel);
    canvas.addEventListener('wheel', this.boundWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.boundContextMenu);
 
    this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
    this.resizeObserver.observe(canvas);
    this.resizeCanvas();
  }
 
  /**
   * `animate: false` — позиция подготовлена заранее (например, старт урока): символы
   * появляются сразу, без анимации постановки.
   */
  setGame(view: GameView, options: { animate?: boolean } = {}): void {
    this.assertAlive();
    this.game = view;
    this.aimedCell = null;
    this.pendingTap = null;
    if (options.animate === false) this.synced = false;
    this.syncEffects(view);
    this.dirty = true;
    this.render();
  }

  /** Включить/выключить анимации (например, из настроек). */
  setEffects(on: boolean): void {
    this.assertAlive();
    this.effects = on;
    if (!on) this.clearEffects();
    this.dirty = true;
    this.render();
  }

  private clearEffects(): void {
    this.appear.clear();
    this.winStart = null;
    this.winIndex.clear();
    this.winLineLength = 0;
    this.particles = [];
    this.dent = null;
    this.pulse = null;
    this.velocity = { x: 0, y: 0 };
  }

  private syncEffects(view: GameView): void {
    const moves = view.moves();
    const line = view.winLine;
    const now = performance.now();

    if (moves.length < this.knownMoves || moves.length === 0) {
      this.clearEffects();
      this.knownMoves = 0;
    }

    if (this.effects && this.synced) {
      for (let i = this.knownMoves; i < moves.length; i += 1) {
        const move = moves[i];
        if (move && i >= moves.length - 2) {
          this.appear.set(cellKey(move.x, move.y), { start: now, player: move.player });
        }
        if (move && i === moves.length - 1) this.pulse = { key: cellKey(move.x, move.y), start: now };
      }
    }
    this.knownMoves = moves.length;

    if (!line) {
      this.winStart = null;
      this.winIndex.clear();
      this.winLineLength = 0;
      this.particles = [];
    } else if (this.winLineLength === 0) {
      this.winIndex = new Map(line.map((cell, i) => [cellKey(cell.x, cell.y), i]));
      this.winLineLength = line.length;
      const first = line[0];
      const last = line[line.length - 1];
      if (this.effects && this.synced && first && last) {
        this.winStart = now;
        this.particles = createConfetti(
          (first.x + last.x) / 2,
          (first.y + last.y) / 2,
          CONFETTI_COUNT,
          4,
          Math.random,
        );
      }
    }
    this.dent = null;
    this.synced = true;
  }

  private isAnimating(now: number): boolean {
    if (!this.effects) return false;
    for (const [key, info] of this.appear) {
      if (now - info.start > Math.max(APPEAR_MS, RIPPLE_MS)) this.appear.delete(key);
    }
    if (this.appear.size > 0) return true;
    if (this.pulse) {
      if (now - this.pulse.start < PULSE_MS) return true;
      this.pulse = null;
    }
    if (this.dent) return true;
    if (this.hints.length > 0) return true;
    if (this.velocity.x !== 0 || this.velocity.y !== 0) return true;
    return (
      this.winStart !== null &&
      now - this.winStart < winDurationMs(this.winLineLength)
    );
  }

  private kick(): void {
    if (this.raf || this.destroyed || !this.effects) return;
    if (!this.isAnimating(performance.now())) return;
    this.raf = requestAnimationFrame(this.tick);
  }

  private readonly tick = (): void => {
    this.raf = 0;
    if (this.destroyed) return;
    const now = performance.now();
    const dt = this.lastFrame ? Math.min(64, now - this.lastFrame) : 16;
    this.lastFrame = now;

    if (this.velocity.x !== 0 || this.velocity.y !== 0) {
      this.offsetX += this.velocity.x * dt;
      this.offsetY += this.velocity.y * dt;
      this.velocity = {
        x: decayVelocity(this.velocity.x, dt),
        y: decayVelocity(this.velocity.y, dt),
      };
    }
    if (this.dent && this.dent.release !== null && now - this.dent.release > DENT_RELEASE_MS) {
      this.dent = null;
    }
    this.dirty = true;
    this.render();
    if (!this.raf && !this.isAnimating(performance.now())) this.lastFrame = 0;
  };
 
  render(): void {
    if (this.destroyed || !this.dirty) return;
    this.dirty = false;
 
    const { ctx, width, height, dpr } = this;
    if (width <= 0 || height <= 0) return;
 
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = this.theme.background;
    ctx.fillRect(0, 0, width, height);
 
    this.frameNow = performance.now();
    this.drawGrid();
    this.drawDent();

    if (this.game) {
      this.drawLastMove(this.game.lastMove);
      this.drawMoves(this.game.moves());
      this.drawRipples();
      this.drawWinLine(this.game.winLine);
      this.drawConfetti();
    }
    this.drawHints();
    this.drawAim();
    this.kick();
  }
 
  setTheme(theme: Theme): void {
    this.assertAlive();
    this.theme = theme;
    this.dirty = true;
    this.render();
  }

  setInputEnabled(on: boolean): void {
    this.assertAlive();
    this.inputEnabled = on;
    if (!on) {
      this.aimedCell = null;
      this.pendingTap = null;
      this.dent = null;
    }
    this.dirty = true;
    this.render();
  }
 
  resetCamera(): void {
    this.assertAlive();
    this.offsetX = 0;
    this.offsetY = 0;
    this.cellSize = Math.max(this.minCellSize, Math.min(this.maxCellSize, 48));
    this.dirty = true;
    this.render();
  }
 
  /** Подсветка для обучения. Пустой список убирает подсветку. */
  setHints(hints: readonly BoardHint[]): void {
    this.assertAlive();
    this.hints = hints;
    this.dirty = true;
    this.render();
  }

  /** Ставит камеру так, чтобы `center` оказалась в центре поля; `cellSize` — размер клетки. */
  setCamera(center: Cell, cellSize?: number): void {
    this.assertAlive();
    if (cellSize !== undefined && Number.isFinite(cellSize)) {
      this.cellSize = Math.max(this.minCellSize, Math.min(this.maxCellSize, cellSize));
    }
    this.offsetX = -center.x * this.cellSize;
    this.offsetY = -center.y * this.cellSize;
    this.velocity = { x: 0, y: 0 };
    this.aimedCell = null;
    this.pendingTap = null;
    this.dirty = true;
    this.render();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
 
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    this.canvas.removeEventListener('pointermove', this.boundPointerMove);
    this.canvas.removeEventListener('pointerup', this.boundPointerUp);
    this.canvas.removeEventListener('pointercancel', this.boundPointerCancel);
    this.canvas.removeEventListener('wheel', this.boundWheel);
    this.canvas.removeEventListener('contextmenu', this.boundContextMenu);
 
    for (const pointerId of this.pointers.keys()) {
      if (this.canvas.hasPointerCapture(pointerId)) {
        this.canvas.releasePointerCapture(pointerId);
      }
    }
 
    this.pointers.clear();
    this.pendingTap = null;
    this.aimedCell = null;
    this.canvas.style.touchAction = this.previousTouchAction;
  }
 
  private assertAlive(): void {
    if (this.destroyed) {
      throw new Error('BoardView: экземпляр уже уничтожен.');
    }
  }
 
  private resizeCanvas(): void {
    if (this.destroyed) return;
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = Math.max(1, window.devicePixelRatio || 1);
 
    const pixelWidth = Math.round(this.width * this.dpr);
    const pixelHeight = Math.round(this.height * this.dpr);
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
 
    this.dirty = true;
    this.render();
  }
 
  private eventPoint(event: PointerEvent | WheelEvent): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
 
  private screenToCell(point: Point): Cell {
    return {
      x: Math.round((point.x - this.width / 2 - this.offsetX) / this.cellSize),
      y: Math.round((point.y - this.height / 2 - this.offsetY) / this.cellSize),
    };
  }
 
  private cellToScreen(cell: Cell): Point {
    return {
      x: this.width / 2 + this.offsetX + cell.x * this.cellSize,
      y: this.height / 2 + this.offsetY + cell.y * this.cellSize,
    };
  }
 
  private sameCell(a: Cell | null, b: Cell): boolean {
    return a !== null && a.x === b.x && a.y === b.y;
  }
 
  private handlePointerDown(event: PointerEvent): void {
    if (this.destroyed) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
 
    const point = this.eventPoint(event);
    if (this.pointers.size === 0) {
      this.gestureMoved = false;
      this.dragLast = point;
      this.velocity = { x: 0, y: 0 };
      this.lastMoveTime = performance.now();
      this.startDent(point);
    } else {
      this.gestureMoved = true;
      this.pendingTap = null;
      this.dent = null;
    }
 
    this.pointers.set(event.pointerId, {
      ...point,
      startX: point.x,
      startY: point.y,
      pointerType: event.pointerType,
      button: event.button,
    });
 
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Захват указателя может быть недоступен в отдельных окружениях.
    }
 
    if (this.pointers.size === 2) this.startPinch();
    this.dirty = true;
    this.render();
  }
 
  private handlePointerMove(event: PointerEvent): void {
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer || this.destroyed) return;
    event.preventDefault();
 
    const point = this.eventPoint(event);
    if (
      Math.hypot(point.x - pointer.startX, point.y - pointer.startY) >=
      DRAG_THRESHOLD
    ) {
      this.gestureMoved = true;
      if (this.dent && !this.dent.hold) this.dent = null;
    }
 
    pointer.x = point.x;
    pointer.y = point.y;
 
    if (this.pointers.size >= 2) {
      this.updatePinch();
    } else if (this.pointers.size === 1 && this.dragLast) {
      const dx = point.x - this.dragLast.x;
      const dy = point.y - this.dragLast.y;
      this.offsetX += dx;
      this.offsetY += dy;
      this.dragLast = point;
      const nowMs = performance.now();
      const dtMs = Math.max(1, nowMs - this.lastMoveTime);
      this.lastMoveTime = nowMs;
      this.velocity = {
        x: this.velocity.x * 0.6 + (dx / dtMs) * 0.4,
        y: this.velocity.y * 0.6 + (dy / dtMs) * 0.4,
      };
    }
 
    this.dirty = true;
    this.render();
  }
 
  private startPinch(): void {
    const pair = Array.from(this.pointers.values()).slice(0, 2);
    const [a, b] = pair;
    if (pair.length !== 2 || !a || !b) return;
    const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.pinchStartDistance = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    this.pinchStartCellSize = this.cellSize;
    this.pinchWorldAnchor = {
      x: (midpoint.x - this.width / 2 - this.offsetX) / this.cellSize,
      y: (midpoint.y - this.height / 2 - this.offsetY) / this.cellSize,
    };
    this.dragLast = null;
  }
 
  private updatePinch(): void {
    const pair = Array.from(this.pointers.values()).slice(0, 2);
    const [a, b] = pair;
    if (pair.length !== 2 || !a || !b || this.pinchStartDistance <= 0) return;
    const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const distance = Math.hypot(b.x - a.x, b.y - a.y);
 
    this.cellSize = Math.max(
      this.minCellSize,
      Math.min(
        this.maxCellSize,
        this.pinchStartCellSize * (distance / this.pinchStartDistance),
      ),
    );
 
    this.offsetX =
      midpoint.x - this.width / 2 - this.pinchWorldAnchor.x * this.cellSize;
    this.offsetY =
      midpoint.y - this.height / 2 - this.pinchWorldAnchor.y * this.cellSize;
  }
 
  private handlePointerUp(event: PointerEvent): void {
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer || this.destroyed) return;
 
    const point = this.eventPoint(event);
    if (
      Math.hypot(point.x - pointer.startX, point.y - pointer.startY) >=
      DRAG_THRESHOLD
    ) {
      this.gestureMoved = true;
    }
 
    const wasSinglePointer = this.pointers.size === 1;
    const wasTap = wasSinglePointer && !this.gestureMoved;
    this.pointers.delete(event.pointerId);
 
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
 
    if (this.pointers.size === 1) {
      const remaining = this.pointers.values().next().value as
        | PointerInfo
        | undefined;
      this.dragLast = remaining ? { x: remaining.x, y: remaining.y } : null;
      this.gestureMoved = true;
    } else {
      this.dragLast = null;
    }
 
    if (wasTap && this.inputEnabled) this.handleTap(point, pointer.pointerType);
    this.finishDent(wasTap);
    this.finishDrag(wasSinglePointer && this.gestureMoved && this.pointerCount() === 0);
    if (this.pointers.size === 0) this.gestureMoved = false;
 
    this.dirty = true;
    this.render();
  }
 
  private handlePointerCancel(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
    this.pendingTap = null;
    this.dent = null;
    this.dragLast = null;
    this.gestureMoved = true;
    this.dirty = true;
    this.render();
  }
 
  private handleTap(point: Point, pointerType: string): void {
    if (!this.game || this.game.status !== 'playing') return;
    const cell = this.screenToCell(point);
 
    if (this.game.getCell(cell.x, cell.y) !== null) {
      this.aimedCell = null;
      this.pendingTap = null;
      this.dirty = true;
      return;
    }
 
    const needsDoubleTap = pointerType !== 'mouse' && this.confirmTap;
    if (!needsDoubleTap) {
      this.aimedCell = null;
      this.pendingTap = null;
      this.handlers.onCellConfirm(cell);
      return;
    }
 
    const now = Date.now();
    const pending = this.pendingTap;
    if (
      pending &&
      now - pending.time <= TAP_TIMEOUT_MS &&
      this.sameCell(pending.cell, cell)
    ) {
      this.aimedCell = null;
      this.pendingTap = null;
      this.handlers.onCellConfirm(cell);
      return;
    }
 
    this.aimedCell = cell;
    this.pendingTap = { cell, time: now };
    this.dirty = true;
  }
 
  private handleWheel(event: WheelEvent): void {
    if (this.destroyed) return;
    event.preventDefault();
 
    const point = this.eventPoint(event);
    const worldBefore = {
      x: (point.x - this.width / 2 - this.offsetX) / this.cellSize,
      y: (point.y - this.height / 2 - this.offsetY) / this.cellSize,
    };
 
    const factor = Math.exp(-event.deltaY * 0.001);
    this.cellSize = Math.max(
      this.minCellSize,
      Math.min(this.maxCellSize, this.cellSize * factor),
    );
    this.offsetX = point.x - this.width / 2 - worldBefore.x * this.cellSize;
    this.offsetY = point.y - this.height / 2 - worldBefore.y * this.cellSize;
    this.dirty = true;
    this.render();
  }
 
  private drawGrid(): void {
    const { ctx, width, height, cellSize } = this;
    ctx.strokeStyle = this.theme.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
 
    const centerX = width / 2 + this.offsetX;
    const centerY = height / 2 + this.offsetY;
    const left = -centerX / cellSize - 0.5;
    const right = (width - centerX) / cellSize - 0.5;
    const top = -centerY / cellSize - 0.5;
    const bottom = (height - centerY) / cellSize - 0.5;
 
    for (let x = Math.floor(left); x <= Math.ceil(right); x += 1) {
      const sx = centerX + (x + 0.5) * cellSize;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let y = Math.floor(top); y <= Math.ceil(bottom); y += 1) {
      const sy = centerY + (y + 0.5) * cellSize;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();
  }
 
  private drawMoves(moves: readonly Move[]): void {
    const radius = this.cellSize * 0.34;
    const now = this.frameNow;
    for (const move of moves) {
      const point = this.cellToScreen(move);
      if (
        point.x + radius < 0 ||
        point.x - radius > this.width ||
        point.y + radius < 0 ||
        point.y - radius > this.height
      ) continue;

      let scale = 1;
      let alpha = 1;
      if (this.effects) {
        const key = cellKey(move.x, move.y);
        const info = this.appear.get(key);
        if (info) {
          scale = appearScale(now - info.start);
          alpha = appearAlpha(now - info.start);
        }
        const index = this.winIndex.get(key);
        if (index !== undefined && this.winStart !== null) {
          scale *= winBounceScale(now - this.winStart, index);
        }
      }
      this.drawStone(move.player, point.x, point.y, radius, scale, alpha, cellSeed(move.x, move.y));
    }
  }

  private strokeShape(
    player: 'X' | 'O',
    x: number,
    y: number,
    radius: number,
    seed = 0,
  ): void {
    const { ctx } = this;
    ctx.beginPath();
    if (this.theme.style === 'notebook') {
      this.pathHand(player, x, y, radius, seed);
    } else if (player === 'X') {
      ctx.moveTo(x - radius, y - radius);
      ctx.lineTo(x + radius, y + radius);
      ctx.moveTo(x + radius, y - radius);
      ctx.lineTo(x - radius, y + radius);
    } else {
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
    ctx.stroke();
  }

  /** «Нарисованный от руки» символ: у каждой клетки своя, но всегда одинаковая неровность. */
  private pathHand(player: 'X' | 'O', x: number, y: number, r: number, seed: number): void {
    const { ctx } = this;
    const j = (i: number, k = 0.14): number => jitter(seed, i) * r * k;
    if (player === 'X') {
      // два слегка изогнутых штриха с небольшим выходом за край
      ctx.moveTo(x - r + j(0), y - r + j(1));
      ctx.quadraticCurveTo(x + j(2, 0.22), y + j(3, 0.22), x + r + j(4), y + r + j(5));
      ctx.moveTo(x + r + j(6), y - r + j(7));
      ctx.quadraticCurveTo(x + j(8, 0.22), y + j(9, 0.22), x - r + j(10), y + r + j(11));
    } else {
      // овал, нарисованный чуть дольше круга: концы не сходятся
      const steps = 28;
      const start = jitter(seed, 12) * Math.PI;
      const sweep = Math.PI * 2 * 1.07;
      const rx = r * (1 + jitter(seed, 13) * 0.08);
      const ry = r * (1 + jitter(seed, 14) * 0.08);
      const tilt = jitter(seed, 15) * 0.4;
      for (let i = 0; i <= steps; i += 1) {
        const t = start + (sweep * i) / steps;
        const wobble = 1 + 0.03 * Math.sin(t * 3 + jitter(seed, 16) * 6) + (i / steps) * 0.05;
        const px = Math.cos(t) * rx * wobble;
        const py = Math.sin(t) * ry * wobble;
        const X = x + px * Math.cos(tilt) - py * Math.sin(tilt);
        const Y = y + px * Math.sin(tilt) + py * Math.cos(tilt);
        if (i === 0) ctx.moveTo(X, Y);
        else ctx.lineTo(X, Y);
      }
    }
  }

  private drawStone(
    player: 'X' | 'O',
    x: number,
    y: number,
    radius: number,
    scale = 1,
    alpha = 1,
    seed = 0,
  ): void {
    const { ctx } = this;
    const r = radius * scale;
    const style = this.theme.style ?? 'plain';
    const lineWidth = Math.max(2, this.cellSize * (style === 'notebook' ? 0.062 : 0.075));
    const color = player === 'X' ? this.theme.x : this.theme.o;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (this.effects && (style === 'plain' || style === 'zen')) {
      // Рельеф: тёмная кромка снизу-справа и светлый блик сверху-слева.
      const o = Math.max(1, this.cellSize * 0.032);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.30)';
      ctx.lineWidth = lineWidth + 1;
      this.strokeShape(player, x + o, y + o, r, seed);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.lineWidth = Math.max(1, lineWidth * 0.55);
      this.strokeShape(player, x - o * 0.7, y - o * 0.7, r, seed);
    }
    if (style === 'neon') {
      // Свечение двумя проходами (без shadowBlur — он тяжёлый при сотнях символов).
      ctx.globalAlpha *= 0.16;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth * 3.2;
      this.strokeShape(player, x, y, r, seed);
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha)) * 0.35;
      ctx.lineWidth = lineWidth * 1.9;
      this.strokeShape(player, x, y, r, seed);
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    }
    if (style === 'notebook') {
      // Второй, чуть смещённый «нажим» ручки.
      ctx.globalAlpha *= 0.35;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth * 1.5;
      this.strokeShape(player, x + 0.6, y + 0.8, r, seed + 7);
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    }

    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    this.strokeShape(player, x, y, r, seed);
    ctx.restore();
  }

  private drawLastMove(move: Move | null): void {
    if (!move) return;
    const point = this.cellToScreen(move);
    if (
      point.x < -this.cellSize ||
      point.x > this.width + this.cellSize ||
      point.y < -this.cellSize ||
      point.y > this.height + this.cellSize
    ) return;

    const { ctx } = this;
    const style = this.theme.style ?? 'plain';
    const accent = this.theme.accent ?? this.theme.win;
    const half = this.cellSize * 0.45;
    ctx.save();
    ctx.fillStyle = this.theme.last;
    if (style === 'zen') {
      // Квадратная «печать» вокруг клетки.
      const side = this.cellSize * 0.86;
      ctx.beginPath();
      ctx.roundRect?.(point.x - side / 2, point.y - side / 2, side, side, side * 0.14);
      if (!ctx.roundRect) ctx.rect(point.x - side / 2, point.y - side / 2, side, side);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = Math.max(1.5, this.cellSize * 0.03);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(point.x, point.y, half, 0, Math.PI * 2);
      ctx.fill();
      if (style === 'neon' || style === 'notebook') {
        ctx.strokeStyle = accent;
        ctx.globalAlpha = style === 'neon' ? 0.7 : 0.6;
        ctx.lineWidth = Math.max(1.5, this.cellSize * 0.035);
        if (style === 'notebook') ctx.setLineDash([this.cellSize * 0.12, this.cellSize * 0.09]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    // Один короткий импульс при появлении хода.
    if (this.effects && this.pulse && this.pulse.key === cellKey(move.x, move.y)) {
      const p = pulseAt(this.frameNow - this.pulse.start);
      if (p) {
        ctx.globalAlpha = p.alpha * 0.8;
        ctx.strokeStyle = accent;
        ctx.lineWidth = Math.max(1.5, this.cellSize * 0.05 * p.alpha);
        ctx.beginPath();
        ctx.arc(point.x, point.y, half * (0.9 + p.grow * 0.9), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawDent(): void {
    const dent = this.dent;
    if (!dent || !this.effects) return;
    const now = this.frameNow;
    let depth = dentDepth(now - dent.start) * (dent.hold ? 0.6 : 1);
    if (dent.release !== null) {
      depth *= 1 - clamp01((now - dent.release) / DENT_RELEASE_MS);
    }
    if (depth <= 0.01) return;

    const p = this.cellToScreen(dent.cell);
    const r = this.cellSize * 0.44;
    const { ctx } = this;
    ctx.save();
    const gradient = ctx.createRadialGradient(p.x, p.y, r * 0.1, p.x, p.y, r);
    gradient.addColorStop(0, `rgba(0, 0, 0, ${0.5 * depth})`);
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = Math.max(1.5, this.cellSize * 0.05);
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(0, 0, 0, ${0.6 * depth})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.92, Math.PI * 0.75, Math.PI * 1.75);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.6 * depth})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.92, -Math.PI * 0.25, Math.PI * 0.75);
    ctx.stroke();
    ctx.restore();
  }

  private drawRipples(): void {
    if (!this.effects || this.appear.size === 0) return;
    const { ctx } = this;
    const now = this.frameNow;
    ctx.save();
    ctx.lineWidth = Math.max(1.5, this.cellSize * 0.04);
    for (const [key, info] of this.appear) {
      const t = (now - info.start) / RIPPLE_MS;
      if (t <= 0 || t >= 1) continue;
      const [kx, ky] = key.split(',').map(Number);
      if (kx === undefined || ky === undefined) continue;
      const p = this.cellToScreen({ x: kx, y: ky });
      ctx.globalAlpha = 0.45 * (1 - t);
      ctx.strokeStyle = info.player === 'X' ? this.theme.x : this.theme.o;
      ctx.beginPath();
      ctx.arc(p.x, p.y, this.cellSize * (0.3 + 0.6 * easeOutCubic(t)), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawWinLine(line: readonly Cell[] | null): void {
    if (!line || line.length < 2) return;
    const firstCell = line[0];
    const lastCell = line[line.length - 1];
    if (!firstCell || !lastCell) return;
    const first = this.cellToScreen(firstCell);
    const last = this.cellToScreen(lastCell);
    const { ctx } = this;

    let progress = 1;
    if (this.effects && this.winStart !== null) {
      progress = easeOutCubic((this.frameNow - this.winStart) / WIN_LINE_MS);
    }
    const endX = first.x + (last.x - first.x) * progress;
    const endY = first.y + (last.y - first.y) * progress;

    ctx.save();
    ctx.strokeStyle = this.theme.win;
    ctx.lineWidth = Math.max(3, this.cellSize * 0.11);
    ctx.lineCap = 'round';
    if (this.effects) {
      ctx.shadowColor = this.theme.win;
      ctx.shadowBlur = this.cellSize * 0.3;
    }
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.restore();
  }

  private drawConfetti(): void {
    if (!this.effects || this.winStart === null || this.particles.length === 0) return;
    const elapsed = this.frameNow - this.winStart;
    if (elapsed < WIN_LINE_MS * 0.5 || elapsed > CONFETTI_MS) return;
    const local = elapsed - WIN_LINE_MS * 0.5;
    const colors = [this.theme.x, this.theme.o, this.theme.win, this.theme.hover];
    const { ctx } = this;
    ctx.save();
    for (const particle of this.particles) {
      const state = particleAt(particle, local);
      if (state.alpha <= 0) continue;
      const screen = this.cellToScreen({ x: state.x, y: state.y });
      const size = particle.size * this.cellSize;
      ctx.globalAlpha = state.alpha;
      ctx.fillStyle = colors[particle.color % colors.length] ?? this.theme.win;
      ctx.translate(screen.x, screen.y);
      ctx.rotate(state.angle);
      ctx.fillRect(-size / 2, -size / 4, size, size / 2);
      ctx.rotate(-state.angle);
      ctx.translate(-screen.x, -screen.y);
    }
    ctx.restore();
  }

  private pointerCount(): number {
    return this.pointers.size;
  }

  private startDent(point: Point): void {
    if (!this.effects || !this.inputEnabled) return;
    if (!this.game || this.game.status !== 'playing') return;
    const cell = this.screenToCell(point);
    if (this.game.getCell(cell.x, cell.y) !== null) return;
    this.dent = { cell, start: performance.now(), hold: false, release: null };
    this.dirty = true;
  }

  private finishDent(wasTap: boolean): void {
    const dent = this.dent;
    if (!dent) return;
    const now = performance.now();
    if (wasTap && this.aimedCell && this.sameCell(this.aimedCell, dent.cell)) {
      // Первое касание на телефоне: клетка «продавлена» и ждёт подтверждения.
      dent.hold = true;
      dent.release = null;
    } else {
      dent.release = now;
    }
  }

  private finishDrag(wasDrag: boolean): void {
    if (!this.effects || !wasDrag) {
      this.velocity = { x: 0, y: 0 };
      return;
    }
    const idle = performance.now() - this.lastMoveTime;
    const speed = Math.hypot(this.velocity.x, this.velocity.y);
    if (idle > 80 || speed < INERTIA_MIN_SPEED) {
      this.velocity = { x: 0, y: 0 };
    }
  }

  private drawHints(): void {
    if (this.hints.length === 0) return;
    const { ctx, width, height, cellSize } = this;
    const accent = this.theme.accent ?? this.theme.win;
    const target = '#1F9D55'; // читается на всех трёх темах и не похож на фигуры
    const danger = this.theme.danger ?? '#E5484D';
    const pulse = this.effects ? hintPulse(this.frameNow) : 0.5;
    const radius = cellSize * (0.38 + 0.08 * pulse);
    const lineWidth = Math.max(2.5, cellSize * 0.07);
    const visible = (p: Point): boolean =>
      p.x >= -cellSize && p.x <= width + cellSize && p.y >= -cellSize && p.y <= height + cellSize;

    for (const hint of this.hints) {
      const color = hint.kind === 'threat' ? danger : accent;
      const first = hint.cells[0];
      const last = hint.cells[hint.cells.length - 1];
      if (hint.kind === 'threat' && first && last && hint.cells.length >= 2) {
        // Линия угрозы: полупрозрачная широкая полоса через все клетки.
        const a = this.cellToScreen(first);
        const b = this.cellToScreen(last);
        ctx.save();
        ctx.globalAlpha = 0.25 + 0.12 * pulse;
        ctx.strokeStyle = danger;
        ctx.lineWidth = cellSize * 0.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.restore();
      }
      for (const cell of hint.cells) {
        const point = this.cellToScreen(cell);
        if (!visible(point)) continue;
        ctx.save();
        ctx.lineWidth = lineWidth;
        if (hint.kind === 'target') {
          // Зелёная пунктирная рамка с точкой: красное кольцо было неотличимо от нолика.
          const half = cellSize * (0.4 + 0.05 * pulse);
          ctx.strokeStyle = target;
          ctx.fillStyle = target;
          ctx.globalAlpha = 0.18;
          ctx.fillRect(point.x - half, point.y - half, half * 2, half * 2);
          ctx.globalAlpha = 0.75 + 0.25 * pulse;
          ctx.setLineDash([half * 0.5, half * 0.3]);
          ctx.strokeRect(point.x - half, point.y - half, half * 2, half * 2);
          ctx.beginPath();
          ctx.arc(point.x, point.y, cellSize * 0.09, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle = color;
          ctx.globalAlpha = 0.7 + 0.3 * pulse;
          ctx.beginPath();
          ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    this.drawHintArrow(target, pulse);
  }

  /** Если ни одной целевой клетки не видно на экране — стрелка у края в сторону ближайшей. */
  private drawHintArrow(color: string, pulse: number): void {
    const { ctx, width, height, cellSize } = this;
    const targets = this.hints.filter((h) => h.kind === 'target').flatMap((h) => h.cells);
    if (targets.length === 0) return;
    const margin = 30;
    let best: { x: number; y: number; angle: number } | null = null;
    let bestDistance = Infinity;
    for (const cell of targets) {
      const point = this.cellToScreen(cell);
      const arrow = edgeArrow(point, width, height, margin, cellSize * 0.5);
      if (arrow === null) return; // хотя бы одна цель видна — стрелка не нужна
      const distance = Math.hypot(point.x - width / 2, point.y - height / 2);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = arrow;
      }
    }
    if (!best) return;
    const nudge = this.effects ? 5 * pulse : 0;
    ctx.save();
    ctx.translate(best.x, best.y);
    ctx.rotate(best.angle);
    ctx.translate(nudge, 0);
    ctx.fillStyle = color;
    ctx.strokeStyle = this.theme.background;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-10, -13);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-10, 13);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  private drawAim(): void {
    if (!this.aimedCell || !this.inputEnabled) return;
    const point = this.cellToScreen(this.aimedCell);
    const { ctx } = this;
 
    ctx.save();
    ctx.strokeStyle = this.theme.hover;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(point.x, point.y, this.cellSize * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}
