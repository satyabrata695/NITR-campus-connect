"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-6 text-center"
    >
      <h2 className="text-lg font-semibold">Something went wrong</h2>
      <button
        type="button"
        onClick={() => reset()}
        className="rounded border px-4 py-2 text-sm"
      >
        Try again
      </button>
    </div>
  );
}
