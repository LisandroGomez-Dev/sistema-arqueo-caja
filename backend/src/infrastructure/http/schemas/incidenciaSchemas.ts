import { z } from 'zod';

export const categoriaIncidenciaSchema = z.enum(
  ['POSNET', 'QR_PENDIENTE', 'DESCUADRE', 'SISTEMA', 'OTRO'],
  {
    errorMap: () => ({
      message:
        'Categoría inválida. Usá POSNET, QR_PENDIENTE, DESCUADRE, SISTEMA u OTRO.',
    }),
  },
);

export const estadoIncidenciaSchema = z.enum(['PENDIENTE', 'RESUELTA'], {
  errorMap: () => ({
    message: 'Estado inválido. Usá PENDIENTE o RESUELTA.',
  }),
});

export const registrarIncidenciaBodySchema = z.object({
  categoria_incidencia: categoriaIncidenciaSchema,
  detalle_incidencia: z
    .string({
      required_error: 'El detalle de la incidencia es obligatorio (RN-10).',
    })
    .trim()
    .min(5, 'El detalle debe tener al menos 5 caracteres (RN-10).')
    .max(1500, 'El detalle no puede superar los 1500 caracteres.'),
});

export const listarIncidenciasQuerySchema = z.object({
  id_turno: z.string().trim().min(1).optional(),
  estado_incidencia: estadoIncidenciaSchema.optional(),
  categoria_incidencia: categoriaIncidenciaSchema.optional(),
});
