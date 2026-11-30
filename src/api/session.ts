const key = "hcdmap-session";

export function authorization(): Record<string, string> {
  const token = sessionStorage.getItem(key);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function setSession(token?: string) {
  if (token) sessionStorage.setItem(key, token);
  else sessionStorage.removeItem(key);
}

export function expireSession() {
  setSession();
  if (location.pathname !== "/login") {
    const redirect = location.pathname + location.search + location.hash;
    location.replace(`/login?redirect=${encodeURIComponent(redirect)}`);
  }
}
