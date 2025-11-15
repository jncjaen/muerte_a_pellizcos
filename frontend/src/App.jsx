import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import Lobby from './pages/Lobby.jsx';
import Room from './pages/Room.jsx';
import ViewRoom from './pages/ViewRoom.jsx';
import Footer from './components/Footer.jsx';

const STORAGE_KEY = 'cardgame:nickname';
const LAST_ROOM_KEY = 'cardgame:lastRoomId';

export default function App() {
  const [nickname, setNickname] = useState(() => localStorage.getItem(STORAGE_KEY) || '');
  const navigate = useNavigate();

  useEffect(() => {
    if (nickname) {
      localStorage.setItem(STORAGE_KEY, nickname);
    }
  }, [nickname]);

  // Ensure we never stay on /room if nickname was lost
  useEffect(() => {
    if (!nickname && window.location.pathname.startsWith('/room')) {
      navigate('/');
    }
  }, [nickname, navigate]);

  // Auto restore last room if nickname exists and room id stored.
  useEffect(() => {
    if (nickname) {
      const lastRoom = localStorage.getItem(LAST_ROOM_KEY);
      if (lastRoom && window.location.pathname === '/') {
        navigate(`/room/${lastRoom}`);
      }
    }
  }, [nickname, navigate]);

  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex-1">
        <Routes>
          <Route
            path="/"
            element={<Lobby nickname={nickname} onNicknameChange={setNickname} />}
          />
          <Route
            path="/room/:roomId"
            element={nickname ? <Room nickname={nickname} /> : <Navigate to="/" replace />}
          />
          <Route
            path="/view/:roomId"
            element={<ViewRoom />}
          />
        </Routes>
      </div>
      <Footer />
    </div>
  );
}
