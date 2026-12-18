import PageSkeleton from "@/components/ui/PageSkeleton";

// Shown at once while My day and the other My space screens load
export default function Loading() {
  return <PageSkeleton variant="home" stats={0} />;
}
