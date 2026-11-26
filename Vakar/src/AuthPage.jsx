import {
  createContext,
  useContext,
  useState
} from "react";

const AuthContext = createContext(null);
const DEMO_SESSION_KEY = "vakar-demo-session";

// makes authentication available.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = sessionStorage.getItem(DEMO_SESSION_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [loading, setLoading] = useState(false);

  // Demo login. Replace this when Oauth connected.
  async function login({ email, password }) {
    if (!email?.trim() || !password) {
      throw new Error("Email and password are required.");
    }

    setLoading(true);

    try {
      // TODO: Replace with API request.
      // const response = await Oauth.login({ email, password });
      // const loggedInUser = response.user;

      const loggedInUser = {
        id: crypto.randomUUID(),
        firstName: email.split("@")[0],
        lastName: "",
        username: email.split("@")[0],
        email,
        avatar: ""
      };

      setUser(loggedInUser);

      // Stores only demo session info.
      sessionStorage.setItem(
        DEMO_SESSION_KEY,
        JSON.stringify(loggedInUser)
      );

      return loggedInUser;
    } finally {
      setLoading(false);
    }
  }

  // Demo registration. Replace this API request.
  async function register({
    firstName,
    lastName,
    username,
    email,
    password
  }) {
    if (
      !firstName?.trim() ||
      !lastName?.trim() ||
      !username?.trim() ||
      !email?.trim() ||
      !password
    ) {
      throw new Error("Please complete all required fields.");
    }

    setLoading(true);

    try {
      // TODO: Replace with API request.
      // backend MUST hash the password and create account.

      const newUser = {
        id: crypto.randomUUID(),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        username: username.trim(),
        email: email.trim(),
        avatar: ""
      };

      setUser(newUser);

      sessionStorage.setItem(
        DEMO_SESSION_KEY,
        JSON.stringify(newUser)
      );

      return newUser;
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    setUser(null);
    sessionStorage.removeItem(DEMO_SESSION_KEY);

    // TODO: Replace with API request. (logout)
  }

  function updateUser(updatedData) {
    if (!user) return;

    const updatedUser = {
      ...user,
      ...updatedData
    };

    setUser(updatedUser);

    sessionStorage.setItem(
      DEMO_SESSION_KEY,
      JSON.stringify(updatedUser)
    );
  }

  const value = {
    user,
    loading,
    isAuthenticated: Boolean(user),
    login,
    register,
    logout,
    updateUser
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

// components inside AuthProvider can or already use this hook.
export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }

  return context;
}

// Authentication page UI.
export default function AuthPage({
  language,
  setLanguage,
  theme,
  setTheme,
  themes
}) {
  const { login, register, loading } = useAuth();

  const [isRegistering, setIsRegistering] = useState(false);
  const [error, setError] = useState("");

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    username: "",
    email: "",
    password: ""
  });

  function updateField(event) {
    const { name, value } = event.target;

    setForm((current) => ({
      ...current,
      [name]: value
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (loading) return;

    setError("");

    try {
      if (isRegistering) {
        await register(form);
      } else {
        await login({
          email: form.email,
          password: form.password
        });
      }
    } catch (err) {
      setError(err.message || "Authentication failed.");
    }
  }

  function switchMode() {
    setIsRegistering((current) => !current);
    setError("");
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <h1>vakar<span>.</span></h1>

          <p>
            {isRegistering
              ? "Create your account"
              : "Welcome back"}
          </p>

          <div className="auth-settings">
            <select
              aria-label="Language"
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
            >
              <option value="en">English</option>
              <option value="lv">Latviešu</option>
            </select>

            <select
              aria-label="Appearance"
              value={theme}
              onChange={(event) => setTheme(event.target.value)}
            >
              {themes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          {isRegistering && (
            <>
              <label>
                First name
                <input
                  name="firstName"
                  value={form.firstName}
                  onChange={updateField}
                  autoComplete="given-name"
                  required
                />
              </label>

              <label>
                Last name
                <input
                  name="lastName"
                  value={form.lastName}
                  onChange={updateField}
                  autoComplete="family-name"
                  required
                />
              </label>

              <label>
                Username
                <input
                  name="username"
                  value={form.username}
                  onChange={updateField}
                  autoComplete="username"
                  minLength={3}
                  required
                />
              </label>
            </>
          )}

          <label>
            Email address
            <input
              type="email"
              name="email"
              value={form.email}
              onChange={updateField}
              autoComplete="email"
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              name="password"
              value={form.password}
              onChange={updateField}
              autoComplete={
                isRegistering ? "new-password" : "current-password"
              }
              minLength={8}
              required
            />
          </label>

          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={loading}>
            {loading
              ? "Please wait..."
              : isRegistering
                ? "Create account"
                : "Sign in"}
          </button>
        </form>

        <button
          type="button"
          className="auth-switch"
          onClick={switchMode}
        >
          {isRegistering
            ? "Already have an account? Sign in"
            : "Don't have an account? Register"}
        </button>

        <p className="auth-demo-note">
          Demo mode — authentication is not connected to the server yet.
        </p>
      </section>
    </main>
  );
}
