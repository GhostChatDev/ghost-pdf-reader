// Share an open file: the phone's share sheet where it can share files, otherwise a download. Closing the share sheet
// is quiet (nothing is downloaded); a share that fails falls back to the download. No imports: tests load it directly.

type ShareNav = { canShare?: (data: ShareData) => boolean; share?: (data: ShareData) => Promise<void> };

export async function shareOrDownload(file: File, nav: ShareNav | undefined, download: (file: File) => void): Promise<'shared' | 'cancelled' | 'downloaded'> {
  try {
    if (nav?.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file] });
      return 'shared';
    }
  } catch (error) {
    if ((error as { name?: string })?.name === 'AbortError') return 'cancelled';
  }
  download(file);
  return 'downloaded';
}
