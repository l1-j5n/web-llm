import Phaser from "phaser";

/**
 * Loads the parts manifest, then dynamically queues every part sprite it lists,
 * and finally hands the parsed manifest to the assembly scene.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  preload(): void {
    this.load.json("manifest", "assets/parts/manifest.json");
  }

  create(): void {
    const manifest = this.cache.json.get("manifest");
    manifest.parts.forEach((p: { id: string; file: string }) => {
      this.load.image(p.id, `assets/parts/${p.file}`);
    });
    this.load.once(Phaser.Loader.Events.COMPLETE, () => {
      this.scene.start("Assembly", { manifest });
    });
    this.load.start();
  }
}
