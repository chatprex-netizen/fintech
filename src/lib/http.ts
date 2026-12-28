import { ZodError, type ZodSchema } from "zod";

/** Respuestas JSON consistentes para Route Handlers. */
export function ok<T>(data: T, init?: ResponseInit) {
  return Response.json(data, init);
}
export function fail(error: string, status = 400) {
  return Response.json({ error }, { status });
}

export async function parseBody<T>(req: Request, schema: ZodSchema<T>): Promise<{ data: T } | { error: Response }> {
  try {
    const raw = await req.json();
    return { data: schema.parse(raw) };
  } catch (e) {
    if (e instanceof ZodError) return { error: fail(e.issues[0]?.message ?? "Datos inválidos", 422) };
    return { error: fail("JSON inválido", 400) };
  }
}
