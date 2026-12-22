import { readPools } from "./pools";
import { listScenes, parseScene, saveScene, withStore } from "./store";

export const dynamic = "force-dynamic";

const path = () => process.env["MERLE_QUIZ_DB"]?.trim();
const headers = { "Cache-Control": "no-store" };
const status = (code: number) => new Response(null, { status: code, headers });

export async function GET() {
  const pools = readPools();
  const file = path();
  if (file) {
    try {
      return Response.json({ pools, saved: withStore(file, listScenes), writable: true }, { headers });
    } catch {
      // A missing or damaged quiz store must not take away the yard.
    }
  }
  return Response.json({ pools, saved: [], writable: false }, { headers });
}

export async function POST(request: Request) {
  const file = path();
  if (!file) return status(503);
  const limit = 32 * 1024;
  if (Number(request.headers.get("content-length")) > limit) return status(400);
  let input: unknown;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text) > limit) return status(400);
    input = JSON.parse(text);
  } catch {
    return status(400);
  }
  const scene = parseScene(input, readPools());
  if (!scene) return status(400);
  try {
    return status(withStore(file, (db) => saveScene(db, scene)));
  } catch {
    return status(503);
  }
}
