import { useEffect } from "react";

import AuthPage, { AuthProvider, useAuth } from "./AuthPage";
import ChatPage from "./ChatPage";

import { THEMES } from "./data/themes";
import { createTranslator } from "./data/translations";
import { usePersistentState } from "./hooks/usePersistentState";

function AppContent() {
  const { isAuthenticated } = useAuth();

  const [language, setLanguage] = usePersistentState(
    "vakar-language",
    "en"
  );

  const [theme, setTheme] = usePersistentState(
    "vakar-theme",
    "dark"
  );

  const t = createTranslator(language);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = language;
  }, [theme, language]);

  if (!isAuthenticated) {
    return (
      <AuthPage
        language={language}
        setLanguage={setLanguage}
        theme={theme}
        setTheme={setTheme}
        themes={THEMES}
      />
    );
  }

  return (
    <ChatPage
      language={language}
      setLanguage={setLanguage}
      theme={theme}
      setTheme={setTheme}
      themes={THEMES}
      t={t}
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
