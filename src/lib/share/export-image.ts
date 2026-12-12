import type { NoteInfo } from '@/lib/types';

export function formatNote({ note, octave }: NoteInfo): string {
  return escapeHtml(note.replace('#', '♯')) + octave;
}

export function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function renderPNG(element: HTMLElement, scale = 2): Promise<Blob> {
  const html2canvas = (await import('html2canvas')).default;
  await element.ownerDocument.fonts?.ready;
  const canvas = await html2canvas(element, {
    scale,
    backgroundColor: '#050c15',
    useCORS: true,
    logging: false,
  });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob?.size) throw new Error('Could not create the PNG image.');
  return blob;
}

export async function savePNG(
  blob: Blob,
  filename: string,
  title: string,
  forceDownload = false,
  target: Window = window,
): Promise<void> {
  const { navigator, document } = target;
  if (!forceDownload && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      const data = { files: [file], title };
      if (navigator.canShare(data)) {
        await navigator.share(data);
        return;
      }
    } catch (error) {
      // Cancelling a native share is an intentional dismissal, including in the report window.
      if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError')
        return;
      // Other share failures (e.g. expired activation) can still use a normal download.
    }
  }

  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    // Give the browser time to start reading the URL after the click.
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

export async function exportCard(
  html: string,
  filename: string,
  title: string,
  forceDownload = false,
): Promise<void> {
  const container = document.createElement('div');
  container.style.cssText = 'position:fixed;left:-9999px;top:0;pointer-events:none;';
  container.setAttribute('aria-hidden', 'true');
  container.innerHTML = html;
  document.body.appendChild(container);

  let blob: Blob;
  try {
    blob = await renderPNG(container.firstElementChild as HTMLElement, 1);
  } finally {
    container.remove();
  }
  await savePNG(blob, filename, title, forceDownload);
}
