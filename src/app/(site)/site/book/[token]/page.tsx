import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { bookingView } from "@/lib/discovery";
import { STATS } from "../../../_content/site";
import BookingPanel from "./BookingPanel";

export const dynamic = "force-dynamic";
// A private page reached from an email: never indexed, never cached
export const metadata: Metadata = { title: "Book your free discovery call", robots: { index: false, follow: false } };

// The international brands named on the booking page (Asad, 2026-12-11: Clients abroad weigh international work)
const BRANDS = "YADEA Global, BizTrack UK and Falex Fire Safety (UAE)";

export default async function BookPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ unsubscribe?: string; unsubscribed?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const view = await bookingView(db, token);
  if (!view) notFound();
  const company = view.company || "your brand";
  return (
    <section className="hs-section hs-bk-section">
      <div className="hs-container">
        <div className="hs-bk">
          <aside className="hs-bk-side">
            <div className="hs-bk-host">
              {view.host.photoUrl ? <img src={view.host.photoUrl} alt={view.host.name} width={64} height={64} /> : null}
              <div><strong>{view.host.name}</strong>{view.host.title ? <span>{view.host.title}, {view.brand}</span> : null}</div>
            </div>
            <h1>Let&apos;s grow {company} together</h1>
            <p className="hs-bk-lead">A free call to see how we&apos;ve built and scaled brands like yours, and what we&apos;d do first for you.</p>
            <ul className="hs-bk-ticks">
              <li>Real examples of brands we&apos;ve grown</li>
              <li>Quick wins for your brand, spotted live</li>
              <li>A clear next step, with no obligation</li>
            </ul>
            <div className="hs-bk-stats">
              {STATS.slice(0, 3).map((s) => <div key={s.label}><b>{s.value}</b><span>{s.label.replace("clients", "Clients")}</span></div>)}
            </div>
            <p className="hs-bk-brands">Trusted by international brands including {BRANDS}.</p>
          </aside>
          <div className="hs-bk-main">
            <BookingPanel view={view} confirmUnsubscribe={sp.unsubscribe === "1"} unsubscribed={sp.unsubscribed === "1"} />
          </div>
        </div>
      </div>
    </section>
  );
}
