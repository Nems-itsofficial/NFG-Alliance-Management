import { useState } from "react";
import { Snowflake } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import "./styles/theme.css";

export default function Login() {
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
    <div className="wsc" style={{ alignItems: "center", justifyContent: "center", padding: 20 }}>
      <form
        onSubmit={submit}
        className="wsc-card"
        style={{
          width: "100%",
          maxWidth: 370,
          padding: 30,
          borderColor: "var(--border-strong)",
          boxShadow: "var(--shadow-modal)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24 }}>
          <div className="wsc-brand-mark">
            <Snowflake size={17} color="#061A26" strokeWidth={2.5} />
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
              color: "#F48377",
              background: "rgba(236, 104, 91, 0.1)",
              border: "1px solid rgba(236, 104, 91, 0.3)",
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
        <div style={{ fontSize: 11.5, color: "var(--steel-dim)", marginTop: 16, textAlign: "center", lineHeight: 1.5 }}>
          No self-signup — officer accounts are managed in Supabase Auth.
        </div>
      </form>
    </div>
  );
}
