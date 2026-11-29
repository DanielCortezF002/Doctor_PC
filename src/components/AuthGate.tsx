"use client";

import { useState, useEffect, useRef, type FormEvent } from "react";
import {
  signIn,
  signUp,
  signOut,
  refreshSession,
  type AuthSession
} from "@/lib/supabaseAuth";

import Workspace from "@/components/RemoteWorkspace";

export default function AuthGate() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const operation = useRef(false);

  useEffect(() => {
    if (!session) return;

    let active = true;

    const delay = Math.max(
      1000,
      session.expiresAt * 1000 - Date.now() - 60000
    );

    const timer = window.setTimeout(async () => {
      if (operation.current) return;

      operation.current = true;
      setBusy(true);

      try {
        const result = await refreshSession(session.refreshToken);

        if (!active) return;

        if (
          result.success &&
          result.data.user.id === session.user.id &&
          result.data.user.role === session.user.role
        ) {
          setSession(result.data);
        } else {
          setSession(null);
          setError("La sesion termino. Ingresa nuevamente.");
        }
      } finally {
        operation.current = false;
        if (active) setBusy(false);
      }
    }, delay);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [session]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (operation.current) return;

    operation.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      if (mode === "login") {
        const result = await signIn(email, password);

        if (!result.success) {
          setError(result.error);
          return;
        }

        setSession(result.data);
      } else {
        const result = await signUp(email, password);

        if (!result.success) {
          setError(result.error);
          return;
        }

        if (result.data.session) {
          if (result.data.session.user.role !== "doctor_pc_customer") {
            await signOut(result.data.session.accessToken);
            setError("Registro no autorizado.");
            return;
          }

          setSession(result.data.session);
        } else {
          setMode("login");
          setNotice("Revisa tu correo para confirmar el registro.");
        }
      }
    } finally {
      setPassword("");
      setBusy(false);
      operation.current = false;
    }
  }

  async function logout() {
    if (!session || operation.current) return;

    operation.current = true;
    setBusy(true);

    try {
      const result = await signOut(session.accessToken);

      if (!result.success) {
        setNotice("Sesion local cerrada. Revocacion remota no confirmada.");
      } else {
        setNotice("Sesion cerrada correctamente.");
      }
    } finally {
      setSession(null);
      setPassword("");
      setError("");
      setBusy(false);
      operation.current = false;
    }
  }

  if (session) {
    return <Workspace session={session} busy={busy} logout={logout} />;
  }

  return (
    <div className="dp-auth">
      <section className="dp-auth-cover">
        <div className="dp-eyebrow">TECNOLOGIA / SOPORTE / SOLUCIONES</div>
        <strong className="dp-brand">DOCTOR <span>PC</span></strong>
        <h1>Tu tecnologia.<br />En buenas manos.</h1>
        <p>
          Productos computacionales, servicio tecnico
          y seguimiento de tus reparaciones.
        </p>
        <small>Quillota, Chile</small>
      </section>

      <section className="dp-auth-card">
        <p className="dp-eyebrow">ACCESO DOCTOR PC</p>
        <h1>{mode === "login" ? "Iniciar sesion" : "Crear cuenta"}</h1>

        <p className="muted">
          {mode === "login"
            ? "Ingresa a tu cuenta para continuar."
            : "Registrate como cliente de Doctor PC."}
        </p>

        <form onSubmit={submit}>
          <label htmlFor="dp-email">Correo electronico</label>
          <input
            id="dp-email"
            type="email"
            autoComplete="email"
            required
            disabled={busy}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />

          <label htmlFor="dp-password">Contrasena</label>
          <input
            id="dp-password"
            type="password"
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            required
            minLength={mode === "register" ? 8 : undefined}
            disabled={busy}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />

          {error && <p className="dp-error" role="alert">{error}</p>}
          {notice && <p className="dp-stock" role="status">{notice}</p>}

          <button className="primary" disabled={busy} type="submit">
            {busy
              ? "Verificando..."
              : mode === "login" ? "Ingresar" : "Registrarme"}
          </button>
        </form>

        <button
          className="dp-switch"
          disabled={busy}
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            setError("");
            setNotice("");
            setPassword("");
          }}
        >
          {mode === "login"
            ? "No tienes cuenta? Registrate"
            : "Ya tienes cuenta? Inicia sesion"}
        </button>

        <small>Demostracion comercial. Sin pagos reales.</small>
      </section>
    </div>
  );
}