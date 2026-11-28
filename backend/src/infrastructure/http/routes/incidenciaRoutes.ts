import type { FastifyInstance } from 'fastify';
import type { CajaFacade } from '../../../application/facade/CajaFacade.js';
import { autenticarJWT, requerirRol } from '../plugins/jwtAuth.js';
import {
  listarIncidenciasQuerySchema,
  registrarIncidenciaBodySchema,
} from '../schemas/incidenciaSchemas.js';

export async function incidenciaRoutes(
  app: FastifyInstance,
  cajaFacade: CajaFacade,
): Promise<void> {
  const preHandlerOperacion = [
    autenticarJWT,
    requerirRol(['CAJERO', 'ENCARGADO']),
  ];
  const preHandlerEncargado = [autenticarJWT, requerirRol(['ENCARGADO'])];

  app.post<{ Params: { idTurno: string } }>(
    '/turnos/:idTurno/incidencias',
    { preHandler: preHandlerOperacion },
    async (request, reply) => {
      const body = registrarIncidenciaBodySchema.parse(request.body);
      const incidencia = await cajaFacade.registrarIncidenciaTurno({
        idTurno: request.params.idTurno,
        idUsuario: request.user.id_usuario,
        rolUsuario: request.user.rol_usuario,
        categoriaIncidencia: body.categoria_incidencia,
        detalleIncidencia: body.detalle_incidencia,
      });

      return reply.status(201).send({ incidencia });
    },
  );

  app.get(
    '/incidencias',
    { preHandler: preHandlerEncargado },
    async (request) => {
      const query = listarIncidenciasQuerySchema.parse(request.query);
      return cajaFacade.listarIncidencias({
        rolUsuario: request.user.rol_usuario,
        idTurno: query.id_turno,
        estadoIncidencia: query.estado_incidencia,
        categoriaIncidencia: query.categoria_incidencia,
      });
    },
  );

  app.patch<{ Params: { idIncidencia: string } }>(
    '/incidencias/:idIncidencia/resolver',
    { preHandler: preHandlerEncargado },
    async (request, reply) => {
      const incidencia = await cajaFacade.resolverIncidencia({
        idIncidencia: request.params.idIncidencia,
        idUsuarioEncargado: request.user.id_usuario,
        rolUsuario: request.user.rol_usuario,
      });

      return reply.status(200).send({ incidencia });
    },
  );
}
