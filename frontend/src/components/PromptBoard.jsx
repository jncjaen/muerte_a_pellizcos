export default function PromptBoard({ prompt }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Prompt</h2>
        <span className="text-xs text-slate-400">
          {prompt ? `${prompt.blanks} blank(s)` : 'Waiting for next round'}
        </span>
      </div>
      <p className="mt-3 text-xl text-slate-100">
        {prompt ? prompt.text : 'No prompt yet. Start a round to draw one.'}
      </p>
    </div>
  );
}
