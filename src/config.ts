const apiOrigin =
  process.env.REACT_APP_API_URL ||
  (process.env.NODE_ENV === "production" ? window.location.origin : "http://localhost:4001");

export const config = {
  development: false,
  debug: true,
  appKey: "crash-0.1.0",
  api: `${apiOrigin}/api`,
  wss: apiOrigin,
};
