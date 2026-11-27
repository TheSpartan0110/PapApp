import { z } from 'zod';

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Ingrese su nombre de usuario'),
  password: z.string().min(1, 'Ingrese su contraseña'),
});

export const cambiarPasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Ingrese su contraseña actual'),
  newPassword: z.string().min(6, 'La nueva contraseña debe tener al menos 6 caracteres'),
});
