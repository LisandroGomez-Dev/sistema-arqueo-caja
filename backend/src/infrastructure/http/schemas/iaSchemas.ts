import { z } from 'zod';

export const interpretarMovimientoBodySchema = z
  .object({
    texto: z
      .string()
      .trim()
      .max(2000, 'El mensaje para el Copiloto IA no puede superar los 2000 caracteres.')
      .optional(),
    audio_base64: z
      .string()
      .trim()
      .max(6_000_000, 'El audio supera el tamaño máximo permitido.')
      .optional(),
    audio_mime_type: z
      .string()
      .trim()
      .max(100)
      .optional(),
  })
  .refine(
    (data) => Boolean(data.texto && data.texto.length > 0) || Boolean(data.audio_base64 && data.audio_base64.length > 0),
    {
      message: 'Escribí o dictá el movimiento que querés interpretar.',
    },
  );

export type InterpretarMovimientoBody = z.infer<
  typeof interpretarMovimientoBodySchema
>;

export const leerComprobanteBodySchema = z.object({
  imagen_base64: z
    .string({
      required_error: 'Adjuntá una imagen válida de ticket o comprobante.',
    })
    .trim()
    .transform((v) =>
      v.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim(),
    )
    .refine((v) => v.length >= 16, {
      message: 'La imagen del comprobante está vacía o incompleta.',
    })
    .refine((v) => v.length <= 8_000_000, {
      message: 'La imagen supera el tamaño máximo permitido (8 MB en base64).',
    }),
  mime_type: z.enum(['image/jpeg', 'image/png', 'image/webp'], {
    errorMap: () => ({
      message: 'Formato de imagen no soportado. Usá JPG, PNG o WEBP.',
    }),
  }),
  nota_opcional: z
    .string()
    .trim()
    .max(400, 'La nota aclaratoria no puede superar los 400 caracteres.')
    .optional(),
});

export type LeerComprobanteBody = z.infer<typeof leerComprobanteBodySchema>;

export const asistenteOperativoBodySchema = z.object({
  id_turno: z
    .string({
      required_error: 'El identificador de turno es obligatorio.',
    })
    .trim()
    .min(1, 'El identificador de turno es obligatorio.'),
  consulta: z
    .string({
      required_error: 'Escribí tu consulta operativa o inconveniente.',
    })
    .trim()
    .min(3, 'Describí el inconveniente en al menos 3 caracteres.')
    .max(1500, 'La consulta no puede superar los 1500 caracteres.'),
});

export type AsistenteOperativoBody = z.infer<
  typeof asistenteOperativoBodySchema
>;
