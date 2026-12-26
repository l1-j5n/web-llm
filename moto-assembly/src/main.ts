import Phaser from "phaser";
import "./style.css";
import { BootScene } from "./scenes/BootScene";
import { AssemblyScene } from "./scenes/AssemblyScene";

const barFill = document.getElementById("bar-fill") as HTMLDivElement;
const countEl = document.getElementById("hud-count") as HTMLSpanElement;
const timerEl = document.getElementById("hud-timer") as HTMLSpanElement;
const winOverlay = document.getElementById("win-overlay") as HTMLDivElement;
const winCount = document.getElementById("win-count") as HTMLSpanElement;
const winTime = document.getElementById("win-time") as HTMLSpanElement;
const restartBtn = document.getElementById("hud-restart") as HTMLButtonElement;
const againBtn = document.getElementById("win-again") as HTMLButtonElement;
const hintEl = document.getElementById("hud-hint") as HTMLDivElement;

const fmt = (seconds: number): string => {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

let hinted = false;

window.addEventListener("hud:update", (event) => {
  const { placed, total, elapsed } = (
    event as CustomEvent<{ placed: number; total: number; elapsed: number }>
  ).detail;
  countEl.textContent = `${placed} / ${total}`;
  timerEl.textContent = fmt(elapsed);
  barFill.style.width = total ? `${(placed / total) * 100}%` : "0%";
  if (placed > 0 && !hinted) {
    hinted = true;
    hintEl.classList.add("gone");
  }
});

window.addEventListener("hud:win", (event) => {
  const { elapsed, total } = (
    event as CustomEvent<{ elapsed: number; total: number }>
  ).detail;
  winCount.textContent = `${total} 个零件`;
  winTime.textContent = fmt(elapsed);
  winOverlay.hidden = false;
});

const restart = (): void => {
  winOverlay.hidden = true;
  hinted = false;
  hintEl.classList.remove("gone");
  window.dispatchEvent(new Event("game:restart"));
};

restartBtn.addEventListener("click", restart);
againBtn.addEventListener("click", restart);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: 1280,
  height: 720,
  backgroundColor: "#201e1a",
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [BootScene, AssemblyScene],
});

// Dev handle for automated playtests / debugging in the browser console.
(window as unknown as { game?: Phaser.Game }).game = game;
