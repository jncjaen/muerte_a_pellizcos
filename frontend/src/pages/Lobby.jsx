import { useMemo, useEffect, useState } from 'react';
import { api } from '../api.js';
import { es } from '../i18n/es.js';
  const attemptRejoin = async (id) => {
    try {
      const data = await api.getRoom(id);
      if (data?.room?.is_active === 1 || data?.room?.is_active === 0) {
        navigate(`/room/${id}`);
      }
    } catch (e) {
      // Remove invalid room from history
      try {
        const historyKey = 'cardgame:roomHistory';
        const existing = JSON.parse(localStorage.getItem(historyKey) || '[]');
        const filtered = existing.filter(r => r.id !== id);
        localStorage.setItem(historyKey, JSON.stringify(filtered));
        setHistory(filtered);
      } catch {}
    }
  };
import { useNavigate } from 'react-router-dom';
import NicknameForm from '../components/NicknameForm.jsx';
import CreateRoomForm from '../components/CreateRoomForm.jsx';
import ViewRoomQuick from './ViewRoomQuick.jsx';
import { t } from '../i18n/index.js';
import JoinRoomForm from '../components/JoinRoomForm.jsx';

export default function Lobby({ nickname, onNicknameChange }) {
  const navigate = useNavigate();
  const ready = useMemo(() => Boolean(nickname?.trim()), [nickname]);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    try {
      const data = JSON.parse(localStorage.getItem('cardgame:roomHistory') || '[]');
      // Sort by lastSeen desc
      data.sort((a,b)=>b.lastSeen - a.lastSeen);
      setHistory(data);
    } catch {
      setHistory([]);
    }
  }, []);

  const handleRoomCreated = ({ roomId }) => {
    localStorage.setItem('cardgame:lastRoomId', String(roomId));
    // Add to history immediately
    try {
      const key = 'cardgame:roomHistory';
      const existing = JSON.parse(localStorage.getItem(key) || '[]');
      const idNum = Number(roomId);
      if (!existing.some(r => r.id === idNum)) {
        existing.unshift({ id: idNum, joinedAt: Date.now(), lastSeen: Date.now(), active: true });
      }
      localStorage.setItem(key, JSON.stringify(existing));
    } catch {}
    navigate(`/room/${roomId}`);
  };

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
      <header className="rounded-lg border border-slate-800 bg-slate-900/60 p-6 shadow-lg">
        <h1 className="text-3xl font-bold">Hasta Donde Puedas</h1>
  <p className="text-slate-400">{t('tagline')}</p>
        <NicknameForm nickname={nickname} onSubmit={onNicknameChange} />
      </header>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="mb-2 text-xl font-semibold">{es.createRoom}</h2>
          {ready ? (
            <CreateRoomForm nickname={nickname} onCreated={handleRoomCreated} />
          ) : (
            <p className="text-sm text-slate-400">{es.enterNicknameFirst}</p>
          )}
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="mb-2 text-xl font-semibold">{es.joinWithToken}</h2>
          {ready ? (
            <JoinRoomForm nickname={nickname} onJoined={handleRoomCreated} />
          ) : (
            <p className="text-sm text-slate-400">{es.enterNicknameFirst}</p>
          )}
          <div className="mt-4 border-t border-slate-800 pt-4">
            <h3 className="text-sm font-semibold mb-2">{t('viewMode')}</h3>
            <ViewRoomQuick />
          </div>
        </div>
      </section>

      {history.length > 0 && (
        <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="mb-3 text-xl font-semibold">Tus salas recientes</h2>
          <ul className="space-y-2">
            {history.map(h => (
              <li key={h.id} className="flex items-center justify-between gap-3 text-sm">
                <div className="flex flex-col">
                  <span className="font-semibold">{es.room} #{h.id}</span>
                  <span className="text-xs text-slate-400">{h.active ? es.active : es.inactive} • {es.lastAccess} {new Date(h.lastSeen).toLocaleTimeString()}</span>
                </div>
                <button
                  disabled={!ready || !h.active}
                  onClick={() => h.active && attemptRejoin(h.id)}
                  className="rounded bg-indigo-600 px-3 py-1 text-xs font-semibold hover:bg-indigo-500 disabled:opacity-40"
                >{es.rejoin}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
