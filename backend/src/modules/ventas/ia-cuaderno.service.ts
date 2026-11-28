import { z } from 'zod';
import { AppError } from '../../plugins/errorHandler.js';
import { decryptSecret } from '../../utils/crypto.js';

const lineaCuadernoSchema = z.object({
  cantidadBultos: z.coerce.number().positive(),
  productoId: z.number().int().positive().nullable(),
  textoProductoDetectado: z.string().default(''),
  terceroClienteId: z.number().int().positive().nullable(),
  textoClienteDetectado: z.string().default(''),
  modoPrecio: z.enum(['UNITARIO', 'TOTAL']).default('UNITARIO'),
  valorMonetario: z.coerce.number().min(0),
  modalidad: z.enum(['CONTADO', 'CREDITO']).default('CONTADO'),
  medioPago: z.enum(['EFECTIVO', 'TRANSFERENCIA']).default('EFECTIVO'),
  confianza: z.enum(['ALTA', 'MEDIA', 'BAJA']).default('MEDIA'),
  observacionIa: z.string().nullable().default(null),
});

const respuestaIaSchema = z.object({
  lineas: z.array(lineaCuadernoSchema),
});

export type LineaCuadernoIA = z.infer<typeof lineaCuadernoSchema>;

export interface TranscribirContext {
  proveedor: 'GEMINI' | 'OPENAI';
  modelo: string;
  apiKeyCifrada: string;
  diccionarioAlias: Record<string, string>;
  variedadDefectoNombre: string | null;
  pesoDefectoKg: number;
  productos: Array<{ id: number; codigo: string; nombre: string; calibre: string; pesoBultoKg: string }>;
  clientes: Array<{ id: number; codigo: string; nombre: string }>;
}

