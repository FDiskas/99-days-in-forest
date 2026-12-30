const TICK_MILLISECONDS = 50;
/**
 * Browsers stop the drawing loop of a hidden tab and slow its timers down. A worker
 * keeps the pace, so that a shared game goes on while its host looks elsewhere.
 */
export class BackgroundTicker {
  private worker: Worker | null = null;
  constructor(private readonly tick: () => void) {}
  start() {
    if (this.worker) return;
    const source = `setInterval(() => postMessage(0), ${TICK_MILLISECONDS})`;
    const url = URL.createObjectURL(
      new Blob([source], { type: "text/javascript" }),
    );
    this.worker = new Worker(url);
    URL.revokeObjectURL(url);
    this.worker.onmessage = this.tick;
  }
  stop() {
    this.worker?.terminate();
    this.worker = null;
  }
}
