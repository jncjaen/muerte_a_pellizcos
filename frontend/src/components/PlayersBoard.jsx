export default function PlayersBoard({ data, currentRound }) {
  const players = data?.players || [];
  const room = data?.room;
  const leader = currentRound?.leaderNickname;

  return (
    <aside className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
      <h3 className="text-lg font-semibold">Players</h3>
      {room && (
        <p className="text-xs text-slate-400">
          Token <span className="font-mono text-slate-200">{room.token}</span> · To {room.points_to_win} pts
        </p>
      )}
      <ul className="mt-4 space-y-2 text-sm">
        {players.map((player) => (
          <li
            key={player.nickname}
            className={`flex items-center justify-between rounded border px-3 py-2 ${
              leader === player.nickname
                ? 'border-amber-500/60 bg-amber-500/10'
                : 'border-slate-700'
            }`}
          >
            <div className="flex flex-col">
              <span className="font-semibold text-white">{player.nickname}</span>
              <span className="text-xs text-slate-400">
                Seat {player.seat} {player.is_host ? '· Host' : ''}
              </span>
            </div>
            <span className="text-base font-bold text-emerald-300">{player.score}</span>
          </li>
        ))}
        {players.length === 0 && <li className="text-slate-500">No players yet.</li>}
      </ul>
    </aside>
  );
}
