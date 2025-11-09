import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { createSocket, attachGameListeners } from '../ws.js';
import PromptBoard from '../components/PromptBoard.jsx';
import Hand from '../components/Hand.jsx';
import JudgingPanel from '../components/JudgingPanel.jsx';
import PlayersBoard from '../components/PlayersBoard.jsx';
import { es } from '../i18n/es.js';

export default function Room({ nickname }) {
  const { roomId } = useParams();
  const navigate = useNavigate();

  const [roomState, setRoomState] = useState(null);
  const [currentRound, setCurrentRound] = useState(null);
  const [hand, setHand] = useState([]);
  const [selectedFillIds, setSelectedFillIds] = useState([]);
  const [judgingOptions, setJudgingOptions] = useState([]);
  const [statusMessage, setStatusMessage] = useState('');
  const [socket, setSocket] = useState(null);
  const [roundMeta, setRoundMeta] = useState(null); // {roundId, roundNo, leaderNickname, prompt, state, submissionsCount}
  const [gameEnded, setGameEnded] = useState(false);
  const [mySubmission, setMySubmission] = useState(null); // { roundId, submissionId, texts }
  const [winnerReveal, setWinnerReveal] = useState(null); // { roundId, submissionId, winnerNickname, texts }
  const [deadline, setDeadline] = useState(null); // { roundId, phase, deadline }
  const [nowTs, setNowTs] = useState(Date.now());
  const [voidInfo, setVoidInfo] = useState(null); // { roundId, reason }

  const cardsPerHand = roomState?.room?.cards_per_hand ?? 5;

  const loadRoom = useCallback(async () => {
    if (!roomId) return;
    try {
      const data = await api.getRoom(roomId);
      setRoomState(data);
    } catch (err) {
      console.error('Failed to load room', err);
      // If not found or proxy error -> redirect gracefully
      if (err.code === 404 || err.isProxyError) {
        navigate('/');
      } else {
        setStatusMessage(`Room load error: ${err.message}`);
      }
    }
  }, [navigate, roomId]);

  const loadHand = useCallback(async () => {
    try {
      const cards = await api.listFills(cardsPerHand * 2);
      setHand(cards);
      setSelectedFillIds([]);
    } catch (err) {
      console.error(err);
    }
  }, [cardsPerHand]);

  useEffect(() => {
    loadRoom();
  }, [loadRoom]);

  useEffect(() => {
    if (!nickname || !roomId) return;
    const s = createSocket({ nickname, roomId });

    const detach = attachGameListeners(s, {
      onRoomState: (data) => setRoomState(data),
      onRoundCreated: (payload) => {
        setCurrentRound(payload);
        setRoundMeta(m => ({ ...(m||{}), roundId: payload.roundId, roundNo: payload.roundNo, leaderNickname: payload.leaderNickname, prompt: payload.prompt, state: 'submitting', submissionsCount: 0 }));
        setStatusMessage(`Ronda #${payload.roundNo} iniciada por ${payload.leaderNickname}`);
      },
      onRoundState: (rs) => {
        setRoundMeta(m => ({ ...(m||{}), ...rs }));
        setStatusMessage(`Round state: ${rs.state} | submissions: ${rs.submissionsCount}/${rs.expectedSubmissions}`);
      },
      onHandState: ({ cards }) => {
        setHand(cards || []);
      },
      onJudgingOptions: ({ options }) => {
        setJudgingOptions(options || []);
        setStatusMessage('Judging options ready.');
      },
      onJudgingResult: ({ winnerNickname, texts, submissionId, roundId }) => {
        setJudgingOptions([]);
        setWinnerReveal({ winnerNickname, texts, submissionId, roundId });
        setStatusMessage(`Ganador: ${winnerNickname}`);
        loadRoom();
      },
      onGameEnd: ({ winner }) => {
        setStatusMessage(`Game finished! Winner: ${winner}`);
        setGameEnded(true);
        localStorage.removeItem('cardgame:lastRoomId');
      }
    });
    s.on('round:deadline', (d) => {
      setDeadline(d);
    });
    s.on('round:void', (v) => {
      setVoidInfo(v);
      if (roundMeta && v.roundId === roundMeta.roundId) {
        setRoundMeta(m => m ? { ...m, state: 'void' } : m);
      }
      setStatusMessage('Round voided: ' + (v.reason || 'timeout'));
    });
    s.on('error', (msg) => {
      setStatusMessage(`Error: ${msg}`);
    });
    s.on('disconnect', () => setStatusMessage('Socket disconnected.'));
    s.on('connect_error', (err) => setStatusMessage(`Socket error: ${err.message}`));

    s.connect();
    setSocket(s);
    return () => {
      detach();
      s.removeAllListeners();
      s.disconnect();
      setSocket(null);
    };
  }, [loadRoom, nickname, roomId]);

  // ticking for countdown
  useEffect(() => {
    const id = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (roomState) {
      loadHand();
      try {
        const historyKey = 'cardgame:roomHistory';
        const existing = JSON.parse(localStorage.getItem(historyKey) || '[]');
        const roomIdNum = Number(roomState.room?.id);
        if (roomIdNum && !existing.some(r => r.id === roomIdNum)) {
          existing.push({ id: roomIdNum, joinedAt: Date.now(), lastSeen: Date.now(), active: roomState.room?.is_active === 1 });
        } else if (roomIdNum) {
          for (const r of existing) {
            if (r.id === roomIdNum) { r.lastSeen = Date.now(); r.active = roomState.room?.is_active === 1; }
          }
        }
        localStorage.setItem(historyKey, JSON.stringify(existing));
      } catch {}
    }
  }, [loadHand, roomState]);

  const blanksRequired = (roundMeta?.prompt?.blanks) ?? (currentRound?.prompt?.blanks ?? 0);

  const hasSelectedAll = useMemo(
    () => blanksRequired > 0 && selectedFillIds.length === blanksRequired,
    [blanksRequired, selectedFillIds.length]
  );
  const canStartRound = !gameEnded && (!roundMeta || ['revealed','ended','void'].includes(roundMeta.state));
  const canSubmit = !gameEnded && roundMeta && roundMeta.state === 'submitting' && hasSelectedAll && roundMeta.leaderNickname !== nickname;

  const handleToggleFill = (card) => {
    setSelectedFillIds((prev) => {
      if (prev.includes(card.id)) {
        return prev.filter((id) => id !== card.id);
      }
      if (blanksRequired && prev.length >= blanksRequired) {
        return prev;
      }
      return [...prev, card.id];
    });
  };

  const handleSubmitPlay = () => {
    if (!socket || !currentRound) return;
    if (!hasSelectedAll) {
      setStatusMessage(`Elige ${blanksRequired} carta(s) de relleno.`);
      return;
    }
    socket.emit('submission:send', {
      roomId: Number(roomId),
      roundId: currentRound.roundId,
      chosenFillIds: selectedFillIds,
      promptBlanks: blanksRequired
    });
    setStatusMessage('Submission sent.');
    setSelectedFillIds([]);
  };

  const handleStartRound = () => {
    socket?.emit('round:start', { roomId: Number(roomId) });
  };

  const handlePickWinner = ({ submissionId }) => {
    if (!currentRound) return;
    socket?.emit('judging:pick', {
      roomId: Number(roomId),
      roundId: currentRound.roundId,
      submissionId
    });
  };

  const handleLeaveRoom = () => {
    if (socket) {
      socket.emit('room:leave', { roomId: Number(roomId) });
      // Clear persisted last room to avoid auto rejoin
      localStorage.removeItem('cardgame:lastRoomId');
      // Optionally disconnect socket to stop further events
      socket.disconnect();
    }
    navigate('/');
  };

  const handleEndGame = () => {
    socket?.emit('room:end', { roomId: Number(roomId) });
  };

  useEffect(() => {
    if (!socket) return;
    const idToText = new Map(hand.map(c => [c.id, c.text]));
    socket.on('submission:confirm', ({ roundId, submissionId, chosenFillIds }) => {
      setMySubmission({ roundId, submissionId, texts: chosenFillIds.map(id => idToText.get(id) || '') });
    });
    socket.on('submission:rehydrate', ({ roundId, submissionId, chosenFillIds }) => {
      const map = new Map(hand.map(c => [c.id, c.text]));
      setMySubmission({ roundId, submissionId, texts: chosenFillIds.map(id => map.get(id) || '') });
    });
    return () => {
      socket.off('submission:confirm');
      socket.off('submission:rehydrate');
    };
  }, [hand, socket]);

  const currentLeader = currentRound?.leaderNickname;
  const roundState = statusMessage.includes('Round state') ? null : null; // placeholder
  const isGameEnded = /Game finished!/i.test(statusMessage);

  // Redirect if user was removed from players (after leave or kicked/end)
  useEffect(() => {
    if (roomState && nickname) {
      const stillThere = roomState.players?.some(p => p.nickname === nickname);
      if (!stillThere && !gameEnded) {
        navigate('/');
      }
    }
  }, [roomState, nickname, navigate, gameEnded]);

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold">Room #{roomId}</h1>
          <span className="text-sm text-slate-400">Conectado como {nickname}</span>
        </div>
        {roundMeta && (
          <div className="text-xs text-slate-300">Phase: <span className="font-semibold uppercase">{roundMeta.state}</span></div>
        )}
        {statusMessage && <p className="text-sm text-emerald-400">{statusMessage}</p>}
        {deadline && roundMeta?.roundId === deadline.roundId && (
          <p className="text-xs text-slate-400">
            {deadline.phase === 'submitting' ? 'Tiempo para enviar:' : 'Tiempo para juzgar:'}{' '}
            <span className="font-semibold">
              {Math.max(0, Math.ceil((deadline.deadline - nowTs) / 1000))}s
            </span>
          </p>
        )}
        {voidInfo && voidInfo.roundId === roundMeta?.roundId && (
          <p className="text-xs text-red-400">Ronda anulada ({voidInfo.reason || 'tiempo'})</p>
        )}
        <div className="flex gap-3">
          <button
            type="button"
            className="rounded bg-indigo-600 px-4 py-2 text-sm font-semibold hover:bg-indigo-500 disabled:opacity-40"
            onClick={handleStartRound}
            disabled={!canStartRound}
          >
            Iniciar ronda
          </button>
          <button
            type="button"
            className="rounded bg-slate-700 px-4 py-2 text-sm font-semibold hover:bg-slate-600"
            onClick={handleLeaveRoom}
          >
            Salir de la sala
          </button>
          {roomState?.players?.find(p => p.nickname === nickname && p.is_host === 1) && (
            <button
              type="button"
              className="rounded bg-red-600 px-4 py-2 text-sm font-semibold hover:bg-red-500 disabled:opacity-40"
              onClick={handleEndGame}
              disabled={gameEnded}
            >
              Terminar partida
            </button>
          )}
        </div>
      </header>

      <section className="grid gap-6 md:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-6">
          <PromptBoard prompt={currentRound?.prompt} />

          <Hand
            cards={hand}
            selectedIds={selectedFillIds}
            blanksRequired={blanksRequired}
            onToggle={handleToggleFill}
            onRefresh={() => socket?.emit('hand:request', { roomId: Number(roomId) })}
            disabled={roundMeta?.leaderNickname === nickname || roundMeta?.state !== 'submitting' || gameEnded}
          />

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSubmitPlay}
              disabled={!canSubmit}
              className="rounded bg-emerald-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Enviar jugada
            </button>
          </div>

          {judgingOptions.length > 0 && (
            <JudgingPanel
              options={judgingOptions}
              onPick={handlePickWinner}
            />
          )}

          {mySubmission && mySubmission.roundId === currentRound?.roundId && (
            <div className="rounded border border-emerald-600/40 bg-emerald-900/10 p-3 text-sm text-emerald-200">
              <p className="font-semibold mb-2">Tu jugada:</p>
              <ul className="list-disc pl-5">
                {mySubmission.texts.map((t,i)=>(<li key={i}>{t}</li>))}
              </ul>
            </div>
          )}
          {winnerReveal && winnerReveal.roundId === currentRound?.roundId && (
            <div className="rounded border border-amber-600/40 bg-amber-900/10 p-3 text-sm text-amber-200">
              <p className="font-semibold mb-2">Ganador de la ronda: {winnerReveal.winnerNickname}</p>
              <ul className="list-disc pl-5">
                {winnerReveal.texts.map((t,i)=>(<li key={i}>{t}</li>))}
              </ul>
            </div>
          )}
          {roundMeta?.state === 'revealed' && !gameEnded && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => socket?.emit('round:next', { roomId: Number(roomId) })}
                className="rounded bg-indigo-700 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-600"
              >Siguiente ronda</button>
            </div>
          )}
        </div>

        <PlayersBoard data={roomState} currentRound={currentRound} />
      </section>
    </main>
  );
}
