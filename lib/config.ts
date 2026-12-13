export const TOPIC_PREFIX = "bingground/v1/";
export const MAX_PEOPLE = 20;
export const MIN_WEIGHT = 0.1;
export const MAX_WEIGHT = 100;

export const BROKERS = [
  { key: "emqx", name: "EMQX", url: "wss://broker.emqx.io:8084/mqtt" },
  { key: "hivemq", name: "HiveMQ", url: "wss://broker.hivemq.com:8884/mqtt" },
  { key: "mosquitto", name: "Mosquitto", url: "wss://test.mosquitto.org:8081/mqtt" },
] as const;

export const PALETTE = [
  "#234FE3", "#E04F26", "#137A54", "#D98200", "#7B3FE4", "#0E7490", "#C92A42", "#3B5BDB", "#B45309", "#0F766E",
  "#A21CAF", "#1D4ED8", "#BE185D", "#4D7C0F", "#6D28D9", "#0369A1", "#B91C1C", "#15803D", "#9333EA", "#C2410C",
] as const;
