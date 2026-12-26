import { NextResponse } from "next/server";
import { openApiSpec } from "@/server/api/openapi";

/** GET /api/v1/openapi.json — spesifikasi OpenAPI (publik; tidak berisi data). */
export function GET() {
  return NextResponse.json(openApiSpec, { headers: { "Cache-Control": "public, max-age=300" } });
}
