import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { landsOnMyWeek } from "@/lib/my-week";

export const dynamic = "force-dynamic";

// Where a staff member lands after signing in (Asad, 2026-12-18): delivery staff on My week, everyone who works with sales,
// HR, money or the whole business on the dashboard, where My day sits. Outside the (app) group so no menu renders on the
// way; it holds no data and both screens check again.
export default async function Home(): Promise<never> {
  const user = await requireUser();
  redirect(landsOnMyWeek(user.permissions) ? "/me/week" : "/dashboard");
}
