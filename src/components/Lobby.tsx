import React, { useState, type FormEvent, type JSX } from 'react';
import { useNavigate } from 'react-router-dom';
import '../styles/lobby.css';

function Lobby(): JSX.Element {
  const [inviteCode, setInviteCode] = useState<string>('');
  const navigate = useNavigate();

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (inviteCode) {
      navigate(`/room/${inviteCode}`);
    }
  };

  return (
    <main id="lobby-container">
      <div id="form-container">
        <div id="form__container__header">
          <p>👋 Create OR Join a Room</p>
        </div>
        <div id="form__content__wrapper">
          <form id="join-form" onSubmit={handleSubmit}>
            <input
              type="text"
              name="invite_link"
              required
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Enter room code"
            />
            <input type="submit" value="Join Room" />
          </form>
        </div>
      </div>
    </main>
  );
}

export default Lobby;