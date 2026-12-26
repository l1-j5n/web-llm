import Phaser from "phaser";
import { Sfx } from "../audio";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Size {
  w: number;
  h: number;
}
interface PartDef {
  id: string;
  file: string;
  area: number;
  src: Rect;
  size: Size;
}
interface Manifest {
  source: string;
  image: Size;
  parts: PartDef[];
}

interface PartRuntime {
  def: PartDef;
  sprite: Phaser.GameObjects.Image;
  ghost: Phaser.GameObjects.Image;
  targetX: number;
  targetY: number;
  displayScale: number;
  trayX: number;
  trayY: number;
  trayScale: number;
  placed: boolean;
}

const DESIGN_W = 1280;
const BOARD_X = 28;
const BOARD_Y = 76;
const BOARD_H = 600;
const GAP = 24;
const TRAY_COLS = 3;
const TRAY_ROWS = 5;
const GHOST_ALPHA = 0.13;

export class AssemblyScene extends Phaser.Scene {
  private manifest!: Manifest;
  private sfx = new Sfx();
  private parts: PartRuntime[] = [];
  private placed = 0;
  private startMs = 0;
  private elapsed = 0;
  private running = false;
  private lastHud = 0;
  private boardW = 0;
  private boardScale = 1;

  constructor() {
    super("Assembly");
  }

  init(data: { manifest: Manifest }): void {
    this.manifest = data.manifest;
  }

