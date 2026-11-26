import { useEffect, useState } from "react";
import {
  Search,
  Plus,
  MoreHorizontal,
  Send,
  Smile,
  ArrowLeft,
  LogOut,
  Palette
} from "lucide-react";
import mascot from "./assets/blazy-mascot.gif";
import Avatar from "./components/Avatar";
import { useAuth } from "./AuthPage";
import {
  getConversations,
  getMessages,
  sendMessage as sendChatMessage
} from "./services/chatService";

export default function ChatPage({
  language,
  setLanguage,
  theme,
  setTheme,
  themes,
  t
}) {
  const { user, logout, updateUser } = useAuth();

  const [contacts, setContacts] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileChat, setMobileChat] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState("");

  // Load the conversations list.
  useEffect(() => {
    let cancelled = false;

    async function loadConversations() {
      try {
        const result = await getConversations();

        if (cancelled) return;

        setContacts(result);

        if (result.length > 0) {
          setActiveId((current) => current || result[0].id);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }

    loadConversations();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load messages when user change conversation.
  useEffect(() => {
    if (!activeId) return;

    let cancelled = false;

    async function loadConversationMessages() {
      setLoadingMessages(true);
      setError("");

      try {
        const result = await getMessages(activeId);

        if (!cancelled) {
          setMessages(result);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) {
          setLoadingMessages(false);
        }
      }
    }

    loadConversationMessages();

    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const activeContact = contacts.find(
    (contact) => contact.id === activeId
  );

  const filteredContacts = contacts.filter((contact) => {
    const content = `${contact.name} ${contact.username} ${contact.last}`;
    return content.toLowerCase().includes(search.toLowerCase());
  });

  async function handleSendMessage(event) {
    event.preventDefault();

    const text = draft.trim();

    if (!text || !activeId) return;

    setDraft("");
    setError("");

    try {
      const sentMessage = await sendChatMessage(activeId, text);

      setMessages((current) => [
        ...current,
        sentMessage
      ]);

      // Updates the preview in the conversation list.
      setContacts((current) =>
        current.map((contact) =>
          contact.id === activeId
            ? {
                ...contact,
                last: text,
                time: sentMessage.time
              }
            : contact
        )
      );
    } catch (err) {
      setDraft(text);
      setError(err.message);
    }
  }

  function selectConversation(contact) {
    setActiveId(contact.id);
    setMobileChat(true);
    setProfileOpen(false);
  }

  function handleProfileUpdate(event) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);

    updateUser({
      firstName: String(formData.get("firstName") || "").trim(),
      lastName: String(formData.get("lastName") || "").trim(),
      username: String(formData.get("username") || "").trim()
    });

    setProfileOpen(false);
  }

  return (
    <main className="app-shell">
      {/* Conversations sidebar */}
      <aside
        className={`sidebar ${
          mobileChat ? "sidebar-hidden-mobile" : ""
        }`}
      >
        <div className="brand-row">
          <div className="brand-mark">
            <img src={mascot} alt="Vakar mascot" />
          </div>

          <span className="brand-name">
            vakar<span>.</span>
          </span>

          <button
            className="icon-button sidebar-more"
            aria-label={t("moreOptions")}
            onClick={() => setProfileOpen((current) => !current)}
          >
            <MoreHorizontal />
          </button>
        </div>

        <button
          className="new-chat-button"
          onClick={() => setError(t("newChatError"))}
        >
          <Plus size={18} />
          {t("newChat")}
        </button>

        <div className="section-label">
          {t("messages")}
          <span>{contacts.length}</span>
        </div>

        <label className="search-box">
          <Search size={17} />

          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("search")}
          />

          {search && (
            <button
              type="button"
              aria-label={t("clearSearch")}
              onClick={() => setSearch("")}
            >
              ×
            </button>
          )}
        </label>

        <div className="contact-list">
          {filteredContacts.map((contact) => (
            <button
              key={contact.id}
              className={`contact ${
                activeId === contact.id ? "contact-active" : ""
              }`}
              onClick={() => selectConversation(contact)}
            >
              <Avatar
                name={contact.name}
                src={contact.avatar}
                color={contact.color}
                online={contact.online}
              />

              <span className="contact-copy">
                <span className="contact-top">
                  <strong>{contact.name}</strong>
                  <time>{contact.time}</time>
                </span>

                <span className="contact-bottom">
                  <span>{contact.last}</span>

                  {contact.unread > 0 && (
                    <b>{contact.unread}</b>
                  )}
                </span>
              </span>
            </button>
          ))}

          {filteredContacts.length === 0 && (
            <p className="empty-search">
              {t("noConversations")}
            </p>
          )}
        </div>

        <div className="sidebar-bottom">
          <div className="workspace-card">
            <div className="workspace-icon">
              <Palette size={17} />
            </div>

            <div>
              <strong>{t("private")}</strong>
              <span>{t("secured")}</span>
            </div>

            <span className="workspace-status" />
          </div>

          <button
            className="profile-card"
            onClick={() => setProfileOpen((current) => !current)}
          >
            <Avatar
              name={`${user?.firstName || ""} ${user?.lastName || ""}`}
              src={user?.avatar}
              size="sm"
              color="orange"
            />

            <span className="profile-card-copy">
              <strong>
                {user?.firstName} {user?.lastName}
              </strong>
              <span>@{user?.username}</span>
            </span>

            <MoreHorizontal size={19} />
          </button>

          {profileOpen && (
            <div className="profile-popover">
              <label>
                {t("language")}

                <select
                  value={language}
                  onChange={(event) => setLanguage(event.target.value)}
                >
                  <option value="en">🇬🇧 English</option>
                  <option value="lv">🇱🇻 Latviešu</option>
                </select>
              </label>

              <label>
                {t("appearance")}

                <select
                  value={theme}
                  onChange={(event) => setTheme(event.target.value)}
                >
                  {themes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>

              <form onSubmit={handleProfileUpdate}>
                <label>
                  {t("firstName")}
                  <input
                    name="firstName"
                    defaultValue={user?.firstName || ""}
                    required
                  />
                </label>

                <label>
                  {t("lastName")}
                  <input
                    name="lastName"
                    defaultValue={user?.lastName || ""}
                    required
                  />
                </label>

                <label>
                  {t("username")}
                  <input
                    name="username"
                    defaultValue={user?.username || ""}
                    minLength={3}
                    required
                  />
                </label>

                <button type="submit">{t("save")}</button>
              </form>

              <button onClick={logout}>
                <LogOut size={16} />
                {t("signOut")}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Active conversation */}
      <section
        className={`chat-panel ${
          !mobileChat ? "chat-hidden-mobile" : ""
        }`}
      >
        {activeContact ? (
          <>
            <header className="chat-header">
              <button
                className="icon-button mobile-back"
                aria-label={t("back")}
                onClick={() => setMobileChat(false)}
              >
                <ArrowLeft />
              </button>

              <Avatar
                name={activeContact.name}
                src={activeContact.avatar}
                color={activeContact.color}
                online={activeContact.online}
              />

              <div className="chat-person">
                <strong>{activeContact.name}</strong>

                <span>
                  <i
                    className={
                      activeContact.online ? "status-online" : ""
                    }
                  />
                  {activeContact.online
                    ? t("active")
                    : t("lastSeen")}
                </span>
              </div>

              <div className="header-actions">
                <button
                  className="icon-button"
                  aria-label={t("searchChat")}
                  onClick={() => setError(t("chatSearchError"))}
                >
                  <Search />
                </button>

                <button
                  className="icon-button"
                  aria-label={t("chatOptions")}
                  onClick={() => setError(t("optionsPlaceholder"))}
                >
                  <MoreHorizontal />
                </button>
              </div>
            </header>

            <div className="conversation">
              <div className="date-divider">
                <span />
                <p>{t("today")}</p>
                <span />
              </div>

              <div className="message-stack">
                {loadingMessages && <p>Loading messages...</p>}

                {messages.map((message) => {
                  const isMine =
                    message.senderId === "current-user" ||
                    message.senderId === user?.id;

                  return (
                    <div
                      key={message.id}
                      className={`message-row ${
                        isMine ? "message-row-me" : ""
                      }`}
                    >
                      {!isMine && (
                        <Avatar
                          name={activeContact.name}
                          color={activeContact.color}
                          size="xs"
                        />
                      )}

                      <div className="message-content">
                        <div
                          className={`message-bubble ${
                            isMine ? "bubble-me" : "bubble-them"
                          }`}
                        >
                          {message.text}
                        </div>

                        <div
                          className={`message-meta ${
                            isMine ? "meta-me" : ""
                          }`}
                        >
                          <time>{message.time}</time>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <form className="composer" onSubmit={handleSendMessage}>
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={`${t("message")} ${activeContact.name.split(" ")[0]}...`}
                aria-label={t("message")}
              />

              <button
                type="button"
                className="tool-button emoji-button"
                aria-label={t("emoji")}
                onClick={() => setDraft((value) => `${value} ✨`)}
              >
                <Smile size={19} />
              </button>

              <button
                type="submit"
                className="send-button"
                disabled={!draft.trim()}
                aria-label={t("send")}
              >
                <Send size={17} />
              </button>
            </form>

            <div className="composer-hint">
              {t("pressEnter")} <kbd>Enter</kbd> {t("toSend")}
              <span>•</span>
              <span className="connection-indicator" />
              {t("demoMode")}
            </div>
          </>
        ) : (
          <div className="empty-search">
            {contacts.length === 0
              ? "No conversations yet."
              : "Select a conversation."}
          </div>
        )}

        {error && (
          <div className="toast" role="status">
            <span className="toast-dot" />
            {error}
            <button onClick={() => setError("")}>×</button>
          </div>
        )}
      </section>
    </main>
  );
}