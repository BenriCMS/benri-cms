export interface GalleryImageData {
  url: string;
  alt?: string;
  caption?: string;
  image_scale?: number;
  image_focus_x?: number;
  image_focus_y?: number;
}

export function reconcileGalleryImages(
  images: GalleryImageData[],
  urls: string[]
): GalleryImageData[] {
  const existingByUrl = new Map(images.map((image) => [image.url, image]));

  return urls.map((url) =>
    existingByUrl.get(url) || {
      url,
      alt: '',
      caption: '',
      image_scale: 100,
      image_focus_x: 50,
      image_focus_y: 50,
    }
  );
}

export function moveGalleryImage(
  images: GalleryImageData[],
  fromIndex: number,
  toIndex: number
): GalleryImageData[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= images.length ||
    toIndex >= images.length
  ) {
    return images;
  }

  const nextImages = [...images];
  const [movedImage] = nextImages.splice(fromIndex, 1);
  nextImages.splice(toIndex, 0, movedImage);
  return nextImages;
}

export function galleryImageModeAfterClick(
  gallerySelected: boolean,
  selectedImageIndex: number | null,
  clickedImageIndex: number
): 'selected' | 'crop' {
  return gallerySelected && selectedImageIndex === clickedImageIndex
    ? 'crop'
    : 'selected';
}
