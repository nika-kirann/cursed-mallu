import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <div className="wrap pt-24">
      <h1 className="title text-6xl">This path leads nowhere</h1>
      <p className="mt-4 text-lg text-dust">The page you were looking for isn't here.</p>
      <Link to="/" className="btn btn-main mt-8">
        Back to the start
      </Link>
    </div>
  );
}
