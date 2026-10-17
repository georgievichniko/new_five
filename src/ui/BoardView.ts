// src/ui/BoardView.ts
import type { Cell, GameView, Move } from '../core/types';
import { lightTheme, type Theme } from './Theme';
 
export interface BoardViewHandlers {
  onCellConfirm(cell: Cell): void;
}
 
export interface BoardViewOptions {
  /** true: на сенсорном экране нужен второй тап по той же клетке. */
  confirmTap?: boolean;
  theme?: Theme;
  minCellSize?: number;
  maxCellSize?: number;
}
 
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
 
  setGame(view: GameView): void {
    this.assertAlive();
    this.game = view;
    this.aimedCell = null;
    this.pendingTap = null;
    this.dirty = true;
    this.render();
  }
 
  render(): void {
    if (this.destroyed || !this.dirty) return;
    this.dirty = false;
 
    const { ctx, width, height, dpr } = this;
    if (width <= 0 || height <= 0) return;
 
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = this.theme.background;
    ctx.fillRect(0, 0, width, height);
 
    this.drawGrid();
 
    if (this.game) {
      this.drawMoves(this.game.moves());
      this.drawLastMove(this.game.lastMove);
      this.drawWinLine(this.game.winLine);
    }
    this.drawAim();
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
 
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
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
    } else {
      this.gestureMoved = true;
      this.pendingTap = null;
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
    }
 
    pointer.x = point.x;
    pointer.y = point.y;
 
    if (this.pointers.size >= 2) {
      this.updatePinch();
    } else if (this.pointers.size === 1 && this.dragLast) {
      this.offsetX += point.x - this.dragLast.x;
      this.offsetY += point.y - this.dragLast.y;
      this.dragLast = point;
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
    if (this.pointers.size === 0) this.gestureMoved = false;
 
    this.dirty = true;
    this.render();
  }
 
  private handlePointerCancel(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
    this.pendingTap = null;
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
    for (const move of moves) {
      const point = this.cellToScreen(move);
      if (
        point.x + radius < 0 ||
        point.x - radius > this.width ||
        point.y + radius < 0 ||
        point.y - radius > this.height
      ) continue;
      this.drawStone(move.player, point.x, point.y, radius);
    }
  }
 
  private drawStone(
    player: 'X' | 'O',
    x: number,
    y: number,
    radius: number,
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = player === 'X' ? this.theme.x : this.theme.o;
    ctx.lineWidth = Math.max(2, this.cellSize * 0.075);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
 
    if (player === 'X') {
      ctx.beginPath();
      ctx.moveTo(x - radius, y - radius);
      ctx.lineTo(x + radius, y + radius);
      ctx.moveTo(x + radius, y - radius);
      ctx.lineTo(x - radius, y + radius);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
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
    ctx.save();
    ctx.fillStyle = this.theme.last;
    ctx.beginPath();
    ctx.arc(point.x, point.y, this.cellSize * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    this.drawStone(move.player, point.x, point.y, this.cellSize * 0.34);
  }
 
  private drawWinLine(line: readonly Cell[] | null): void {
    if (!line || line.length < 2) return;
    const firstCell = line[0];
    const lastCell = line[line.length - 1];
    if (!firstCell || !lastCell) return;
    const first = this.cellToScreen(firstCell);
    const last = this.cellToScreen(lastCell);
    const { ctx } = this;
 
    ctx.save();
    ctx.strokeStyle = this.theme.win;
    ctx.lineWidth = Math.max(3, this.cellSize * 0.11);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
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


