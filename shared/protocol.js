const COLORS = ["red", "blue", "green", "yellow", "purple"];

const CLIENT_EVENTS = {
  CREATE_ROOM: "create_room",
  JOIN_ROOM: "join_room",
  START_MATCH: "start_match",
  SELECT_COLOR: "select_color",
  FLAP: "flap",
  STATE_UPDATE: "state_update",
  PLAYER_DEAD: "player_dead"
};

const SERVER_EVENTS = {
  ROOM_CREATED: "room_created",
  ROOM_JOINED: "room_joined",
  ROOM_READY: "room_ready",
  START_MATCH: "start_match",
  PLAYER_UPDATE: "player_update",
  PLAYER_LEFT: "player_left",
  MATCH_RESULT: "match_result",
  ERROR: "error"
};

function safeParse(raw) {
  try {
    return JSON.parse(raw);
  } catch (error) {
    return null;
  }
}

function isValidColor(color) {
  return COLORS.includes(color);
}

module.exports = {
  COLORS,
  CLIENT_EVENTS,
  SERVER_EVENTS,
  safeParse,
  isValidColor
};