export async function transcribirFotoCuaderno(
  imageBuffer: Buffer,
  mimeType: string,
  ctx: TranscribirContext
): Promise<LineaCuadernoIA[]> {
  const apiKey = decryptSecret(ctx.apiKeyCifrada);
  const base64 = imageBuffer.toString('base64');

  const systemPrompt = `Eres un asistente contable experto en transcribir hojas manuscritas de cuadernos de ventas de una comercializadora mayorista de papa en Colombia.
Devuelve EXCLUSIVAMENTE un objeto JSON válido con la propiedad "lineas".

Reglas de interpretación:
1. Cantidades: convierte fracciones como "1/2" -> 0.5, "1/4" -> 0.25, "1 y medio" -> 1.5, "3/4" -> 0.75.
2. Valores monetarios: si están abreviados en miles (ej. "140", "173", "85"), multiplícalos por 1000 (140000, 173000, 85000). Si el renglón indica un valor total cerrado (ej. "3 bultos 100mil" o "1.5 x 173"), usa modoPrecio="TOTAL" y valorMonetario=100000. Si es precio por bulto, usa modoPrecio="UNITARIO".
3. Alias del negocio: ${JSON.stringify(ctx.diccionarioAlias)}. Variedad por defecto si se omite: ${ctx.variedadDefectoNombre ?? 'Capira'}. Peso por defecto si se omite: ${ctx.pesoDefectoKg}Kg.
4. Catálogo de Productos activos (id|codigo|nombre):
${ctx.productos.map((p) => `${p.id}|${p.codigo}|${p.nombre}`).join('\n')}
5. Catálogo de Clientes activos (id|codigo|nombre):
${ctx.clientes.map((c) => `${c.id}|${c.codigo}|${c.nombre}`).join('\n')}
Si no hay nombre de cliente o dice "mostrador"/"contado", deja terceroClienteId=null y modalidad="CONTADO". Si tiene nombre de cliente conocido, asocia su id y sugiere modalidad="CREDITO" salvo que diga "contado"/"pagó"/"nequi"/"transf".
6. Si hay tachones, caligrafía dudosa o un producto/cliente no coincide con seguridad con los catálogos entregados, deja el id en null si no estás seguro, marca confianza="MEDIA" o "BAJA" y explica brevemente en observacionIa.`;

  const openAiSchema = {
    type: 'object',
    properties: {
      lineas: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            cantidadBultos: { type: 'number' },
            productoId: { type: ['integer', 'null'] },
            textoProductoDetectado: { type: 'string' },
            terceroClienteId: { type: ['integer', 'null'] },
            textoClienteDetectado: { type: 'string' },
            modoPrecio: { type: 'string', enum: ['UNITARIO', 'TOTAL'] },
            valorMonetario: { type: 'number' },
            modalidad: { type: 'string', enum: ['CONTADO', 'CREDITO'] },
            medioPago: { type: 'string', enum: ['EFECTIVO', 'TRANSFERENCIA'] },
            confianza: { type: 'string', enum: ['ALTA', 'MEDIA', 'BAJA'] },
            observacionIa: { type: ['string', 'null'] },
          },
          required: [
            'cantidadBultos',
            'productoId',
            'textoProductoDetectado',
            'terceroClienteId',
            'textoClienteDetectado',
            'modoPrecio',
            'valorMonetario',
            'modalidad',
            'medioPago',
            'confianza',
            'observacionIa',
          ],
          additionalProperties: false,
        },
      },
    },
    required: ['lineas'],
    additionalProperties: false,
  };

  const geminiResponseSchema = {
    type: 'OBJECT',
    properties: {
      lineas: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            cantidadBultos: { type: 'NUMBER' },
            productoId: { type: 'INTEGER', nullable: true },
            textoProductoDetectado: { type: 'STRING' },
            terceroClienteId: { type: 'INTEGER', nullable: true },
            textoClienteDetectado: { type: 'STRING' },
            modoPrecio: { type: 'STRING', enum: ['UNITARIO', 'TOTAL'] },
            valorMonetario: { type: 'NUMBER' },
            modalidad: { type: 'STRING', enum: ['CONTADO', 'CREDITO'] },
            medioPago: { type: 'STRING', enum: ['EFECTIVO', 'TRANSFERENCIA'] },
            confianza: { type: 'STRING', enum: ['ALTA', 'MEDIA', 'BAJA'] },
            observacionIa: { type: 'STRING', nullable: true },
          },
          required: [
            'cantidadBultos',
            'productoId',
            'textoProductoDetectado',
            'terceroClienteId',
            'textoClienteDetectado',
            'modoPrecio',
            'valorMonetario',
            'modalidad',
            'medioPago',
            'confianza',
            'observacionIa',
          ],
        },
      },
    },
    required: ['lineas'],
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    let rawText = '';

    if (ctx.proveedor === 'GEMINI') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        ctx.modelo || 'gemini-2.5-flash'
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: systemPrompt },
                { inline_data: { mime_type: mimeType, data: base64 } },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: geminiResponseSchema,
            temperature: 0.1,
          },
        }),
      });

      if (!res.ok) {
        const errTxt = await res.text();
        throw new AppError(`Error de Gemini API (${res.status}): ${errTxt.slice(0, 200)}`, 502, 'AI_PROVIDER_ERROR');
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } else {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: ctx.modelo || 'gpt-4o-mini',
          temperature: 0.1,
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'transcripcion_cuaderno',
              strict: true,
              schema: openAiSchema,
            },
          },
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: [
                { type: 'text', text: 'Transcribe todos los renglones de venta de esta hoja del cuaderno.' },
                { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}` } },
              ],
            },
          ],
        }),
      });

      if (!res.ok) {
        const errTxt = await res.text();
        throw new AppError(`Error de OpenAI API (${res.status}): ${errTxt.slice(0, 200)}`, 502, 'AI_PROVIDER_ERROR');
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = data.choices?.[0]?.message?.content ?? '';
    }

    if (!rawText) {
      throw new AppError('El proveedor IA no devolvió contenido legible', 502, 'AI_EMPTY_RESPONSE');
    }

    const parsed = respuestaIaSchema.parse(JSON.parse(rawText));

    // Defensa anti-alucinación de IDs: validar contra catálogos activos reales
    const validProdIds = new Set(ctx.productos.map((p) => p.id));
    const validCliIds = new Set(ctx.clientes.map((c) => c.id));

    return parsed.lineas.map((l) => {
      let { productoId, terceroClienteId, confianza, observacionIa } = l;
      const notas: string[] = observacionIa ? [observacionIa] : [];

      if (productoId !== null && !validProdIds.has(productoId)) {
        productoId = null;
        confianza = 'BAJA';
        notas.push('Producto sugerido por IA no existe en catálogo activo');
      }
      if (terceroClienteId !== null && !validCliIds.has(terceroClienteId)) {
        terceroClienteId = null;
        confianza = 'BAJA';
        notas.push('Cliente sugerido por IA no existe en catálogo activo');
      }

      return {
        ...l,
        productoId,
        terceroClienteId,
        confianza,
        observacionIa: notas.length > 0 ? notas.join(' | ') : null,
      };
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    if ((err as Error).name === 'AbortError') {
      throw new AppError('Tiempo de espera agotado al conectar con el proveedor IA', 504, 'AI_TIMEOUT');
    }
    throw new AppError(
      `No se pudo conectar con el servicio IA (puede continuar manualmente offline): ${(err as Error).message}`,
      502,
      'AI_NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timeout);
  }
}
