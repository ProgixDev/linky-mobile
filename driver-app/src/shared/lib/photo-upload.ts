import { FileSystemUploadType, uploadAsync } from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

import { apiPost } from '@/shared/lib/api';

/**
 * `url` is what the caller stores. `previewUri` is the compressed local file, for
 * showing the photo right away: a face photo's `url` is a private reference that
 * opens nothing on its own.
 */
export type PhotoUploadResult =
  | { ok: true; url: string; previewUri: string }
  | { ok: false; message: string };

type UploadUrlResponse = { upload_url: string; public_url: string; content_type: string };

const CONTENT_TYPE = 'image/jpeg';
const FAIL = 'Échec de l’envoi de la photo. Vérifie ta connexion et réessaie.';

async function upload(localUri: string, kind: 'avatar' | 'livreur-face'): Promise<PhotoUploadResult> {
  try {
    const compressed = await manipulateAsync(localUri, [{ resize: { width: 1024 } }], {
      compress: 0.7,
      format: SaveFormat.JPEG,
    });
    const signed = await apiPost<UploadUrlResponse>({
      path: '/photo-upload-url',
      body: { kind, filename: 'photo.jpg', content_type: CONTENT_TYPE },
    });
    const res = await uploadAsync(signed.upload_url, compressed.uri, {
      httpMethod: 'PUT',
      uploadType: FileSystemUploadType.BINARY_CONTENT,
      headers: { 'Content-Type': CONTENT_TYPE, 'x-upsert': 'true' },
    });
    if (res.status < 200 || res.status >= 300) return { ok: false, message: FAIL };
    return { ok: true, url: signed.public_url, previewUri: compressed.uri };
  } catch {
    return { ok: false, message: FAIL };
  }
}

/**
 * Compress + upload a local image to the public `avatars` bucket via the backend's
 * signed upload URL (/photo-upload-url), returning the stored public URL. Resizes
 * to ≤1024px wide and JPEG-compresses for the 3G budget. Never throws — all
 * failures collapse to { ok: false, message }.
 */
export function uploadAvatar(localUri: string): Promise<PhotoUploadResult> {
  return upload(localUri, 'avatar');
}

/**
 * Same, for the application's face photo: it goes to the PRIVATE `livreur-faces`
 * bucket (vetting data, never public). `url` is the private reference to send as
 * id_photo_url; the backend hands back short-lived signed links when it shows it.
 */
export function uploadFacePhoto(localUri: string): Promise<PhotoUploadResult> {
  return upload(localUri, 'livreur-face');
}
