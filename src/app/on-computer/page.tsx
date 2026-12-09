import { computerOnly } from "@/lib/app-web";

// Shown inside the Android app instead of a page that never opens on a phone (payroll, books, staff records, monitoring...).
// Public and static: it reads no session and no data, only the page's own path to name what was asked for.
export default async function OnComputer({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const why = (from && computerOnly(from)) || "This page";
  return (
    <main className="min-h-screen grid place-items-center p-6">
      <div className="card max-w-sm text-center space-y-3">
        <h1 className="text-lg font-bold">Open on a computer</h1>
        <p className="text-sm text-muted">{why} is kept off phones to protect private details. Open Hifi One on a computer to use it.</p>
      </div>
    </main>
  );
}
