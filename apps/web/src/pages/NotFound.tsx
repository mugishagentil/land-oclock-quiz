import { Link } from "react-router";
import { PlayShell } from "../components/ui";

export function NotFound() {
  return (
    <PlayShell>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-3xl font-bold">Page not found</h1>
        <Link to="/" className="text-brand underline underline-offset-4">
          Back to join page
        </Link>
      </div>
    </PlayShell>
  );
}
