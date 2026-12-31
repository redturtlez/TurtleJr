/** Scrolls to a result panel, without animation for people who prefer less motion. */
export function jumpTo(id: string): void {
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
}
