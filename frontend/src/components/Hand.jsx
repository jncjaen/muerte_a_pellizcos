export default function Hand({ cards = [], selectedIds = [], blanksRequired = 0, onToggle, onRefresh, disabled = false }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
      <div className="mb-3 flex items-center justify-between text-sm text-slate-400">
        <span>
          Hand &middot; pick {blanksRequired || '?'} card(s) &middot; {selectedIds.length} selected
        </span>
        <button
          type="button"
          onClick={onRefresh}
          disabled={disabled}
          className="text-xs uppercase tracking-wide text-indigo-400 hover:text-indigo-300 disabled:opacity-40"
        >
          Refresh hand
        </button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {cards.map((card) => {
          const picked = selectedIds.includes(card.id);
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => !disabled && onToggle?.(card)}
              disabled={disabled}
              className={`rounded border px-3 py-2 text-left text-sm transition ${
                picked ? 'border-emerald-400 bg-emerald-500/10' : 'border-slate-700 hover:border-slate-500'
              } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              {card.text}
            </button>
          );
        })}
        {cards.length === 0 && (
          <p className="col-span-2 text-sm text-slate-500">No cards loaded yet.</p>
        )}
      </div>
    </div>
  );
}
