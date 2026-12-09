// PNG-compressed ICO frames keep alpha and work in modern browsers.
const sizes = [16, 32, 48] as const;

export function encodeIco(frames: { size: number; png: Uint8Array }[]): Uint8Array {
  const headerSize = 6 + frames.length * 16;
  const bytes = new Uint8Array(
    headerSize + frames.reduce((sum, frame) => sum + frame.png.length, 0)
  );
  const header = new DataView(bytes.buffer);
  header.setUint16(2, 1, true); // ICO, rather than a cursor.
  header.setUint16(4, frames.length, true);
  let offset = headerSize;
  frames.forEach(({ size, png }, index) => {
    const entry = 6 + index * 16;
    header.setUint8(entry, size);
    header.setUint8(entry + 1, size);
    header.setUint16(entry + 4, 1, true);
    header.setUint16(entry + 6, 32, true);
    header.setUint32(entry + 8, png.length, true);
    header.setUint32(entry + 12, offset, true);
    bytes.set(png, offset);
    offset += png.length;
  });
  return bytes;
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    // Never draw unapproved cross-origin pixels into the canvas.
    image.crossOrigin = 'anonymous';
    const finish = (error?: Error) => {
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      if (error) reject(error);
      else resolve(image);
    };
    const timer = setTimeout(
      () => finish(new Error('Image loading timed out')),
      15000
    );
    image.onload = () => finish();
    image.onerror = () => finish(new Error('Could not load favicon image'));
    image.src = source;
  });
}

export async function createFavicon(source: string): Promise<File> {
  const image = await loadImage(source);
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty image');
  const frames = [];
  for (const size of sizes) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable');
    const scale = size / Math.max(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        blob => blob ? resolve(blob) : reject(new Error('Could not encode favicon')),
        'image/png'
      );
    });
    frames.push({ size, png: new Uint8Array(await png.arrayBuffer()) });
  }
  return new File([new Uint8Array(encodeIco(frames)).buffer], 'favicon.ico', {
    type: 'image/x-icon',
  });
}
