import { useCallback, useEffect, useRef, useState } from "react";

export const REPO = "VNavodi/cloudlaunch-devops";
export const REPO_URL = `https://github.com/${REPO}`;

// Where the Deploy button sends you. Override with VITE_JENKINS_URL at build time.
export const JENKINS_URL = (import.meta.env.VITE_JENKINS_URL || "http://localhost:8081").replace(/\/$/, "");

// Shown in the sign-in help. An instance ID is not a secret: connecting needs AWS credentials.
export const INSTANCE_ID = import.meta.env.VITE_INSTANCE_ID || "i-093de3414cd01c098";
export const AWS_REGION = "ap-southeast-2";

// The first CI run that pushed images to ECR; earlier commits cannot be deployed.
const FIRST_DEPLOYABLE_RUN = 37;
export const canDeploy = (run, version) =>
  run.conclusion === "success" && run.run_number >= FIRST_DEPLOYABLE_RUN && run.head_sha !== version;

const POLL_MS = 5000;
const SERVICES_POLL_MS = 15000;
const MAX_SAMPLES = 48;
export const STATUS_TONE = { healthy: "green", degraded: "amber", down: "red", pending: "grey" };

export async function api(path, { method = "GET", body, token } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` })
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    throw new Error("The API is not responding. Check your connection and try again.");
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || `The API returned an error (${response.status}).`);
  return data;
}

// Polls the API and records the round trip measured in this browser.
export function useStatus() {
  const [state, setState] = useState({ status: null, online: null, samples: [], checkedAt: null });
  const busy = useRef(false);

  const check = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const start = performance.now();
    try {
      const status = await api("/api/status");
      const sample = { at: Date.now(), ms: Math.round(performance.now() - start) };
      setState((old) => ({
        status,
        online: true,
        samples: [...old.samples, sample].slice(-MAX_SAMPLES),
        checkedAt: sample.at
      }));
    } catch {
      setState((old) => ({ ...old, online: false, checkedAt: Date.now() }));
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    check();
    const timer = setInterval(() => { if (!document.hidden) check(); }, POLL_MS);
    return () => clearInterval(timer);
  }, [check]);

  return { ...state, check };
}

export function useServices() {
  const [services, setServices] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setServices((await api("/api/services")).services);
      setError("");
    } catch (failure) {
      setError(failure.message);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, SERVICES_POLL_MS);
    return () => clearInterval(timer);
  }, [load]);
  return { services, error, load };
}

// The password is kept for this browser tab only.
export function useAdmin() {
  const [token, setToken] = useState(() => sessionStorage.getItem("admin") || "");
  return {
    token,
    async signIn(password) {
      await api("/api/admin", { token: password });
      sessionStorage.setItem("admin", password);
      setToken(password);
    },
    signOut() {
      sessionStorage.removeItem("admin");
      setToken("");
    }
  };
}

// Public GitHub API, called from the visitor's browser: 60 requests an hour.
export function useRuns() {
  const [state, setState] = useState({ runs: null, error: "", loading: true });

  const load = useCallback(async () => {
    setState((old) => ({ ...old, loading: true }));
    try {
      const response = await fetch(
        `https://api.github.com/repos/${REPO}/actions/workflows/ci.yml/runs?branch=main&per_page=8`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!response.ok) {
        throw new Error([403, 429].includes(response.status)
          ? "GitHub's hourly request limit is used up. Try again later."
          : `GitHub returned an error (${response.status}).`);
      }
      setState({ runs: (await response.json()).workflow_runs, error: "", loading: false });
    } catch (failure) {
      const error = failure.message.startsWith("GitHub") ? failure.message : "GitHub could not be reached.";
      setState((old) => ({ ...old, error, loading: false }));
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  return { ...state, load };
}

export const title = (text) => text && text[0].toUpperCase() + text.slice(1);
export const isCommit = (version) => /^[0-9a-f]{40}$/.test(version || "");
export const shortVersion = (version) => (isCommit(version) ? version.slice(0, 7) : version);

export function duration(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

export function ago(date) {
  const seconds = (Date.now() - new Date(date)) / 1000;
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export const dateTime = (date) =>
  new Date(date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
