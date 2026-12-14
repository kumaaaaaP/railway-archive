import exifr from "exifr";

export interface ProcessedImage {
  blob: Blob;
  shotDate: string | null;
}

export async function processPhotoForUpload(file: File): Promise<ProcessedImage> {
  // 1. EXIFから撮影日を抽出
  let shotDate: string | null = null;
  try {
    const exif = await exifr.parse(file, ["DateTimeOriginal", "CreateDate"]);
    const rawDate = exif?.DateTimeOriginal || exif?.CreateDate;
    if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      shotDate = rawDate.toISOString().split("T")[0];
    }
  } catch {
    // EXIFがない画像でも続行
  }

  // 2. 長辺2000px以内にリサイズしWebP形式へ変換
  const bitmap = await createImageBitmap(file);
  const maxDim = 2000;
  let { width, height } = bitmap;

  if (width > maxDim || height > maxDim) {
    if (width > height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("WebP変換に失敗しました"))),
      "image/webp",
      0.82
    );
  });

  return { blob, shotDate };
}
