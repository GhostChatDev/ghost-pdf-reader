// How a file opens on the screen it's on, phone, tablet or desktop (the owner, 29 Nov 2026: "like Canva"). A picture or
// a landscape page opens whole; a portrait page opens filling the width, ready to read, but never above 150%.
export const MIN_ZOOM = 0.1; // a 2000 px picture must fit a phone (60% couldn't)
export const MAX_ZOOM = 2;

export function clampZoom(zoom: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom * 100) / 100));
}

export function fitZoomFor(page: { width: number; height: number }, area: { width: number; height: number }, whole: boolean): number {
  if (!(page.width > 0 && page.height > 0 && area.width > 0 && area.height > 0)) return 1;
  const toWidth = area.width / page.width;
  const toHeight = area.height / page.height;
  const fit = whole || page.width > page.height ? Math.min(toWidth, toHeight) : Math.min(toWidth, 1.5);
  return clampZoom(Math.floor(fit * 100) / 100); // rounded down: a fit never spills over by a pixel
}

// The Zoom out button and the - key (the owner, 1 Dec 2026: "when zoom out its blur"): down to the fit when the page
// fits under 60% (a big picture, a wide page), never past it, so the page is never smaller than the screen fits.
export const ZOOM_OUT_FLOOR = 0.6;
export function zoomOutFloor(fit: number): number {
  return fit > 0 ? clampZoom(Math.min(ZOOM_OUT_FLOOR, fit)) : ZOOM_OUT_FLOOR;
}
export function zoomOut(zoom: number, fit: number): number {
  const floor = zoomOutFloor(fit);
  return zoom <= floor ? zoom : Math.max(floor, clampZoom(zoom - 0.2));
}

const PICTURE = /\.(png|jpe?g|gif|webp|bmp|avif)$/i;
export const isPicture = (file: { name?: string; type?: string } | undefined) => Boolean(file && (file.type?.startsWith('image/') || PICTURE.test(file.name ?? '')));
