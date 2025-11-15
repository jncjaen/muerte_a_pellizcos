import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api.js';
import { createSocket, attachGameListeners } from '../ws.js';
import { t, translateState } from '../i18n/index.js';

export default function ViewRoom() {
  const { roomId } = useParams();
  const [roomState, setRoomState] = useState(null);
  const [roundMeta, setRoundMeta] = useState(null);
  const [judgingOptions, setJudgingOptions] = useState([]);
  const [winnerReveal, setWinnerReveal] = useState(null);
  const [deadline, setDeadline] = useState(null);
  const [nowTs, setNowTs] = useState(Date.now());
  const [voidInfo, setVoidInfo] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    if (!roomId) return;
    api.getRoom(roomId).then(setRoomState).catch(e => setStatusMessage(e.message));
  }, [roomId]);

  useEffect(() => {
    if (!roomId) return;
    const nickname = `spectator-${Math.random().toString(36).slice(2,8)}`;
    const s = createSocket({ nickname, roomId, spectator: true });
    const detach = attachGameListeners(s, {
      onRoomState: (data) => setRoomState(data),
      onRoundCreated: (payload) => {
        setRoundMeta(m => ({ ...(m||{}), roundId: payload.roundId, roundNo: payload.roundNo, leaderNickname: payload.leaderNickname, prompt: payload.prompt, state: 'submitting', submissionsCount: 0 }));
      },
      onRoundState: (rs) => setRoundMeta(m => ({ ...(m||{}), ...rs })),
      onJudgingOptions: ({ options }) => setJudgingOptions(options || []),
      onJudgingResult: ({ winnerNickname, texts, submissionId, roundId }) => {
        setJudgingOptions([]);
        setWinnerReveal({ winnerNickname, texts, submissionId, roundId });
      },
      onGameEnd: ({ winner }) => setStatusMessage(t('gameFinishedWinner', winner))
    });
    s.on('round:deadline', setDeadline);
    s.on('round:void', v => setVoidInfo(v));
    s.on('error', msg => setStatusMessage(`${t('errorPrefix')}: ${msg}`));
    s.connect();
    return () => { detach(); s.removeAllListeners(); s.disconnect(); };
  }, [roomId]);

  useEffect(() => {
    const id = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <main className="mx-auto max-w-6xl p-6 flex flex-col gap-6">
      <header className="rounded border border-slate-800 bg-slate-900/60 p-4 flex flex-col gap-2">
        <h1 className="text-2xl font-bold">{t('viewMode')} · {t('viewingAsSpectator', roomId)}</h1>
        {roundMeta && (
          <p className="text-xs text-slate-300">{t('phase')}: <span className="font-semibold uppercase">{translateState(roundMeta.state)}</span></p>
        )}
        {statusMessage && <p className="text-sm text-emerald-400">{statusMessage}</p>}
        {deadline && roundMeta?.roundId === deadline.roundId && (
          <p className="text-xs text-slate-400">
            {deadline.phase === 'submitting' ? t('timeToSubmit') : t('timeToJudge')}: <span className="font-semibold">{Math.max(0, Math.ceil((deadline.deadline - nowTs)/1000))}s</span>
          </p>
        )}
        {voidInfo && voidInfo.roundId === roundMeta?.roundId && (
          <p className="text-xs text-red-400">{t('roundVoidedReason', voidInfo.reason)}</p>
        )}
      </header>
      <section className="grid gap-6 md:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-6">
          <div className="rounded border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-xl font-semibold mb-2">{t('prompt')}</h2>
            <p className="text-sm text-slate-400">{roundMeta?.prompt ? `${roundMeta.prompt.blanks} ${t('blanks', roundMeta.prompt.blanks)}` : t('waitingNextRound')}</p>
            <p className="mt-3 text-xl text-slate-100">{roundMeta?.prompt?.text || t('noPromptYet')}</p>
          </div>
          {judgingOptions.length > 0 && (
            <div className="rounded border border-amber-600/40 bg-amber-900/10 p-5">
              <h3 className="text-lg font-semibold text-amber-300 mb-2">{t('judgingPanel')}</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {judgingOptions.map(o => (
                  <div key={o.submissionId} className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
                    <ul className="list-disc pl-4 mb-1">
                      {(o.texts || o.chosen_fill_ids || []).map((text,i)=>(<li key={i}>{String(text)}</li>))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
          {winnerReveal && winnerReveal.roundId === roundMeta?.roundId && (
            <div className="rounded border border-emerald-600/40 bg-emerald-900/10 p-5">
              <h3 className="text-lg font-semibold text-emerald-300 mb-2">{t('roundWinner')}: {winnerReveal.winnerNickname}</h3>
              <ul className="list-disc pl-5 text-sm text-emerald-100">
                {winnerReveal.texts.map((t,i)=>(<li key={i}>{t}</li>))}
              </ul>
            </div>
          )}
        </div>
        <aside className="rounded border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="text-lg font-semibold mb-2">{t('players')}</h2>
          <ul className="space-y-2 text-sm">
            {(roomState?.players||[]).map(p => (
              <li key={p.nickname} className={`flex items-center justify-between rounded border px-3 py-2 ${roundMeta?.leaderNickname===p.nickname?'border-amber-500/60 bg-amber-500/10':'border-slate-700'}`}>
                <span className="font-semibold text-white">{p.nickname}</span>
                <span className="text-base font-bold text-emerald-300">{p.score}</span>
              </li>
            ))}
          </ul>
        </aside>
      </section>
    </main>
  );
}