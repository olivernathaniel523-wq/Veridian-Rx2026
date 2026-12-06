export const MAX_IMAGE_DATA_URL_LENGTH = 115_000;
export const TARGET_IMAGE_MAX_DIM = 800;

export function sanitizeDrugImageUrl(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > MAX_IMAGE_DATA_URL_LENGTH) {
    throw new Error(
      'Image payload is too large for database storage. Please upload a smaller image or paste an https:// image URL.'
    );
  }
  const isDataImage = /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed);
  const isHttp = /^https?:\/\//i.test(trimmed);
  const isLocalAsset = trimmed.startsWith('/');
  if (!isDataImage && !isHttp && !isLocalAsset) {
    throw new Error(
      'Image URL must start with https://, /, or be an uploaded image file.'
    );
  }
  return trimmed;
}

export function compressImageElementToDataUrl(img: HTMLImageElement): string {
  const srcW = img.width || TARGET_IMAGE_MAX_DIM;
  const srcH = img.height || TARGET_IMAGE_MAX_DIM;

  for (const maxDim of [TARGET_IMAGE_MAX_DIM, 640, 480, 340, 240]) {
    const scale = Math.min(1, maxDim / Math.max(1, srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas image processing is unavailable.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of [0.84, 0.72, 0.58, 0.45]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= MAX_IMAGE_DATA_URL_LENGTH) {
        return dataUrl;
      }
    }
  }

  throw new Error(
    'Compressed image still exceeds storage limit. Try a simpler photo or paste a URL.'
  );
}

export async function compressDrugImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Selected image exceeds 12 MB. Please choose a smaller photo.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    return compressImageElementToDataUrl(img);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
