import Link from "next/link";
import { PUBLIC_ROUTES } from "@/config/routes";

export default function NotFound() {
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <Link href={PUBLIC_ROUTES.HOME} className="text-sm underline">
        Return to home
      </Link>
    </main>
  );
}
