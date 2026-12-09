// A page opened before a new version of Hifi One went live still holds the old version's buttons and code files.
// Pressing one then fails with one of these errors; reloading the page fixes it.
export function isStaleVersionError(e: { name?: string; message?: string } | null | undefined): boolean {
  if (!e) return false;
  const msg = e.message ?? "";
  return e.name === "UnrecognizedActionError" || e.name === "ChunkLoadError"
    || /Server Action ".*" was not found on the server/.test(msg)
    || /Failed to find Server Action/.test(msg)
    || /Loading (CSS )?chunk [\w-]+ failed/.test(msg);
}
