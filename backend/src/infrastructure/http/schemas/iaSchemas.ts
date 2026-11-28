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
