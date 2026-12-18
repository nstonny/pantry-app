/** Loading skeleton for every panel screen. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="skeleton h-7 w-48" />
      <div className="card mt-4 divide-y divide-rule">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center justify-between p-4">
            <div className="skeleton h-4 w-40" />
            <div className="skeleton h-4 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}
