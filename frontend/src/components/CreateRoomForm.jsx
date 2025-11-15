import { useState } from 'react';
import { api } from '../api.js';

export default function CreateRoomForm({ nickname, onCreated }) {
  const [form, setForm] = useState({
    pointsToWin: 3,
    cardsPerHand: 5,
    password: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const payload = {
        nickname,
        pointsToWin: Number(form.pointsToWin),
        cardsPerHand: Number(form.cardsPerHand),
        password: form.password
      };
      const data = await api.createRoom(payload);
      onCreated?.(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <label className="text-sm">
  Points to win (min 1)
        <input
          type="number"
          min="1"
          max="20"
          value={form.pointsToWin}
          onChange={(e) => updateField('pointsToWin', e.target.value)}
          className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-3 py-2"
        />
      </label>
      <label className="text-sm">
  Cards per hand (min 5)
        <input
          type="number"
          min="5"
          max="10"
          value={form.cardsPerHand}
          onChange={(e) => updateField('cardsPerHand', e.target.value)}
          className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-3 py-2"
        />
      </label>
      <label className="text-sm">
        Room password
        <input
          type="password"
          value={form.password}
          onChange={(e) => updateField('password', e.target.value)}
          className="mt-1 w-full rounded border border-slate-700 bg-slate-800 px-3 py-2"
          required
        />
      </label>
      {error && <p className="text-sm text-rose-400">{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className="rounded bg-emerald-600 px-4 py-2 text-sm font-semibold disabled:opacity-50"
      >
        {loading ? 'Creating...' : 'Create room'}
      </button>
    </form>
  );
}
