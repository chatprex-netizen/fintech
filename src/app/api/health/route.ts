import { db } from "@/lib/db";
import { getStorageDriver } from "@/lib/storage";
import { getSchedulerStatus } from "@/lib/scheduler";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    const dbUrl = process.env.DATABASE_URL ?? "";
    const dbProvider = dbUrl.startsWith("postgres") ? "postgresql" : "sqlite";
    return Response.json({
      ok: true,
      status: "healthy",
      timestamp: new Date().toISOString(),
      dbProvider,
      storageDriver: getStorageDriver(),
      scheduler: getSchedulerStatus(),
    });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        status: "unhealthy",
        error: err instanceof Error ? err.message : "Database error",
      },
      { status: 503 },
    );
  }
}
