function canvasFor(image, limit) {
  const scale = Math.min(1, limit / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// Screen for low edge contrast and extreme exposure on the compressed copy.
function warnings(image) {
  const canvas = canvasFor(image, 640);
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  const light = new Uint8Array(width * height);
  let total = 0;
  for (let i = 0; i < light.length; i++) {
    light[i] = (data[i * 4] * 3 + data[i * 4 + 1] * 6 + data[i * 4 + 2]) / 10;
    total += light[i];
  }
  let edges = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const diff = 4 * light[i] - light[i - 1] - light[i + 1] - light[i - width] - light[i + width];
      edges += diff * diff;
    }
  }
  const issues = [];
  if (Math.max(image.width, image.height) < 640) issues.push('ابعاد کوچک');
  if (total / light.length < 45) issues.push('نور کم');
  if (total / light.length > 225) issues.push('نور زیاد');
  if (edges / light.length < 80) issues.push('احتمال تاری یا کنتراست کم');
  return issues;
}

export async function prepareMeterPhoto(file) {
  if (file.size > 20 * 1024 * 1024 || !['image/jpeg', 'image/webp', 'image/png'].includes(file.type)) {
    throw new Error('فایل JPEG، PNG یا WebP با حجم حداکثر ۲۰ مگابایت انتخاب کنید.');
  }
  const source = await createImageBitmap(file);
  try {
    for (const [limit, quality] of [[1600, 0.86], [1600, 0.72], [1280, 0.7], [960, 0.7]]) {
      const canvas = canvasFor(source, limit);
      const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (!jpeg || jpeg.size > 1024 * 1024) continue;
      const final = await createImageBitmap(jpeg);
      try {
        return { file: jpeg, warnings: warnings(final), confirmed: false };
      } finally {
        final.close();
      }
    }
    throw new Error('فشرده‌سازی عکس ممکن نشد. عکس دیگری انتخاب کنید.');
  } finally {
    source.close();
  }
}
