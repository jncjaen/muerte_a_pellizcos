import { t } from '../i18n';

export default function PromptBoard({
  prompt,
  leaderNickname,
  roundState,
  judgingOptions = [],
  canPick = false,
  onPick,
  mySubmission,
  currentRoundId,
  winnerReveal
}) {
  const hasPrompt = !!prompt;
  const showJudge = hasPrompt && leaderNickname && ['submitting','judging','revealed'].includes(roundState);
  const isJudgingPhase = roundState === 'judging';

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{t('prompt')}</h2>
        <span className="text-xs text-slate-400">
          {hasPrompt ? t('blanks', prompt.blanks) : t('waitingNextRound')}
        </span>
      </div>
      <p className="mt-3 text-xl text-slate-100">
        {hasPrompt ? prompt.text : t('waitingPlayers')}
      </p>
      {showJudge && (
        <p className="mt-2 text-sm text-indigo-300">{t('currentJudge', leaderNickname)}</p>
      )}

      {isJudgingPhase && (
        <div className="mt-4 rounded border border-amber-600/40 bg-amber-900/10 p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-base font-semibold text-amber-300">{t('judgingPanel')}</h3>
            <span className="text-xs text-amber-200/70">{t('judgingSelect')}</span>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {judgingOptions.map((option) => (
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
                    {t('pickAsWinner')}
                  </button>
                ) : (
                  <p className="text-xs text-amber-200/60 italic">Esperando decisión del juez...</p>
                )}
              </div>
            ))}
            {judgingOptions.length === 0 && (
              <p className="col-span-2 text-sm text-amber-200/70">{t('noSubmissions')}</p>
            )}
          </div>
        </div>
      )}

      {mySubmission && mySubmission.roundId === currentRoundId && (
        <div className="mt-4 rounded border border-emerald-600/40 bg-emerald-900/10 p-4 text-sm text-emerald-200">
          <p className="font-semibold mb-2">{t('yourSubmission')}</p>
          <ul className="list-disc pl-5">
            {mySubmission.texts.map((t,i)=>(<li key={i}>{t}</li>))}
          </ul>
        </div>
      )}

      {winnerReveal && winnerReveal.roundId === currentRoundId && (
        <div className="mt-4 rounded border border-amber-600/40 bg-amber-900/10 p-4 text-sm text-amber-200">
          <p className="font-semibold mb-2">{t('roundWinner')}: {winnerReveal.winnerNickname}</p>
          <ul className="list-disc pl-5">
            {winnerReveal.texts.map((t,i)=>(<li key={i}>{t}</li>))}
          </ul>
        </div>
      )}
    </div>
  );
}
