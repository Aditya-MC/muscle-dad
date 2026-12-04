import { Link } from 'react-router-dom';
import { Mascot } from '../components/Mascot';
import { useCopy } from '../lib/copy';

export default function NotFoundPage() {
  const copy = useCopy();
  return (
    <div className="flex flex-col items-center gap-4 pt-10 text-center">
      <Mascot className="h-32 w-32" />
      <h1 className="text-3xl">{copy.notFound}</h1>
      <Link
        to="/today"
        className="inline-flex min-h-11 items-center font-semibold text-accent-fg underline"
      >
        Back to today
      </Link>
    </div>
  );
}