  create(): void {
    const src = this.manifest.image;
    this.boardScale = BOARD_H / src.h;
    this.boardW = src.w * this.boardScale;

    this.parts = [];
    this.placed = 0;
    this.elapsed = 0;
    this.running = true;
    this.startMs = this.time.now;
    this.lastHud = 0;

    this.drawPannels();
    this.buildParts();
    this.setupInput();

    this.publishHud();

    const restart = () => this.scene.restart({ manifest: this.manifest });
    window.addEventListener("game:restart", restart);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("game:restart", restart);
    });
  }

  private trayLeft(): number {
    return BOARD_X + this.boardW + GAP;
  }

  private drawPannels(): void {
    const g = this.add.graphics();

    // Blueprint board
    g.fillStyle(0xf0ebe1, 1);
    g.fillRoundedRect(BOARD_X, BOARD_Y, this.boardW, BOARD_H, 12);
    g.lineStyle(2, 0xcbbfa8, 1);
    g.strokeRoundedRect(BOARD_X, BOARD_Y, this.boardW, BOARD_H, 12);

    // Parts tray
    const trayW = DESIGN_W - GAP - this.trayLeft();
    g.fillStyle(0xf0ebe1, 1);
    g.fillRoundedRect(this.trayLeft(), BOARD_Y, trayW, BOARD_H, 12);
    g.lineStyle(2, 0xcbbfa8, 1);
    g.strokeRoundedRect(this.trayLeft(), BOARD_Y, trayW, BOARD_H, 12);

    // Faint slot outlines = where each part belongs
    g.lineStyle(1.5, 0xb7a98d, 0.5);
    for (const p of this.manifest.parts) {
      const w = p.src.w * this.boardScale;
      const h = p.src.h * this.boardScale;
      const cx = BOARD_X + (p.src.x + p.src.w / 2) * this.boardScale;
      const cy = BOARD_Y + (p.src.y + p.src.h / 2) * this.boardScale;
      g.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, 6);
    }
  }

  private buildParts(): void {
    const trayLeft = this.trayLeft();
    const trayW = DESIGN_W - GAP - trayLeft;
    const cellW = trayW / TRAY_COLS;
    const cellH = BOARD_H / TRAY_ROWS;
    const pad = 14;

    // Shuffle the tray so parts are not laid out in blueprint order.
    const order = Phaser.Utils.Array.Shuffle(
      this.manifest.parts.map((_, i) => i)
    );

    order.forEach((defIndex, slot) => {
      const def = this.manifest.parts[defIndex];
      const cx = BOARD_X + (def.src.x + def.src.w / 2) * this.boardScale;
      const cy = BOARD_Y + (def.src.y + def.src.h / 2) * this.boardScale;
      const displayScale = this.boardScale * (def.src.w / def.size.w);

      const ghost = this.add
        .image(cx, cy, def.id)
        .setScale(displayScale)
        .setAlpha(GHOST_ALPHA)
        .setTint(0x1b1b1b);

      const col = slot % TRAY_COLS;
      const row = Math.floor(slot / TRAY_COLS);
      const trayX = trayLeft + (col + 0.5) * cellW;
      const trayY = BOARD_Y + (row + 0.5) * cellH;
      const trayScale = Math.min(
        (cellW - pad) / def.size.w,
        (cellH - pad) / def.size.h,
        0.6
      );

      const sprite = this.add
        .image(trayX, trayY, def.id)
        .setScale(trayScale)
        .setInteractive({ draggable: true, useHandCursor: true });

      this.parts.push({
        def,
        sprite,
        ghost,
        targetX: cx,
        targetY: cy,
        displayScale,
        trayX,
        trayY,
        trayScale,
        placed: false,
      });
    });
  }

  private setupInput(): void {
    this.input.on(
      Phaser.Input.Events.DRAG_START,
      (_p: Phaser.Input.Pointer, obj: Phaser.GameObjects.GameObject) =>
        this.onDragStart(obj)
    );
    this.input.on(
      Phaser.Input.Events.DRAG,
      (
        _p: Phaser.Input.Pointer,
        obj: Phaser.GameObjects.GameObject,
        dragX: number,
        dragY: number
      ) => this.onDrag(obj, dragX, dragY)
    );
    this.input.on(
      Phaser.Input.Events.DRAG_END,
      (_p: Phaser.Input.Pointer, obj: Phaser.GameObjects.GameObject) =>
        this.onDragEnd(obj)
    );
  }

  private findBySprite(obj: Phaser.GameObjects.GameObject): PartRuntime | undefined {
    return this.parts.find((p) => p.sprite === obj);
  }

  private onDragStart(obj: Phaser.GameObjects.GameObject): void {
    const rt = this.findBySprite(obj);
    if (!rt || rt.placed || !this.running) return;
    this.children.bringToTop(rt.sprite);
    rt.ghost.setAlpha(0.26);
    this.tweens.add({
      targets: rt.sprite,
      scale: rt.displayScale,
      duration: 130,
      ease: "Quad.easeOut",
    });
  }

  private onDrag(
    obj: Phaser.GameObjects.GameObject,
    dragX: number,
    dragY: number
  ): void {
    const rt = this.findBySprite(obj);
    if (!rt || rt.placed || !this.running) return;
    rt.sprite.setPosition(dragX, dragY);
  }

  private onDragEnd(obj: Phaser.GameObjects.GameObject): void {
    const rt = this.findBySprite(obj);
    if (!rt || rt.placed || !this.running) return;

    const dist = Phaser.Math.Distance.Between(
      rt.sprite.x,
      rt.sprite.y,
      rt.targetX,
      rt.targetY
    );
    const targetW = rt.def.src.w * this.boardScale;
    const targetH = rt.def.src.h * this.boardScale;
    const threshold = 0.42 * Math.max(targetW, targetH) + 36;

    if (dist <= threshold) this.snap(rt);
    else this.returnToTray(rt);
  }

  private snap(rt: PartRuntime): void {
    rt.placed = true;
    rt.ghost.setVisible(false);
    this.sfx.snap();

    this.tweens.add({
      targets: rt.sprite,
      x: rt.targetX,
      y: rt.targetY,
      scale: rt.displayScale,
      duration: 150,
      ease: "Back.easeOut",
      onComplete: () => {
        rt.sprite.setPosition(rt.targetX, rt.targetY).setScale(rt.displayScale);
        this.tweens.add({
          targets: rt.sprite,
          scale: rt.displayScale * 1.06,
          duration: 80,
          yoyo: true,
          ease: "Quad.easeOut",
        });
      },
    });

    this.placed += 1;
    this.publishHud();

    if (this.placed >= this.parts.length) this.win();
  }

  private returnToTray(rt: PartRuntime): void {
    rt.ghost.setAlpha(GHOST_ALPHA);
    this.sfx.wrong();
    this.cameras.main.shake(80, 0.0018);
    this.tweens.add({
      targets: rt.sprite,
      x: rt.trayX,
      y: rt.trayY,
      scale: rt.trayScale,
      duration: 240,
      ease: "Quad.easeOut",
    });
  }

  private win(): void {
    this.running = false;
    this.sfx.win();
    this.cameras.main.flash(220, 240, 225, 190);
    window.dispatchEvent(
      new CustomEvent("hud:win", {
        detail: { elapsed: this.elapsed, total: this.parts.length },
      })
    );
  }

  private publishHud(): void {
    window.dispatchEvent(
      new CustomEvent("hud:update", {
        detail: {
          placed: this.placed,
          total: this.parts.length,
          elapsed: this.elapsed,
        },
      })
    );
  }

  update(): void {
    if (!this.running) return;
    this.elapsed = (this.time.now - this.startMs) / 1000;
    if (this.time.now - this.lastHud > 100) {
      this.lastHud = this.time.now;
      this.publishHud();
    }
  }
}
