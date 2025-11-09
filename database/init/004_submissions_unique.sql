-- Prevent duplicate submissions by same player in a round
ALTER TABLE submissions
  ADD UNIQUE KEY uniq_round_player (round_id, player_nickname);
