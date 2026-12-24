/**
 * Save a DOM node as a PNG.
 *
 * Rendered from the live page, so the image carries whatever the reader is
 * looking at — current theme, current date range. Chrome (the export control
 * itself, tooltips) is marked `data-export-hide` and dropped.
 */

/** Breathing room around the card, so it does not read as a screenshot crop. */
const PAD = 28;

export async function exportNodeToPng(
  node: HTMLElement,
  filename: string,
  /** A picture that already has its own margins, saved at exactly this size ×2. */
  exact?: { width: number; height: number },
): Promise<void> {
  const { domToPng } = await import("modern-screenshot");

  const surface = getComputedStyle(document.body).backgroundColor;
  const width = exact?.width ?? Math.ceil(node.getBoundingClientRect().width);
  const height = exact?.height ?? node.getBoundingClientRect().height;

  // Capture a padded *clone* rather than padding the live node: injecting
  // padding into the real element changes its content box, which pushes the
  // right-hand value column and the last row outside the captured area.
  // Letting the browser lay the clone out inside a wrapper avoids guessing.
  const wrapper = document.createElement("div");
  wrapper.style.cssText = [
    "position:fixed",
    "left:-100000px",
    "top:0",
    `width:${width}px`,
    `padding:${exact === undefined ? PAD : 0}px`,
    "box-sizing:content-box",
    `background:${surface}`,
  ].join(";");

  const clone = node.cloneNode(true) as HTMLElement;
  clone.style.width = `${width}px`;
  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  // A clone starts scrolled to the left; the picture should show what is on screen.
  const scrolled = node.querySelectorAll("[data-scroll-viewport]");
  clone.querySelectorAll("[data-scroll-viewport]").forEach((box, i) => (box.scrollLeft = scrolled[i].scrollLeft));

  try {
    // A whole report is ~10 000 px tall; at 2× that is past what browsers will
    // rasterise in one canvas, so tall captures drop to 1×.
    const scale = height > 4_000 ? 1 : 2;
    const dataUrl = await domToPng(wrapper, {
      scale,
      backgroundColor: surface,
      features: { restoreScrollPosition: true },
      filter: (element) =>
        !(element instanceof HTMLElement && element.dataset.exportHide === "true"),
    });

    const link = document.createElement("a");
    link.download = `${filename.replace(/[/\\?%*:|"<>]/g, "-").slice(0, 80)}.png`;
    link.href = dataUrl;
    link.click();
  } finally {
    wrapper.remove();
  }
}
