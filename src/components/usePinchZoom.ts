import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { MAX_ZOOM, MIN_ZOOM } from '../lib/fit';
import { anchorDelta, distance, heldScale, midpoint, pinchEnd, wheelScale, type Point } from '../lib/pinch';

// The box that scrolls the page across or down: the nearest one that has room to scroll, else the window. (The page's
// own box grows with the page; a wide page scrolls across in .pdf-page-wrap, and down in the reader or the window.)
function scroller(from: Element, axis: 'x' | 'y'): Element {
  for (let el = from.parentElement; el; el = el.parentElement) {
    const s = getComputedStyle(el);
    const overflow = axis === 'x' ? s.overflowX : s.overflowY;
    const room = axis === 'x' ? el.scrollWidth > el.clientWidth : el.scrollHeight > el.clientHeight;
    if ((overflow === 'auto' || overflow === 'scroll') && room) return el;
  }
  return document.scrollingElement || document.documentElement;
}
export const scrollPageBy = (from: Element, dx: number, dy: number) => {
  scroller(from, "x").scrollLeft += dx;
  scroller(from, "y").scrollTop += dy;
};

type Live = { startDist: number; startMid: Point; mid: Point; scale: number; at: number; fraction: Point; byWheel: boolean };
// Settings (lib/settings.ts): pinchZoom off, nothing zooms by pinching (the + and − buttons still do); twoFingerMove off,
// two fingers leave the page alone while a drawing tool is picked, so they can draw instead.
type Opts = { zoom: number; size: { width: number; height: number }; onZoom: (zoom: number) => void; onFit: () => void; whole?: boolean; pinchZoom?: boolean; twoFingerMove?: boolean; drawing?: boolean };

