import { useState } from "react";
import { Eye, Moon, Snowflake, Sun } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import "./styles/theme.css";

export default function Login({ theme = "dark", onToggleTheme, onContinueGuest }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (err) setError(err.message);
  };

  return (
    <div className="wsc" style={{ alignItems: "center", justifyContent: "center", padding: 20, position: "relative" }}>
      {onToggleTheme && (
        <button
          type="button"
          className="wsc-btn wsc-btn-sm"
          onClick={onToggleTheme}
          style={{ position: "fixed", top: 18, right: 18, zIndex: 20 }}
          aria-label={theme === "day" ? "Switch to Dark mode" : "Switch to Day mode"}
          title={theme === "day" ? "Switch to Dark mode" : "Switch to Day mode"}
        >
          {theme === "day" ? <Moon size={14} /> : <Sun size={14} />}
          <span>{theme === "day" ? "Dark" : "Day"}</span>
        </button>
      )}
      <form
        onSubmit={submit}
        className="wsc-card"
        style={{
          width: "100%",
          maxWidth: 370,
          padding: 30,
          borderColor: "var(--border-strong)",
          boxShadow: "var(--shadow-modal)",
          position: "relative",
          zIndex: 2,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24 }}>
          <div className="wsc-brand-mark">
            <Snowflake size={17} color="#FFFFFF" strokeWidth={2.4} />
          </div>
          <div>
            <div className="wsc-brand-text" style={{ fontSize: 15 }}>Alliance Command</div>
            <div className="wsc-brand-sub">Officer Sign-In</div>
          </div>
        </div>
        <div className="wsc-field">
          <label className="wsc-label">Email</label>
          <input
            type="email"
            required
            className="wsc-input"
            placeholder="officer@alliance.org"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="wsc-field" style={{ marginBottom: 18 }}>
          <label className="wsc-label">Password</label>
          <input
            type="password"
            required
            className="wsc-input"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && (
          <div
            style={{
              color: "var(--danger)",
              background: "color-mix(in srgb, var(--danger) 10%, transparent)",
              border: "1px solid color-mix(in srgb, var(--danger) 30%, transparent)",
              borderRadius: 8,
              padding: "8px 10px",
              fontSize: 12.5,
              marginBottom: 14,
            }}
          >
            {error}
          </div>
        )}
        <button type="submit" disabled={loading} className="wsc-btn wsc-btn-primary" style={{ width: "100%", padding: "11px 0" }}>
          {loading ? "Signing in…" : "Sign in"}
        </button>
        {onContinueGuest && (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "14px 0", color: "var(--steel-dim)", fontSize: 11 }}>
              <span style={{ flex: 1, height: 1, background: "var(--border-soft)" }} />
              <span>or</span>
              <span style={{ flex: 1, height: 1, background: "var(--border-soft)" }} />
            </div>
            <button
              type="button"
              className="wsc-btn"
              style={{ width: "100%", padding: "10px 0", justifyContent: "center" }}
              onClick={onContinueGuest}
            >
              <Eye size={14} /> Continue as Guest (Read-Only)
            </button>
          </>
        )}
        <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginTop: 16, textAlign: "center", lineHeight: 1.5 }}>
          No self-signup — officer accounts are managed in Supabase Auth.
        </div>
      </form>
    </div>
  );
}
