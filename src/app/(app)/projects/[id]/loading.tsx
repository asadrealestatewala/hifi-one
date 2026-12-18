import PageSkeleton from "@/components/ui/PageSkeleton";

// Shown at once while a project page loads, shaped like its header, tabs and board
export default function Loading() {
  return <PageSkeleton variant="detail" />;
}
