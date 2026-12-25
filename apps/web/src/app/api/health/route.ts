import { NextResponse } from "next/server";
import { query, isPgMissingTableOrConnError } from "@/lib/db";

export async function GET() {
  let dbStatus = "ok";
  let solverStatus = "unreachable";

  try {
    await query("SELECT 1");
  } catch (err) {
    dbStatus = isPgMissingTableOrConnError(err) ? "disconnected" : "error";
  }

  const solverUrl = process.env.SOLVER_URL || "http://localhost:8081";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(`${solverUrl}/health`, { signal: controller.signal, cache: "no-store" });
    clearTimeout(timer);
    solverStatus = res.ok ? "ok" : "error";
  } catch {
    solverStatus = "offline";
  }

  return NextResponse.json({
    status: dbStatus === "ok" ? "ok" : "degraded",
    database: dbStatus,
    solver: solverStatus,
  });
}
