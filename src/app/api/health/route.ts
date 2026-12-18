import { NextResponse } from "next/server";
import { MODEL_PROFILES } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "Cubiczan VelocityGate",
    fireworksConfigured: Boolean(process.env.FIREWORKS_API_KEY),
    models: Object.values(MODEL_PROFILES).map((m) => ({
      id: m.id,
      label: m.label,
      modelId: m.modelId,
    })),
    timestampUtc: new Date().toISOString(),
  });
}
