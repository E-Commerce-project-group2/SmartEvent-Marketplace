import { prepareImage } from '../ai/utils/media';
import { MAX_IMAGE_DATA_LENGTH, isAcceptableImageFile } from './registration.models';

/**
 * Pictures chosen from the computer at registration (profile picture, logo, cover, product photos). MockAPI stores text only, so the file
 * is shrunk in the browser (JPEG, no metadata such as location) and kept in the same text field as a data address
 * ("data:image/jpeg;base64,..."). That address is saved with the account and shown like any image link.
 */
/** licence: the trade licence picture, larger so the admin can read it. */
export const IMAGE_MAX_SIDE = { avatar: 320, logo: 320, cover: 800, gallery: 480, licence: 900 } as const;
export type UploadKind = keyof typeof IMAGE_MAX_SIDE;

export async function imageFileToDataUrl(file: File, kind: UploadKind): Promise<string> {
  if (!isAcceptableImageFile(file)) throw new Error('Choose a JPG, PNG or WEBP picture up to 10 MB.');
  const { base64 } = await prepareImage(file, IMAGE_MAX_SIDE[kind]);
  const url = `data:image/jpeg;base64,${base64}`;
  if (url.length > MAX_IMAGE_DATA_LENGTH) throw new Error('This picture is too detailed to save. Try a smaller or simpler picture.');
  return url;
}
