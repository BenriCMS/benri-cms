import { describe, expect, it } from 'vitest';
import {
  galleryImageModeAfterClick,
  moveGalleryImage,
  reconcileGalleryImages,
} from './galleryUtils';

describe('gallery image helpers', () => {
  it('preserves metadata while applying media picker selection order', () => {
    const existing = [
      { url: '/a.jpg', alt: 'A', caption: 'First', image_focus_x: 12 },
      { url: '/b.jpg', alt: 'B', caption: 'Second' },
    ];

    expect(reconcileGalleryImages(existing, ['/b.jpg', '/c.jpg'])).toEqual([
      existing[1],
      {
        url: '/c.jpg',
        alt: '',
        caption: '',
        image_scale: 100,
        image_focus_x: 50,
        image_focus_y: 50,
      },
    ]);
  });

  it('moves images without mutating the stored array', () => {
    const images = [{ url: '/a.jpg' }, { url: '/b.jpg' }, { url: '/c.jpg' }];
    const moved = moveGalleryImage(images, 2, 0);

    expect(moved.map((image) => image.url)).toEqual([
      '/c.jpg',
      '/a.jpg',
      '/b.jpg',
    ]);
    expect(images.map((image) => image.url)).toEqual([
      '/a.jpg',
      '/b.jpg',
      '/c.jpg',
    ]);
  });

  it('ignores invalid reorder positions', () => {
    const images = [{ url: '/a.jpg' }, { url: '/b.jpg' }];

    expect(moveGalleryImage(images, -1, 1)).toBe(images);
    expect(moveGalleryImage(images, 0, 3)).toBe(images);
    expect(moveGalleryImage(images, 1, 1)).toBe(images);
  });

  it('selects an image first and enters crop mode on its second click', () => {
    expect(galleryImageModeAfterClick(false, null, 1)).toBe('selected');
    expect(galleryImageModeAfterClick(true, null, 1)).toBe('selected');
    expect(galleryImageModeAfterClick(true, 0, 1)).toBe('selected');
    expect(galleryImageModeAfterClick(true, 1, 1)).toBe('crop');
  });
});
