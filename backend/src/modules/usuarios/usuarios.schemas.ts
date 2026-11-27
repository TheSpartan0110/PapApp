import { z } from 'zod';

const usernameRegex = /^[a-z0-9._-]{3,32}$/;

export const crearUsuarioSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(usernameRegex, 'El usuario debe tener entre 3 y 32 caracteres (letras minúsculas, números, punto o guion)'),
  nombre: z.string().trim().min(2, 'El nombre completo es obligatorio').max(120),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres').max(100),
});

export const actualizarUsuarioSchema = z.object({
  nombre: z.string().trim().min(2, 'El nombre completo es obligatorio').max(120),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(usernameRegex, 'El usuario debe tener entre 3 y 32 caracteres'),
});

export const cambiarEstadoUsuarioSchema = z.object({
  activo: z.boolean(),
  motivo: z.string().trim().min(3, 'Indique el motivo del cambio de estado').max(240),
});

export const resetPasswordUsuarioSchema = z.object({
  newPassword: z.string().min(6, 'La nueva contraseña debe tener al menos 6 caracteres').max(100),
  motivo: z.string().trim().max(240).optional(),
});
