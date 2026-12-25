import { PageHeader } from '../components/ui';

/** Screens whose API module is still on the roadmap. */
export function PlaceholderPage({ title, phase }: { title: string; phase: string }) {
  return (
    <>
      <PageHeader title={title} />
      <div className="card grid place-items-center p-16 text-center">
        <p className="font-medium text-slate-700">{title} ships in {phase}</p>
        <p className="mt-1 max-w-md text-sm text-slate-500">
          The data model and API routes are already designed — see docs/roadmap.md for what lands when.
        </p>
      </div>
    </>
  );
}
