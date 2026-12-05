export const MAX_IMAGE_DATA_URL_LENGTH = 100_000;

export function sanitizeDrugImageUrl(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > MAX_IMAGE_DATA_URL_LENGTH) {
    throw new Error('Image payload is too large. Please upload a smaller image or paste an image URL.');
  }
  const isDataImage = /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed);
  const isHttp = /^https?:\/\//i.test(trimmed);
  const isLocalAsset = trimmed.startsWith('/');
  if (!isDataImage && !isHttp && !isLocalAsset) {
    throw new Error('Image URL must start with https://, /, or be an uploaded image file.');
  }
  return trimmed;
}

export async function compressDrugImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Selected image exceeds 8 MB. Please choose a smaller photo.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const maxDim = 220;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || maxDim) * scale));
    const height = Math.max(1, Math.round((img.height || maxDim) * scale));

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

    for (const quality of [0.8, 0.68, 0.54]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= MAX_IMAGE_DATA_URL_LENGTH) {
        return dataUrl;
      }
    }
    throw new Error('Compressed image still exceeds storage limit. Try a simpler photo or paste a URL.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
