// Line drawings from the My scenes design.
const drawings = {
  surprise: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8" cy="8" r="1" /><circle cx="16" cy="8" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="8" cy="16" r="1" /><circle cx="16" cy="16" r="1" /></>,
  build: <><path d="M4 10l8-6 8 6" /><path d="M6 9.5V16h12V9.5" /><path d="M12 16v6M3 16h18" /></>,
  winter: <><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" /><path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" /></>,
  spring: <><circle cx="12" cy="12" r="2.2" /><circle cx="12" cy="6" r="3" /><circle cx="12" cy="18" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="12" r="3" /></>,
  summer: <><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>,
  fall: <><path d="M5 19c0-8 5-13 14-14 0 9-5 14-14 14z" /><path d="M5 19l9-9" /></>,
  outside: <><path d="M4 4h16v16H4zM12 4v16M4 12h16" /></>,
  clear: <><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>,
  cloudy: <><path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 18z" /></>,
  rain: <><path d="M7 15h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 15z" /><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3" /></>,
};

export default function SceneIcon({ name }: { name: keyof typeof drawings | "snow" }) {
  return (
    <svg aria-hidden="true" className="size-8 sm:size-10" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {drawings[name === "snow" ? "winter" : name]}
    </svg>
  );
}
