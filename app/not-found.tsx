import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-page flex min-h-[60vh] items-center justify-center py-10">
      <div className="surface max-w-md p-6 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">404</p>
        <h1 className="mt-2 text-xl font-semibold">Not found</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">The page or project you requested does not exist.</p>
        <Link href="/" className="btn btn-primary mt-4">Back to Today</Link>
      </div>
    </div>
  );
}
