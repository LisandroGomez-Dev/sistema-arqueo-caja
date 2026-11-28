import type { FastifyInstance } from 'fastify';
import type { CajaFacade } from '../../../application/facade/CajaFacade.js';
import { autenticarJWT, requerirRol } from '../plugins/jwtAuth.js';
import {
  crearRateLimitIA,
  type OpcionesRateLimitIA,
} from '../plugins/rateLimitIA.js';
import {
  asistenteOperativoBodySchema,
  interpretarMovimientoBodySchema,
  leerComprobanteBodySchema,
} from '../schemas/iaSchemas.js';

export async function iaRoutes(
  app: FastifyInstance,
  cajaFacade: CajaFacade,
  rateLimitOpciones?: Partial<OpcionesRateLimitIA>,
): Promise<void> {
  const verificarRateLimitIA = crearRateLimitIA(rateLimitOpciones);
  const preHandlerOperacion = [
    autenticarJWT,
    requerirRol(['CAJERO', 'ENCARGADO']),
    verificarRateLimitIA,
  ];

  app.post(
    '/ia/interpretar-movimiento',
    { preHandler: preHandlerOperacion },
    async (request, reply) => {
      const body = interpretarMovimientoBodySchema.parse(request.body);
      const resultado = await cajaFacade.solicitarBorradorIA({
        texto: body.texto,
        audioBase64: body.audio_base64,
        audioMimeType: body.audio_mime_type,
      });

      return reply.status(200).send(resultado);
    },
  );

  app.post(
    '/ia/leer-comprobante',
    { preHandler: preHandlerOperacion },
    async (request, reply) => {
      const body = leerComprobanteBodySchema.parse(request.body);
      const resultado = await cajaFacade.leerComprobanteIA({
        imagenBase64: body.imagen_base64,
        mimeType: body.mime_type,
        notaOpcional: body.nota_opcional,
      });

      return reply.status(200).send(resultado);
    },
  );

  app.post(
    '/ia/asistente-operativo',
    { preHandler: preHandlerOperacion },
    async (request, reply) => {
      const body = asistenteOperativoBodySchema.parse(request.body);
      const resultado = await cajaFacade.consultarAsistenteOperativoIA({
        idTurno: body.id_turno,
        idUsuario: request.user.id_usuario,
        rolUsuario: request.user.rol_usuario,
        consulta: body.consulta,
      });

      return reply.status(200).send(resultado);
    },
  );
}
