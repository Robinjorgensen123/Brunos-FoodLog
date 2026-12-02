const heicMimeType = /^image\/hei[cf](?:$|[-+])/i;
const heicFileExtension = /\.(?:heic|heif)$/i;

export const prepareImageForUpload = async (file: File): Promise<File> => {
  const isHeic =
    heicMimeType.test(file.type) || heicFileExtension.test(file.name);

  if (!isHeic) {
    return file;
  }

  try {
    const { default: heic2any } = await import("heic2any");
    const result = await heic2any({
      blob: file,
      toType: "image/jpeg",
      quality: 0.82,
    });
    const convertedBlob = Array.isArray(result) ? result[0] : result;

    if (!convertedBlob || convertedBlob.size === 0) {
      throw new Error("Konverteringen skapade ingen bild.");
    }

    const fileName = file.name.replace(heicFileExtension, "") || "bild";
    return new File([convertedBlob], `${fileName}.jpg`, {
      type: "image/jpeg",
      lastModified: file.lastModified || Date.now(),
    });
  } catch (error: unknown) {
    throw new Error(
      `Kunde inte konvertera iPhone-bilden: ${
        error instanceof Error ? error.message : "okänt fel"
      }`,
      { cause: error },
    );
  }
};
