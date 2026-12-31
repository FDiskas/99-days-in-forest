/**
 * Tells whether the player uses fingers. A laptop can have a mouse and a touch screen,
 * so the last used of both decides. A keyboard says nothing: a phone types names with one.
 */
export class TouchMode {
  isActive = matchMedia("(hover: none) and (pointer: coarse)").matches;
  private readonly portrait = matchMedia("(orientation: portrait)");
  constructor(onChange: () => void) {
    this.show();
    window.addEventListener(
      "pointerdown",
      ({ pointerType }) => {
        const isTouch = pointerType === "touch";
        if (isTouch === this.isActive) return;
        this.isActive = isTouch;
        this.show();
        onChange();
      },
      { capture: true },
    );
    this.portrait.addEventListener("change", onChange);
  }
  /** The controls need the width of the screen, so a phone must lie on its side. */
  get mustTurnDevice() {
    return this.isActive && this.portrait.matches;
  }
  private show() {
    document.documentElement.classList.toggle("touch", this.isActive);
  }
}
