-- Hand management and unique card usage tracking
-- Creates player_hand: current cards in each player's hand
-- Creates room_used_fill: tracks fill cards already consumed in a room so they are not reused

CREATE TABLE IF NOT EXISTS player_hand (
  room_id BIGINT UNSIGNED NOT NULL,
  nickname VARCHAR(64) NOT NULL,
  fill_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (room_id, nickname, fill_id),
  CONSTRAINT fk_hand_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_hand_fill FOREIGN KEY (fill_id) REFERENCES cards_fill(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS room_used_fill (
  room_id BIGINT UNSIGNED NOT NULL,
  fill_id BIGINT UNSIGNED NOT NULL,
  used_in_round BIGINT UNSIGNED DEFAULT NULL,
  PRIMARY KEY (room_id, fill_id),
  CONSTRAINT fk_used_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_used_fill FOREIGN KEY (fill_id) REFERENCES cards_fill(id) ON DELETE CASCADE
) ENGINE=InnoDB;
