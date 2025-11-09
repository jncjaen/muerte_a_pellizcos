import { useState } from 'react';

export default function NicknameForm({ nickname, onSubmit }) {
  const [value, setValue] = useState(nickname || '');

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!value.trim()) return;
    onSubmit(value.trim());
  };

  return (
    <form onSubmit={handleSubmit} className="mt-4 flex gap-3">
      <input
        className="flex-1 rounded border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white placeholder-slate-500"
        placeholder="Choose a nickname"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button
        type="submit"
        className="rounded bg-emerald-600 px-4 py-2 text-sm font-semibold hover:bg-emerald-500"
      >
        Save
      </button>
    </form>
  );
}
