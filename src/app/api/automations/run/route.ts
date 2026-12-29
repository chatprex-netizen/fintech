import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { apiUser } from "@/lib/auth";
import { ok } from "@/lib/http";
import { runScheduledAutomations } from "@/lib/automations";
import { getSchedulerStatus } from "@/lib/scheduler";

function safeEqual(a: string, b: string) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization") ?? "";
  const isCron = Boolean(cronSecret && safeEqual(authHeader, `Bearer ${cronSecret}`));

  if (!isCron) {
    const user = await apiUser(["admin"]);
    if (user instanceof Response) return user;
  }

  const summary = await runScheduledAutomations();
  return ok({ summary, scheduler: getSchedulerStatus() });
}