// Procreate-style zoom on one page (lib/pinch.ts has the numbers). Two fingers, a trackpad pinch (ctrl + wheel) or
// Safari's gesture events scale the page, its text and its drawing live, as one picture, around the fingers and moving
// with them; on letting go the page is drawn sharp at the new zoom and scrolled so the spot that was under the fingers
// is under them again. A quick pinch in fits the page to the screen. One finger still scrolls (and draws, with a pen
// tool): only a second finger makes it a pinch, so the browser never zooms the whole app instead.
export function usePinchZoom(stageRef: RefObject<HTMLDivElement | null>, canvasRef: RefObject<HTMLCanvasElement | null>, opts: Opts) {
  const o = useRef(opts);
  o.current = opts;
  const pending = useRef<{ fraction: Point; target: Point } | null>(null);

  // The sharp redraw arrived (a new page size): drop the live picture and scroll the spot back under the fingers.
  useLayoutEffect(() => {
    const stage = stageRef.current, canvas = canvasRef.current, p = pending.current;
    if (!stage || !canvas || !p) return;
    pending.current = null;
    stage.style.transform = '';
    stage.style.willChange = '';
    const { dx, dy } = anchorDelta({ fraction: p.fraction, target: p.target, page: canvas.getBoundingClientRect() });
    scrollPageBy(stage, dx, dy);
  }, [opts.size.width, opts.size.height, stageRef, canvasRef]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // One page on screen: the whole reading area listens (two fingers on the empty space around a picture zoom it too).
    const surface: HTMLElement = (o.current.whole ? (stage.closest(".pdf-layout") as HTMLElement | null) : null) ?? stage;
    let live: Live | null = null;
    let wheelTimer = 0;
    let gestures = false; // Safari sends gesture events; then its ctrl + wheel events are left alone

    const begin = (mid: Point, dist: number, byWheel: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = canvas.getBoundingClientRect();
      const st = stage.getBoundingClientRect();
      live = { startDist: dist, startMid: mid, mid, scale: 1, at: performance.now(), byWheel, fraction: { x: (mid.x - box.left) / (box.width || 1), y: (mid.y - box.top) / (box.height || 1) } };
      stage.style.transformOrigin = `${mid.x - st.left}px ${mid.y - st.top}px`;
      stage.style.willChange = 'transform';
    };
    const show = (rawScale: number, mid: Point) => {
      if (!live) return;
      live.scale = heldScale(o.current.zoom, rawScale, MIN_ZOOM, MAX_ZOOM);
      live.mid = mid;
      stage.style.transform = `translate(${mid.x - live.startMid.x}px, ${mid.y - live.startMid.y}px) scale(${live.scale})`;
    };
    const end = () => {
      if (!live) return;
      const g = live;
      live = null;
      const done = pinchEnd({ zoom: o.current.zoom, scale: g.scale, ms: g.byWheel ? 10_000 : performance.now() - g.at, min: MIN_ZOOM, max: MAX_ZOOM });
      const clear = () => { stage.style.transform = ''; stage.style.willChange = ''; };
      if (done.fit) { clear(); o.current.onFit(); return; }
      if (done.zoom === o.current.zoom) { clear(); scrollPageBy(stage, g.startMid.x - g.mid.x, g.startMid.y - g.mid.y); return; } // two fingers only moved
      pending.current = { fraction: g.fraction, target: g.mid };
      o.current.onZoom(done.zoom);
      window.setTimeout(() => { if (pending.current) { pending.current = null; clear(); } }, 2500); // the redraw never came
    };

    const two = (e: TouchEvent): [Point, Point] | null => {
      const t = e.targetTouches.length >= 2 ? e.targetTouches : e.touches;
      return t.length >= 2 ? [{ x: t[0].clientX, y: t[0].clientY }, { x: t[1].clientX, y: t[1].clientY }] : null;
    };
    const touchStart = (e: TouchEvent) => {
      const p = two(e);
      if (!p) return;
      e.preventDefault(); // no browser zoom of the whole app, no text selection
      const { pinchZoom = true, twoFingerMove = true, drawing = false } = o.current;
      if (!pinchZoom || (drawing && !twoFingerMove)) return;
      begin(midpoint(p[0], p[1]), Math.max(1, distance(p[0], p[1])), false);
    };
    const touchMove = (e: TouchEvent) => {
      const p = two(e);
      if (!live || !p) return;
      e.preventDefault();
      show(distance(p[0], p[1]) / live.startDist, midpoint(p[0], p[1]));
    };
    const touchEnd = (e: TouchEvent) => { if (live && !live.byWheel && e.touches.length < 2) end(); };
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault(); // the page zooms, not the browser
      e.stopPropagation();
      if (gestures || o.current.pinchZoom === false) return;
      const at = { x: e.clientX, y: e.clientY };
      if (!live) begin(at, 1, true);
      if (live) show(live.scale * wheelScale(e.deltaY), live.startMid);
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(end, 180);
    };
    type Gesture = Event & { scale: number; clientX: number; clientY: number };
    const gestureStart = (e: Event) => { gestures = true; e.preventDefault(); if (o.current.pinchZoom === false) return; const g = e as Gesture; begin({ x: g.clientX, y: g.clientY }, 1, false); };
    const gestureChange = (e: Event) => { e.preventDefault(); if (live) show((e as Gesture).scale, live.startMid); };
    const gestureEnd = (e: Event) => { e.preventDefault(); end(); };

    surface.addEventListener('touchstart', touchStart, { passive: false });
    surface.addEventListener('touchmove', touchMove, { passive: false });
    surface.addEventListener('touchend', touchEnd);
    surface.addEventListener('touchcancel', touchEnd);
    surface.addEventListener('wheel', wheel, { passive: false });
    surface.addEventListener('gesturestart', gestureStart);
    surface.addEventListener('gesturechange', gestureChange);
    surface.addEventListener('gestureend', gestureEnd);
    return () => {
      window.clearTimeout(wheelTimer);
      surface.removeEventListener('touchstart', touchStart);
      surface.removeEventListener('touchmove', touchMove);
      surface.removeEventListener('touchend', touchEnd);
      surface.removeEventListener('touchcancel', touchEnd);
      surface.removeEventListener('wheel', wheel);
      surface.removeEventListener('gesturestart', gestureStart);
      surface.removeEventListener('gesturechange', gestureChange);
      surface.removeEventListener('gestureend', gestureEnd);
    };
  }, [stageRef, canvasRef]);
}
