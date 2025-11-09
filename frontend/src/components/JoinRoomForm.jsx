import { useState } from 'react';
import { api } from '../api.js';

export default function JoinRoomForm({ nickname, onJoined }) {
  const [form, setForm] = useState({ token: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const payload = {
        nickname,
        token: form.token,
        password: form.password
      };
      const data = await api.joinRoom(payload);
      onJoined?.(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <label className="text-sm">
        Room token
        <input
          type="text"
          value={form.token}
          maxLength={6}
          onChange={(e) => setForm((prev) => ({ ...prev, token: e.target.value }))}
          className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-3 py-2 uppercase tracking-widest"
          required
        />
      </label>
      <label className="text-sm">
        Room password
        <input
          type="password"
          value={form.password}
          onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
          className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-3 py-2"
          required
        />
      </label>
      {error && <p className="text-sm text-rose-400">{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className="rounded bg-indigo-600 px-4 py-2 text-sm font-semibold disabled:opacity-50"
      >
        {loading ? 'Joining...' : 'Join room'}
      </button>
    </form>
  );
}
