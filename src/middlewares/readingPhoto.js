import express from 'express';
import sharp from 'sharp';

const maxBytes = 1024 * 1024;
const readForm = express.raw({ type: 'multipart/form-data', limit: maxBytes + 32 * 1024 });

export function readingPhoto(req, res, next) {
  if (!req.is('multipart/form-data')) return next();
  readForm(req, res, async error => {
    if (error) return res.status(error.status || 400).json({ message: 'حجم یا ساختار درخواست تصویر معتبر نیست.' });
    try {
      const form = await new Response(req.body, {
        headers: { 'Content-Type': req.get('Content-Type') },
      }).formData();
      const file = form.get('photo');
      if (form.get('confirmed') !== 'true' || form.getAll('photo').length !== 1 ||
          file?.type !== 'image/jpeg' || !file.size || file.size > maxBytes) {
        return res.status(400).json({ message: 'عکس تأییدشده باید JPEG و حداکثر یک مگابایت باشد.' });
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const image = sharp(bytes, { limitInputPixels: 1600 * 1600, failOn: 'warning' });
      const meta = await image.metadata();
      if (meta.format !== 'jpeg' || Math.max(meta.width, meta.height) > 1600 || meta.exif ||
          bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) {
        return res.status(400).json({ message: 'فرمت یا ابعاد عکس معتبر نیست.' });
      }
      // Decode the full image before retaining the exact bytes approved in the preview.
      await image.raw().toBuffer();
      req.body = JSON.parse(form.get('reading'));
      req.readingPhoto = bytes;
    } catch {
      return res.status(400).json({ message: 'عکس یا اطلاعات قرائت قابل خواندن نیست.' });
    }
    next();
  });
}
