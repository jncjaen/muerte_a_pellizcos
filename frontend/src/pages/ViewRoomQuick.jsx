import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { t } from '../i18n/index.js';

export default function ViewRoomQuick() {
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleView = async (e) => {
    e.preventDefault();
    if (!token.trim()) return;
    setLoading(true); setError('');
    try {
      const data = await api.getRoomByToken(token.trim());
      navigate(`/view/${data.room.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleView} className="flex flex-col gap-3 text-sm">
      <label>
        {t('roomToken')}
        <input
          type="text"
          value={token}
          maxLength={6}
          onChange={(e) => setToken(e.target.value.toUpperCase())}
          className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-3 py-2 uppercase tracking-widest"
          required
        />
      </label>
      {error && <p className="text-rose-400">{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className="rounded bg-indigo-600 px-4 py-2 font-semibold disabled:opacity-50"
      >{loading ? '...' : t('viewRoom')}</button>
    </form>
  );
}