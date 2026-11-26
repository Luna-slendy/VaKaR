export const demoContacts = [
  {
    id: "demo-mika",
    name: "Mika Ozola",
    username: "@mika",
    avatar: "",
    color: "orange",
    last: "Did you see the new design?",
    time: "10:42",
    unread: 2,
    online: true
  },
  {
    id: "demo-alex",
    name: "Alex Kalniņš",
    username: "@alexk",
    avatar: "",
    color: "violet",
    last: "Perfect, thank you!",
    time: "09:18",
    unread: 0,
    online: true
  },
  {
    id: "demo-sam",
    name: "Sam Rivera",
    username: "@samr",
    avatar: "",
    color: "crimson",
    last: "I'll send it over later.",
    time: "Yesterday",
    unread: 0,
    online: false
  },
  {
    id: "demo-nora",
    name: "Nora Liepa",
    username: "@nora",
    avatar: "",
    color: "navy",
    last: "That sounds great ✨",
    time: "Yesterday",
    unread: 0,
    online: false
  }
];

export const demoMessages = {
  "demo-mika": [
    {
      id: "mika-1",
      senderId: "demo-mika",
      text: "Hey! How is the new project coming along?",
      time: "10:38"
    },
    {
      id: "mika-2",
      senderId: "current-user",
      text: "Pretty well! I'm putting the final touches on the chat UI.",
      time: "10:40"
    },
    {
      id: "mika-3",
      senderId: "demo-mika",
      text: "Did you see the new design?",
      time: "10:42"
    }
  ],

  "demo-alex": [
    {
      id: "alex-1",
      senderId: "demo-alex",
      text: "Perfect, thank you!",
      time: "09:18"
    }
  ],

  "demo-sam": [
    {
      id: "sam-1",
      senderId: "demo-sam",
      text: "I'll send it over later.",
      time: "Yesterday"
    }
  ],

  "demo-nora": [
    {
      id: "nora-1",
      senderId: "demo-nora",
      text: "That sounds great ✨",
      time: "Yesterday"
    }
  ]
};