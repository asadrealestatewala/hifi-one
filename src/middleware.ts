import { NextResponse, type NextRequest } from "next/server";
import { VIEW_AS_USER_COOKIE, READ_METHODS, isClosedWhileViewing, isEndViewRequest } from "@/lib/view-as";
import { computerOnly, isInAppRequest } from "@/lib/app-web";

// While a Super Admin looks at one person's view (cookie present) nothing may change: every request that is not a plain read is refused
// (this covers server actions, forms and API routes alike), and the pages with passwords, two-step set-up and private chats stay closed.
// Inside the Android app, pages that never open on a phone (payroll, books, staff records, monitoring) show "Open on a computer"
// instead, for reads and writes alike. The app also stops before loading them; this is the server's own check.
export function middleware(req: NextRequest) {
  if (isInAppRequest(req.headers.get("user-agent")) && computerOnly(req.nextUrl.pathname)) {
    if (!READ_METHODS.has(req.method)) return NextResponse.json({ error: "This opens on a computer only." }, { status: 403 });
    const to = req.nextUrl.clone();
    to.pathname = "/on-computer";
    to.search = `?from=${encodeURIComponent(req.nextUrl.pathname)}`;
    return NextResponse.rewrite(to);
  }
  if (!req.cookies.get(VIEW_AS_USER_COOKIE)) return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (isEndViewRequest(pathname)) return NextResponse.next();
  if (!READ_METHODS.has(req.method)) {
    return NextResponse.json({ error: "You are looking at someone else's view. It is read-only, so nothing was changed. End the view to make changes." }, { status: 403 });
  }
  if (isClosedWhileViewing(pathname)) {
    return NextResponse.json({ error: "This screen is closed while you look at someone else's view." }, { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
