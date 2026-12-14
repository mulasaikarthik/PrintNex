export type FileKind = 'pdf' | 'jpeg' | 'png';

export const FILE_KIND_LABEL: Record<FileKind, string> = {
  pdf: 'PDF',
  jpeg: 'JPEG image',
  png: 'PNG image'
};

export const FILE_KIND_MIME: Record<FileKind, string> = {
  pdf: 'application/pdf',
  jpeg: 'image/jpeg',
  png: 'image/png'
};

export const ACCEPTED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png'] as const;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Detects the file type from its leading bytes. The file extension is never
 * trusted on its own. Returns null for anything that is not PDF, JPEG or PNG.
 */
export function detectFileKind(bytes: Uint8Array): FileKind | null {
  if (bytes.length >= 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  // PDF header may be preceded by a little junk; the spec allows it within the first 1024 bytes.
  const limit = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return 'pdf';
    }
  }
  return null;
}

/** Lower-cased extension without the dot, or '' when there is none. */
export function fileExtension(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

/** True when the extension is consistent with the detected content type. */
export function extensionMatchesKind(name: string, kind: FileKind): boolean {
  const ext = fileExtension(name);
  if (kind === 'pdf') return ext === 'pdf';
  if (kind === 'jpeg') return ext === 'jpg' || ext === 'jpeg';
  return ext === 'png';
}
