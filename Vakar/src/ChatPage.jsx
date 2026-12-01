import { useEffect, useRef, useState } from "react";
import {
  Search,
  Plus,
  MoreHorizontal,
  Send,
  Smile,
  ImagePlus,
  Pencil,
  Trash2,
  Check,
  X,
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
  sendMessage as sendChatMessage,
  createConversation,
  getUsers,
  searchChat,
  sendImage,
  editMessage as editChatMessage,
  deleteMessage as deleteChatMessage,
  deleteConversation as deleteChatConversation
} from "./services/chatService";
import { fetchMessageImage, uploadAvatar } from "./services/apiClient";
import { connectChatSocket } from "./services/socket";

/** Main conversation screen with server-backed chats, search, emoji selection, and photo sharing. */
const EMOJI_CHOICES = ["😀", "😃", "😄", "😁", "😆", "😂", "🥹", "😊", "😍", "🥰", "😎", "🤔", "😴", "😭", "😡", "🤗", "👋", "👍", "🙏", "🎉", "❤️", "💛", "💚", "💙", "✨", "⭐", "🔥", "✅", "👀", "☕", "🌸", "🐱"];

/** Formats an API timestamp for the compact chat sidebar and message view. @param {string|Date} value @returns {string} */
function formatTime(value) {
  if (!value) return "";
  return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** Returns the avatar URL for the other participant in a direct conversation. */
function getDirectAvatar(contact, currentUserId) {
  return contact?.participants?.find(
    (participant) => String(participant.id) !== String(currentUserId)
  )?.avatar || contact?.avatar || "";
}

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
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [users, setUsers] = useState([]);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [searchResults, setSearchResults] = useState(null);
  const [socketStatus, setSocketStatus] = useState("connecting");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearch, setChatSearch] = useState("");
  const [chatSearchResults, setChatSearchResults] = useState([]);
  const [chatSearchLoading, setChatSearchLoading] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editDraft, setEditDraft] = useState("");
  const [confirmDeleteMessageId, setConfirmDeleteMessageId] = useState(null);
  const [deleteChatOpen, setDeleteChatOpen] = useState(false);
  const [imageUrls, setImageUrls] = useState({});
  const [avatarRefreshKey, setAvatarRefreshKey] = useState(0);

  // Profile picture selection and upload state.
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);

  const socketRef = useRef(null);
  const imageInputRef = useRef(null);
  const avatarInputRef = useRef(null);
  const imageUrlsRef = useRef(new Map());
  const avatarPreviewRef = useRef("");

  // Releases the temporary profile picture preview URL.
  useEffect(() => {
    return () => {
      if (avatarPreviewRef.current) {
        URL.revokeObjectURL(avatarPreviewRef.current);
      }
    };
  }, []);

  // Connects with the signed-in token and refreshes the sidebar when server data changes.
  useEffect(() => {
    const socket = connectChatSocket({
      onMessage: (message) => {
        if (String(message.conversationId) === String(activeId)) {
          setMessages((current) =>
            current.some((item) => item.id === message.id)
              ? current
              : [...current, message]
          );
        }
      },
      onMessageUpdated: (message) => {
        if (String(message.conversationId) === String(activeId)) {
          setMessages((current) =>
            current.map((item) =>
              item.id === message.id ? { ...item, ...message } : item
            )
          );
        }
      },
      onMessageDeleted: (message) => {
        if (String(message.conversationId) !== String(activeId)) return;

        const url = imageUrlsRef.current.get(message.id);

        if (url) URL.revokeObjectURL(url);

        imageUrlsRef.current.delete(message.id);

        setImageUrls((current) => {
          const next = { ...current };
          delete next[message.id];
          return next;
        });

        setMessages((current) =>
          current.filter((item) => item.id !== message.id)
        );
      },
      onConversation: () =>
        getConversations()
          .then((items) => {
            setContacts(items);
            setAvatarRefreshKey((current) => current + 1);
          })
          .catch((err) => setError(err.message)),
      onConversationDeleted: ({ conversationId }) =>
        getConversations()
          .then((items) => {
            setContacts(items);
            setAvatarRefreshKey((current) => current + 1);

            if (String(activeId) === String(conversationId)) {
              setMessages([]);
              setActiveId(items[0]?.id || null);
            }
          })
          .catch((err) => setError(err.message)),
      onStatus: setSocketStatus
    });

    socketRef.current = socket;

    return () => socket.close();
  }, [activeId]);

  // Joins only the selected chat room; server membership checks guard the room.
  useEffect(() => {
    if (activeId) socketRef.current?.join(activeId);
  }, [activeId]);

  // Revokes browser object URLs when switching chats and when the page unmounts.
  useEffect(() => {
    imageUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    imageUrlsRef.current.clear();
    setImageUrls({});
    return () => {};
  }, [activeId]);

  // Loads protected photo bytes only for image messages currently displayed in this chat.
  useEffect(() => {
    let cancelled = false;

    messages
      .filter(
        (message) =>
          message.hasImage &&
          String(message.conversationId) === String(activeId) &&
          !imageUrlsRef.current.has(message.id)
      )
      .forEach(async (message) => {
        try {
          const blob = await fetchMessageImage(message.id);

          if (cancelled) return;

          const url = URL.createObjectURL(blob);
          imageUrlsRef.current.set(message.id, url);
          setImageUrls((current) => ({ ...current, [message.id]: url }));
        } catch (err) {
          if (!cancelled) setError(err.message);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [messages, activeId]);

  // Searches only the active conversation using the server's participant-scoped message search.
  useEffect(() => {
    if (!chatSearchOpen || chatSearch.trim().length < 2 || !activeId) {
      setChatSearchResults([]);
      setChatSearchLoading(false);
      return;
    }

    let cancelled = false;
    setChatSearchLoading(true);

    const timer = setTimeout(
      () =>
        searchChat(chatSearch, activeId)
          .then((result) => {
            if (!cancelled) setChatSearchResults(result.messages);
          })
          .catch((err) => {
            if (!cancelled) setError(err.message);
          })
          .finally(() => {
            if (!cancelled) setChatSearchLoading(false);
          }),
      200
    );

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [chatSearch, chatSearchOpen, activeId]);

  // Releases object URLs when the chat view is removed.
  useEffect(
    () => () => imageUrlsRef.current.forEach((url) => URL.revokeObjectURL(url)),
    []
  );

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

  // Refreshes participant information and profile pictures every five minutes.
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const latest = await getConversations();

        setContacts(latest);
        setAvatarRefreshKey((current) => current + 1);
      } catch (err) {
        setError(err.message);
      }
    }, 5 * 60 * 1000);

    return () => clearInterval(interval);
  }, []);

  // Load messages when user changes conversation.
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

  // Searches the server's scoped message index and user directory with a small debounce.
  useEffect(() => {
    if (search.trim().length < 2) {
      setSearchResults(null);
      return;
    }

    let cancelled = false;

    const timer = setTimeout(
      () =>
        searchChat(search)
          .then((result) => {
            if (!cancelled) setSearchResults(result);
          })
          .catch((err) => {
            if (!cancelled) setError(err.message);
          }),
      250
    );

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search]);

  const activeContact = contacts.find(
    (contact) => contact.id === activeId
  );

  // Personal notes use the signed-in user's own picture.
  // Group conversations use the participant collage.
  // Direct conversations use the other participant's picture.
  const activeContactAvatar = activeContact?.personal
    ? user?.avatar
    : activeContact?.participants?.length > 2
      ? ""
      : getDirectAvatar(activeContact, user?.id);

  const activeContactParticipants =
    activeContact?.participants?.length > 2
      ? activeContact.participants
      : undefined;

  const filteredContacts = contacts.filter((contact) => {
    const content = `${contact.name} ${contact.username} ${contact.last}`;
    return content.toLowerCase().includes(search.toLowerCase());
  });

  async function openNewConversation(personal = false) {
    try {
      const { id } = await createConversation({
        personal,
        userIds: personal ? [] : selectedUsers
      });

      const latest = await getConversations();
      setContacts(latest);
      setAvatarRefreshKey((current) => current + 1);

      setActiveId(id);
      setMobileChat(true);
      setNewChatOpen(false);
      setSelectedUsers([]);
    } catch (err) {
      setError(err.message);
    }
  }

  /** Inserts a chosen emoji at the end of the current draft. @param {string} emoji @returns {void} */
  function addEmoji(emoji) {
    setDraft((current) => `${current}${emoji}`);
    setEmojiOpen(false);
  }

  /** Selects and previews a new profile picture. @param {Event} event @returns {void} */
  function handleAvatarChange(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      setError("Please select a JPG, PNG, GIF or WebP image.");
      event.target.value = "";
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      setError("Profile pictures must be 4 MB or smaller.");
      event.target.value = "";
      return;
    }

    if (avatarPreviewRef.current) {
      URL.revokeObjectURL(avatarPreviewRef.current);
    }

    const previewUrl = URL.createObjectURL(file);

    avatarPreviewRef.current = previewUrl;
    setAvatarFile(file);
    setAvatarPreview(previewUrl);
    event.target.value = "";
  }

  /** Uploads the selected photo as a participant-authorized database-backed message. @param {Event} event @returns {Promise<void>} */
  async function handlePhotoSelected(event) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file || !activeId) return;

    if (file.size > 5 * 1024 * 1024) {
      setError("Images must be 5 MB or smaller.");
      return;
    }

    try {
      const caption = draft.trim();
      const sent = await sendImage(activeId, file, caption);

      if (caption) setDraft("");

      setMessages((current) =>
        current.some((message) => message.id === sent.id)
          ? current
          : [...current, sent]
      );

      setContacts((current) =>
        current.map((contact) =>
          contact.id === activeId
            ? { ...contact, last: sent.text || "Photo", time: sent.time }
            : contact
        )
      );
    } catch (err) {
      setError(err.message);
    }
  }

  /** Begins editing one of the signed-in user's messages. @param {object} message @returns {void} */
  function beginEditMessage(message) {
    setEditingMessageId(message.id);
    setEditDraft(message.text || "");
    setConfirmDeleteMessageId(null);
  }

  /** Saves a message edit and refreshes the conversation preview. @param {Event} event @param {string} messageId @returns {Promise<void>} */
  async function saveMessageEdit(event, messageId) {
    event.preventDefault();

    try {
      const updated = await editChatMessage(messageId, editDraft);

      setMessages((current) =>
        current.map((message) =>
          message.id === messageId ? { ...message, ...updated } : message
        )
      );

      setEditingMessageId(null);
      setEditDraft("");
      setContacts(await getConversations());
    } catch (err) {
      setError(err.message);
    }
  }

  /** Deletes an owned message after the user confirms the inline prompt. @param {string} messageId @returns {Promise<void>} */
  async function confirmMessageDelete(messageId) {
    try {
      await deleteChatMessage(messageId);

      const url = imageUrlsRef.current.get(messageId);

      if (url) URL.revokeObjectURL(url);

      imageUrlsRef.current.delete(messageId);

      setImageUrls((current) => {
        const next = { ...current };
        delete next[messageId];
        return next;
      });

      setMessages((current) =>
        current.filter((message) => message.id !== messageId)
      );

      setConfirmDeleteMessageId(null);
      setContacts(await getConversations());
    } catch (err) {
      setError(err.message);
    }
  }

  /** Permanently deletes the active conversation for every participant after confirmation. @returns {Promise<void>} */
  async function confirmConversationDelete() {
    if (!activeId) return;

    try {
      await deleteChatConversation(activeId);

      const remaining = await getConversations();

      setContacts(remaining);
      setAvatarRefreshKey((current) => current + 1);
      setDeleteChatOpen(false);
      setMessages([]);
      setActiveId(remaining[0]?.id || null);
      setMobileChat(false);
    } catch (err) {
      setError(err.message);
    }
  }

  /** Loads a short history window around a search hit and scrolls the hit into view. @param {object} hit @returns {Promise<void>} */
  async function openSearchHit(hit) {
    try {
      const context = await getMessages(activeId, { around: hit.id });

      setMessages(context);
      setHighlightedMessageId(hit.id);
      setChatSearchOpen(false);

      setTimeout(
        () =>
          document
            .getElementById(`message-${hit.id}`)
            ?.scrollIntoView({ behavior: "smooth", block: "center" }),
        100
      );
    } catch (err) {
      setError(err.message);
    }
  }

  /** Opens an existing direct conversation or a newly created one for a selected user. @param {object} person @returns {Promise<void>} */
  async function startDirectConversation(person) {
    try {
      const { id } = await createConversation({ userIds: [person.id] });

      const latest = await getConversations();
      setContacts(latest);
      setAvatarRefreshKey((current) => current + 1);

      setActiveId(id);
      setMobileChat(true);
      setSearch("");
      setSearchResults(null);
    } catch (err) {
      setError(err.message);
    }
  }

  async function showNewConversation() {
    setNewChatOpen(true);

    try {
      setUsers(await getUsers());
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSendMessage(event) {
    event.preventDefault();

    const text = draft.trim();

    if (!text || !activeId) return;

    setDraft("");
    setError("");

    try {
      const sentMessage = await sendChatMessage(activeId, text);

      setMessages((current) =>
        current.some((message) => message.id === sentMessage.id)
          ? current
          : [...current, sentMessage]
      );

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

  /** Saves profile details and uploads a selected profile picture if present. @param {Event} event @returns {Promise<void>} */
  async function handleProfileUpdate(event) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);

    setAvatarUploading(true);
    setError("");

    try {
      if (avatarFile) {
        await uploadAvatar(avatarFile);
      }

      await updateUser({
        firstName: String(formData.get("firstName") || "").trim(),
        lastName: String(formData.get("lastName") || "").trim(),
        username: String(formData.get("username") || "").trim()
      });

      if (avatarFile) {
        const latest = await getConversations();
        setContacts(latest);
        setAvatarRefreshKey((current) => current + 1);
      }

      if (avatarPreviewRef.current) {
        URL.revokeObjectURL(avatarPreviewRef.current);
        avatarPreviewRef.current = "";
      }

      setAvatarFile(null);
      setAvatarPreview("");
      setProfileOpen(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setAvatarUploading(false);
    }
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
          onClick={showNewConversation}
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
          {searchResults && searchResults.users.map((person) => (
            <button
              key={`user-${person.id}`}
              className="contact"
              onClick={() => startDirectConversation(person)}
            >
              <Avatar
                name={`${person.firstName} ${person.lastName}`}
                src={person.avatar}
                refreshKey={avatarRefreshKey}
              />

              <span className="contact-copy">
                <strong>{person.firstName} {person.lastName}</strong>
                <span>@{person.username} · Start conversation</span>
              </span>
            </button>
          ))}

          {searchResults ? searchResults.messages.map((result) => (
            <button
              key={`result-${result.id}`}
              className="contact"
              onClick={() => {
                const found = contacts.find(
                  (item) => item.id === result.conversationId
                );

                if (found) {
                  selectConversation(found);
                } else {
                  setError("Conversation is not in your list.");
                }
              }}
            >
              <span className="contact-copy">
                <strong>{result.senderName} · {result.conversationName}</strong>
                <span>{result.text}</span>
              </span>
            </button>
          )) : filteredContacts.map((contact) => (
            <button
              key={contact.id}
              className={`contact ${
                activeId === contact.id ? "contact-active" : ""
              }`}
              onClick={() => selectConversation(contact)}
            >
              <Avatar
                name={contact.name}
                src={
                  contact.personal
                    ? user?.avatar
                    : contact.participants?.length > 2
                      ? ""
                      : getDirectAvatar(contact, user?.id)
                }
                participants={
                  contact.participants?.length > 2
                    ? contact.participants
                    : undefined
                }
                refreshKey={avatarRefreshKey}
                color={contact.color}
                online={contact.online}
              />

              <span className="contact-copy">
                <span className="contact-top">
                  <strong>{contact.name}</strong>
                  <time>{formatTime(contact.time)}</time>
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

          {((searchResults && !searchResults.users.length && !searchResults.messages.length) || (!searchResults && filteredContacts.length === 0)) && (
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
              refreshKey={avatarRefreshKey}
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
                <div className="profile-avatar-editor">
                  <Avatar
                    name={`${user?.firstName || ""} ${user?.lastName || ""}`}
                    src={avatarPreview || user?.avatar}
                    refreshKey={avatarRefreshKey}
                    size="lg"
                    color="orange"
                  />

                  <div>
                    <strong>{t("profilePicture")}</strong>

                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/gif,image/webp"
                      onChange={handleAvatarChange}
                      hidden
                    />

                    <button
                      type="button"
                      className="save-button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={avatarUploading}
                    >
                      {t("changePicture")}
                    </button>

                    <small>JPG, PNG, GIF or WebP · up to 4 MB</small>
                  </div>
                </div>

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

                <button type="submit" disabled={avatarUploading}>
                  {avatarUploading ? "Uploading..." : t("save")}
                </button>
              </form>

              <button onClick={logout}>
                <LogOut size={16} />
                {t("signOut")}
              </button>
            </div>
          )}
        </div>
      </aside>

      {newChatOpen && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="profile-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-chat-title"
          >
            <div className="modal-heading">
              <div>
                <span className="eyebrow">VAKAR</span>
                <h2 id="new-chat-title">New conversation</h2>
              </div>

              <button
                className="icon-button"
                onClick={() => setNewChatOpen(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <button
              className="new-chat-button"
              onClick={() => openNewConversation(true)}
            >
              Create personal notes chat
            </button>

            <p>Select people to start a group conversation</p>

            <div className="contact-list">
              {users.map((person) => (
                <label key={person.id} className="contact">
                  <input
                    type="checkbox"
                    checked={selectedUsers.includes(person.id)}
                    onChange={(event) =>
                      setSelectedUsers((current) =>
                        event.target.checked
                          ? [...current, person.id]
                          : current.filter((id) => id !== person.id)
                      )
                    }
                  />

                  <Avatar
                    name={`${person.firstName} ${person.lastName}`}
                    src={person.avatar}
                    refreshKey={avatarRefreshKey}
                  />

                  <span className="contact-copy">
                    <strong>{person.firstName} {person.lastName}</strong>
                    <span>@{person.username}</span>
                  </span>
                </label>
              ))}
            </div>

            <button
              className="save-button"
              disabled={!selectedUsers.length}
              onClick={() => openNewConversation(false)}
            >
              Start conversation
            </button>
          </section>
        </div>
      )}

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
                src={activeContactAvatar}
                participants={activeContactParticipants}
                refreshKey={avatarRefreshKey}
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
                  aria-expanded={chatSearchOpen}
                  onClick={() => setChatSearchOpen((open) => !open)}
                >
                  <Search />
                </button>

                <button
                  className="icon-button danger-icon"
                  aria-label="Delete conversation for everyone"
                  onClick={() => setDeleteChatOpen(true)}
                >
                  <Trash2 />
                </button>
              </div>
            </header>

            {deleteChatOpen && (
              <div className="modal-backdrop" role="presentation">
                <section
                  className="profile-modal delete-confirm-modal"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="delete-conversation-title"
                >
                  <div className="modal-heading">
                    <div>
                      <span className="eyebrow">VAKAR</span>
                      <h2 id="delete-conversation-title">Delete conversation?</h2>
                    </div>

                    <button
                      className="icon-button"
                      onClick={() => setDeleteChatOpen(false)}
                      aria-label="Close"
                    >
                      ×
                    </button>
                  </div>

                  <p>
                    This permanently deletes the conversation and all its
                    messages for everyone, including any shared photos.
                  </p>

                  <div className="modal-actions">
                    <button
                      className="cancel-button"
                      onClick={() => setDeleteChatOpen(false)}
                    >
                      Cancel
                    </button>

                    <button
                      className="delete-confirm-button"
                      onClick={confirmConversationDelete}
                    >
                      Delete for everyone
                    </button>
                  </div>
                </section>
              </div>
            )}

            {chatSearchOpen && (
              <div className="message-search-panel">
                <label className="search-box">
                  <Search size={16} />

                  <input
                    autoFocus
                    value={chatSearch}
                    onChange={(event) => setChatSearch(event.target.value)}
                    placeholder="Search messages in this conversation"
                  />

                  <button
                    type="button"
                    aria-label="Close search"
                    onClick={() => {
                      setChatSearchOpen(false);
                      setChatSearch("");
                    }}
                  >
                    ×
                  </button>
                </label>

                <div className="message-search-results">
                  {chatSearchResults.map((hit) => (
                    <button
                      key={hit.id}
                      className="message-search-result"
                      onClick={() => openSearchHit(hit)}
                    >
                      <strong>
                        {hit.senderName} · {formatTime(hit.time)}
                      </strong>
                      <span>{hit.text || "Photo"}</span>
                    </button>
                  ))}

                  {chatSearchLoading && (
                    <p className="empty-search">Searching…</p>
                  )}

                  {chatSearch.trim().length >= 2 &&
                    !chatSearchLoading &&
                    !chatSearchResults.length && (
                      <p className="empty-search">No matching messages.</p>
                    )}
                </div>
              </div>
            )}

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

                  const messageSender = activeContact.participants?.find(
                    (participant) =>
                      String(participant.id) === String(message.senderId)
                  );

                  return (
                    <div
                      id={`message-${message.id}`}
                      key={message.id}
                      className={`message-row ${isMine ? "message-row-me" : ""} ${highlightedMessageId === message.id ? "message-highlight" : ""}`}
                    >
                      {!isMine && (
                        <Avatar
                          name={
                            message.senderName ||
                            (messageSender
                              ? `${messageSender.firstName} ${messageSender.lastName}`
                              : activeContact.name)
                          }
                          src={messageSender?.avatar || ""}
                          refreshKey={avatarRefreshKey}
                          size="xs"
                        />
                      )}

                      <div className="message-content">
                        <div
                          className={`message-bubble ${
                            isMine ? "bubble-me" : "bubble-them"
                          }`}
                        >
                          {message.hasImage && imageUrls[message.id] && (
                            <img
                              className="message-image"
                              src={imageUrls[message.id]}
                              alt="Photo shared in the conversation"
                            />
                          )}

                          {message.hasImage && !imageUrls[message.id] && (
                            <span className="image-loading">
                              Loading photo…
                            </span>
                          )}

                          {editingMessageId === message.id ? (
                            <form
                              className="message-edit-form"
                              onSubmit={(event) =>
                                saveMessageEdit(event, message.id)
                              }
                            >
                              <input
                                autoFocus
                                maxLength={4000}
                                value={editDraft}
                                onChange={(event) =>
                                  setEditDraft(event.target.value)
                                }
                                aria-label="Edit message"
                              />

                              <button type="submit" aria-label="Save edit">
                                <Check size={15} />
                              </button>

                              <button
                                type="button"
                                aria-label="Cancel edit"
                                onClick={() => setEditingMessageId(null)}
                              >
                                <X size={15} />
                              </button>
                            </form>
                          ) : (
                            message.text && <span>{message.text}</span>
                          )}
                        </div>

                        <div
                          className={`message-meta ${
                            isMine ? "meta-me" : ""
                          }`}
                        >
                          <time>{formatTime(message.time)}</time>
                          {message.editedAt && <span>Edited</span>}
                        </div>

                        {isMine && (
                          <div className="message-actions">
                            <button
                              type="button"
                              aria-label="Edit message"
                              title="Edit message"
                              onClick={() => beginEditMessage(message)}
                            >
                              <Pencil size={14} />
                            </button>

                            <button
                              type="button"
                              aria-label="Delete message"
                              title="Delete message"
                              onClick={() => {
                                setEditingMessageId(null);
                                setConfirmDeleteMessageId(message.id);
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}

                        {confirmDeleteMessageId === message.id && (
                          <div className="message-delete-confirm">
                            <span>Delete this message?</span>
                            <button
                              type="button"
                              onClick={() => confirmMessageDelete(message.id)}
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMessageId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <form className="composer" onSubmit={handleSendMessage}>
              <input
                ref={imageInputRef}
                className="visually-hidden"
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                onChange={handlePhotoSelected}
              />

              <button
                type="button"
                className="tool-button"
                aria-label="Attach photo"
                onClick={() => imageInputRef.current?.click()}
              >
                <ImagePlus size={19} />
              </button>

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
                aria-expanded={emojiOpen}
                onClick={() => setEmojiOpen((open) => !open)}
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

            {emojiOpen && (
              <div className="emoji-picker" role="group" aria-label="Choose an emoji">
                {EMOJI_CHOICES.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`Insert ${emoji}`}
                    onClick={() => addEmoji(emoji)}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            <div className="composer-hint">
              {t("pressEnter")} <kbd>Enter</kbd> {t("toSend")}
              <span>•</span>
              <span className="connection-indicator" />
              {socketStatus === "online"
                ? t("connected")
                : socketStatus === "error"
                  ? "Offline"
                  : "Connecting…"}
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
