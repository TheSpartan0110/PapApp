import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

export class AppError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(message: string, statusCode = 400, code = 'BUSINESS_ERROR', details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function errorHandler(error: FastifyError, _request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      error: error.code,
      message: error.message,
      details: error.details,
    });
  }

  if (error instanceof ZodError) {
    return reply.status(400).send({
      error: 'VALIDATION_ERROR',
      message: 'Datos de entrada inválidos',
      details: error.flatten().fieldErrors,
    });
  }

  const prismaCode = (error as { code?: string }).code;
  if (prismaCode === 'P2002') {
    return reply.status(409).send({
      error: 'DUPLICATE_ENTRY',
      message: 'Ya existe un registro con ese identificador o código único',
    });
  }
  if (prismaCode === 'P2025') {
    return reply.status(404).send({
      error: 'NOT_FOUND',
      message: 'El registro solicitado no existe',
    });
  }

  console.error('[PapApp Error]', error);
  return reply.status(error.statusCode ?? 500).send({
    error: 'INTERNAL_ERROR',
    message: error.message || 'Error interno del servidor',
  });
}
