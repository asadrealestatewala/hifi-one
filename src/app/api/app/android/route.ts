import fs from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { countDownload, currentReleaseFile, downloadName } from "@/lib/app-releases";
import { db } from "@/lib/db";
import { resolveApkSource } from "@/lib/mobile-app";
import { websiteOrganizationId } from "@/lib/site-forms";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Public by design: the download button on /site/app, the website menu and the account menu.
// 1. The version made current in Settings -> Mobile app, streamed from the server's disk.
// 2. Otherwise the older ways: ANDROID_APK_URL or a file placed at public/downloads/hifi-one.apk (a redirect).
// 3. Otherwise it says plainly that the app is not published.
// A redirect's Location is the path itself (or the https link), never rebuilt from the request URL: behind the reverse proxy
// that URL is http://localhost:3000, which would send phones to their own localhost.
export async function GET(): Promise<Response> {
  const orgId = await websiteOrganizationId(db);
  const found = orgId ? await currentReleaseFile(db, orgId) : null;
  if (found) {
    await countDownload(db, found.release.id);
    const body = Readable.toWeb(fs.createReadStream(found.file)) as unknown as ReadableStream;
    return new Response(body, {
      headers: {
        "content-type": "application/vnd.android.package-archive",
        "content-length": String(found.release.size),
        "content-disposition": `attachment; filename="${downloadName(found.release.version)}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  }
  const apk = resolveApkSource();
  if (!apk) return new NextResponse("The Android app is not published yet.", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new NextResponse(null, { status: 307, headers: { Location: apk.url, "Cache-Control": "no-store" } });
}
