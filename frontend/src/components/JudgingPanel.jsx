export default function JudgingPanel({ options = [], onPick, canPick = false }) {
  return (
    <div className="rounded-lg border border-amber-600/40 bg-amber-900/10 p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-lg font-semibold text-amber-300">Judging panel</h3>
        <span className="text-xs text-amber-200/70">Select the winning submission</span>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {options.map((option) => (
          <div
            key={option.submissionId}
            className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-100"
          >
            <ul className="mb-2 list-disc pl-4">
              {(option.texts || option.chosen_fill_ids || []).map((text, idx) => (
                <li key={`${option.submissionId}-${idx}`}>{String(text)}</li>
              ))}
            </ul>
            {canPick ? (
              <button
                type="button"
                onClick={() => onPick?.({ submissionId: option.submissionId })}
                className="rounded bg-amber-500/80 px-3 py-1 text-xs font-semibold text-amber-950 disabled:opacity-50"
              >
                Pick as winner
              </button>
            ) : (
              <p className="text-xs text-amber-200/60 italic">Esperando decisión del juez...</p>
            )}
          </div>
        ))}
        {options.length === 0 && (
          <p className="col-span-2 text-sm text-amber-200/70">No submissions yet.</p>
        )}
      </div>
    </div>
  );
}
