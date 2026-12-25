/**
 * Client-side product image compressor for Nogah merchant storefronts.
 * Resizes and center-crops uploaded photos cleanly to a crisp 4:3 JPEG data URL
 * (~35-95 KB) so merchants can upload product images directly with zero external
 * bucket setup and instant storefront rendering.
 */

const MAX_RAW_BYTES = 10 * 1024 * 1024; // 10 MB source limit
const TARGET_WIDTH = 800;
const TARGET_HEIGHT = 600;
const JPEG_QUALITY = 0.84;

export async function compressProductImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Image is too large (max 10 MB).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image file.'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = TARGET_WIDTH;
    canvas.height = TARGET_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not available in this browser.');
    }

    // Warm neutral studio fill behind transparent PNGs
    ctx.fillStyle = '#ebe5dc';
    ctx.fillRect(0, 0, TARGET_WIDTH, TARGET_HEIGHT);

    // Cover-crop cleanly to 4:3 without stretching
    const targetRatio = TARGET_WIDTH / TARGET_HEIGHT;
    const sourceRatio = img.width / img.height;
    let sx = 0;
    let sy = 0;
    let sWidth = img.width;
    let sHeight = img.height;

    if (sourceRatio > targetRatio) {
      sWidth = img.height * targetRatio;
      sx = (img.width - sWidth) / 2;
    } else {
      sHeight = img.width / targetRatio;
      sy = (img.height - sHeight) / 2;
    }

    ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, TARGET_WIDTH, TARGET_HEIGHT);
    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    if (dataUrl.length > 420_000) {
      return canvas.toDataURL('image/jpeg', 0.72);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
