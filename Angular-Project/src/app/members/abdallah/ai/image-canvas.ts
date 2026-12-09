import type { EnhanceIo } from './image-enhancer';

/** The browser side of the image enhancer: lighting through a canvas filter and temporary links. Used by Manage Products; tests use a fake. */
export const browserEnhanceIo: EnhanceIo = {
  async adjust(file: Blob, percent: number): Promise<Blob> {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d')!;
    context.filter = `brightness(${percent}%) contrast(104%)`;
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The photo could not be adjusted.'))), 'image/jpeg', 0.95));
  },
  url: (blob: Blob): string => URL.createObjectURL(blob),
};
