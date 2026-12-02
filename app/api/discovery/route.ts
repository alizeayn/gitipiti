import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getLatestDiscoveryRun, startDiscovery } from "@/lib/discovery";
import { currentOwnerKey } from "@/lib/owner";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  try {
    const result = await startDiscovery("auto", currentOwnerKey());
    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    return NextResponse.json(
      {
        error: {
          code: "discovery_failed",
          message: error instanceof Error ? error.message : "Discovery failed",
        },
      },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  return NextResponse.json({ run: await getLatestDiscoveryRun() });
}
