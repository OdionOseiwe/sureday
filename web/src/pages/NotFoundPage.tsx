import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <>
      <h1 className="text-5xl">There's no page here</h1>
      <p className="mt-3">Check the link, or <Link to="/" className="underline underline-offset-4">go to the start</Link>.</p>
    </>
  );
}
