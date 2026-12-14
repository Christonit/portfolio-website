import type { Ref } from "vue";

interface PinchZoomOptions {
  /** CSS selector of the child that is scaled; the container catches touches. */
  target: string;
  max?: number;
  /** Scale a double tap zooms to. */
  doubleTapScale?: number;
}

/**
 * Pinch to zoom, drag to pan while zoomed, double tap to toggle. Touch events
 * rather than pointer events: with `touch-action: pan-y` the page still
 * scrolls vertically on one finger, while the two-finger gesture stays
 * cancelable here instead of zooming the whole page. Zoom and pan are applied
 * as a transform on the target, so layout and video playback are untouched.
 */
export function usePinchZoom(
  container: Ref<HTMLElement | null>,
  { target, max = 5, doubleTapScale = 2.5 }: PinchZoomOptions,
) {
  let scale = 1;
  let tx = 0;
  let ty = 0;

  let startDist = 0;
  let startScale = 1;
  let startMid = { x: 0, y: 0 };
  let startT = { x: 0, y: 0 };
  let panStart: { x: number; y: number } | null = null;
  let lastTap = 0;

  const el = () =>
    container.value?.querySelector<HTMLElement>(target) ?? null;

  function apply(animate = false) {
    const node = el();
    if (!node) return;
    node.style.transformOrigin = "center center";
    node.style.transition = animate ? "transform 180ms ease-out" : "none";
    node.style.transform =
      scale === 1 && tx === 0 && ty === 0
        ? ""
        : `translate(${tx}px, ${ty}px) scale(${scale})`;
    node.style.willChange = scale === 1 ? "" : "transform";
  }

  function clampPan() {
    const box = container.value?.getBoundingClientRect();
    const node = el();
    if (!box || !node) return;
    const maxX = Math.max(0, (node.offsetWidth * scale - box.width) / 2);
    const maxY = Math.max(0, (node.offsetHeight * scale - box.height) / 2);
    tx = Math.min(maxX, Math.max(-maxX, tx));
    ty = Math.min(maxY, Math.max(-maxY, ty));
    if (scale === 1) {
      tx = 0;
      ty = 0;
    }
  }

  function reset(animate = false) {
    scale = 1;
    tx = 0;
    ty = 0;
    panStart = null;
    apply(animate);
  }

  const dist = (a: Touch, b: Touch) =>
    Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  const mid = (a: Touch, b: Touch) => ({
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
  });

  function center() {
    const box = container.value!.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }

  function onTouchStart(event: TouchEvent) {
    if (event.touches.length === 2) {
      const [a, b] = [event.touches[0], event.touches[1]];
      startDist = dist(a, b) || 1;
      startScale = scale;
      startMid = mid(a, b);
      startT = { x: tx, y: ty };
      panStart = null;
    } else if (event.touches.length === 1) {
      const t = event.touches[0];
      const now = Date.now();
      if (now - lastTap < 300 && container.value) {
        // Double tap: toggle, zooming about the tapped point.
        event.preventDefault();
        const c = center();
        if (scale > 1.05) {
          reset(true);
        } else {
          scale = doubleTapScale;
          tx = -(t.clientX - c.x) * (scale - 1);
          ty = -(t.clientY - c.y) * (scale - 1);
          clampPan();
          apply(true);
        }
        lastTap = 0;
        return;
      }
      lastTap = now;
      if (scale > 1) panStart = { x: t.clientX - tx, y: t.clientY - ty };
    }
  }

  function onTouchMove(event: TouchEvent) {
    if (event.touches.length === 2) {
      event.preventDefault();
      const [a, b] = [event.touches[0], event.touches[1]];
      const c = center();
      const next = Math.min(
        max,
        Math.max(1, (startScale * dist(a, b)) / startDist),
      );
      const m = mid(a, b);
      // Keep the content point that started under the fingers under them.
      const cx = (startMid.x - c.x - startT.x) / startScale;
      const cy = (startMid.y - c.y - startT.y) / startScale;
      scale = next;
      tx = m.x - c.x - next * cx;
      ty = m.y - c.y - next * cy;
      clampPan();
      apply();
    } else if (event.touches.length === 1 && panStart && scale > 1) {
      event.preventDefault();
      tx = event.touches[0].clientX - panStart.x;
      ty = event.touches[0].clientY - panStart.y;
      clampPan();
      apply();
    }
  }

  function onTouchEnd(event: TouchEvent) {
    if (scale < 1.02) reset(true);
    if (event.touches.length === 1 && scale > 1) {
      const t = event.touches[0];
      panStart = { x: t.clientX - tx, y: t.clientY - ty };
    } else if (event.touches.length === 0) {
      panStart = null;
    }
  }

  let bound: HTMLElement | null = null;
  function bind(node: HTMLElement | null) {
    if (bound) {
      bound.removeEventListener("touchstart", onTouchStart);
      bound.removeEventListener("touchmove", onTouchMove);
      bound.removeEventListener("touchend", onTouchEnd);
      bound.removeEventListener("touchcancel", onTouchEnd);
    }
    bound = node;
    if (!node) return;
    node.addEventListener("touchstart", onTouchStart, { passive: false });
    node.addEventListener("touchmove", onTouchMove, { passive: false });
    node.addEventListener("touchend", onTouchEnd);
    node.addEventListener("touchcancel", onTouchEnd);
  }

  onMounted(() => bind(container.value));
  watch(container, bind);
  onBeforeUnmount(() => bind(null));

  return { reset };
}
