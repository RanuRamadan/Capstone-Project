(function () {
  "use strict";

  const API_BASE = "http://localhost:3000";
  const TOKEN_KEY = "sigap-auth-token";
  const USER_KEY = "sigap-auth-user";

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || "";
  }

  function getUser() {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY) || "null");
    } catch {
      return null;
    }
  }

  function setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    sessionStorage.removeItem("sigap-admin-auth");
  }

  function homeByRole(role) {
    return role === "petugas" ? "petugas.html" : "admin.html";
  }

  async function authFetch(path, options = {}) {
    const token = getToken();
    const headers = new Headers(options.headers || {});
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const url = path.startsWith("http") ? path : `${API_BASE}${path}`;
    const res = await fetch(url, { ...options, headers });

    if (res.status === 401) {
      clearSession();
      if (!window.location.pathname.endsWith("login.html")) {
        window.location.href = "login.html";
      }
    }
    return res;
  }

  async function guardPage(allowedRoles = []) {
    const token = getToken();
    if (!token) {
      window.location.href = "login.html";
      return null;
    }

    try {
      const res = await authFetch("/api/auth/me");
      const json = await res.json();
      if (!res.ok || !json.user) {
        clearSession();
        window.location.href = "login.html";
        return null;
      }

      setSession(token, json.user);

      if (allowedRoles.length && !allowedRoles.includes(json.user.role)) {
        window.location.href = homeByRole(json.user.role);
        return null;
      }
      return json.user;
    } catch {
      return getUser();
    }
  }

  async function logout() {
    const token = getToken();
    try {
      if (token) {
        await fetch(`${API_BASE}/api/auth/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } catch (_) {}
    clearSession();
    window.location.href = "login.html";
  }

  window.API_BASE = API_BASE;
  window.SigapAuth = {
    API_BASE,
    getToken,
    getUser,
    setSession,
    clearSession,
    homeByRole,
    authFetch,
    guardPage,
    logout,
  };
})();
