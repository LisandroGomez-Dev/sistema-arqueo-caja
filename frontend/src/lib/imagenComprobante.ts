export interface ImagenComprobanteLista {
  base64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  previewUrl: string;
  nombreArchivo: string;
}

const MIMES_PERMITIDOS = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_PESO_ARCHIVO_BYTES = 12 * 1024 * 1024;
const MAX_LADO_PX = 1400;

function leerArchivoComoDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () =>
      reject(new Error('No se pudo leer el archivo de imagen seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function cargarImagenDesdeUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('La imagen no pudo decodificarse correctamente.'));
    img.src = url;
  });
}

/**
 * Valida formato/tamaño y optimiza en <canvas> (máx 1400px) para lectura rápida
 * con Gemini Multimodal sin superar límites HTTP.
 */
export async function prepararImagenComprobante(
  file: File,
): Promise<ImagenComprobanteLista> {
  const mime = file.type.toLowerCase();
  if (!MIMES_PERMITIDOS.has(mime)) {
    throw new Error('Formato no soportado. Subí una imagen JPG, PNG o WEBP.');
  }

  if (file.size <= 0 || file.size > MAX_PESO_ARCHIVO_BYTES) {
    throw new Error('La imagen debe pesar menos de 12 MB.');
  }

  const nombreArchivo = file.name || 'comprobante.png';
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await cargarImagenDesdeUrl(objectUrl);
    const maxDim = Math.max(img.naturalWidth, img.naturalHeight);
    const necesitaRedimension = maxDim > MAX_LADO_PX;
    const mantenerPng =
      mime === 'image/png' && !necesitaRedimension && file.size <= 1_200_000;

    if (mantenerPng || (mime === 'image/webp' && !necesitaRedimension && file.size <= 1_200_000)) {
      const dataUrl = await leerArchivoComoDataUrl(file);
      const base64 = dataUrl.split(',')[1] ?? '';
      if (!base64) {
        throw new Error('No se pudo codificar la imagen en base64.');
      }
      return {
        base64,
        mimeType: mime as 'image/png' | 'image/webp',
        previewUrl: dataUrl,
        nombreArchivo,
      };
    }

    const escala = necesitaRedimension ? MAX_LADO_PX / maxDim : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * escala));
    const height = Math.max(1, Math.round(img.naturalHeight * escala));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const dataUrl = await leerArchivoComoDataUrl(file);
      return {
        base64: dataUrl.split(',')[1] ?? '',
        mimeType: mime as 'image/jpeg' | 'image/png' | 'image/webp',
        previewUrl: dataUrl,
        nombreArchivo,
      };
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const base64 = dataUrl.split(',')[1] ?? '';
    if (!base64) {
      throw new Error('No se pudo procesar la imagen en canvas.');
    }

    return {
      base64,
      mimeType: 'image/jpeg',
      previewUrl: dataUrl,
      nombreArchivo,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
