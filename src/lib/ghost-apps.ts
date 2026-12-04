// The Ghost apps PipReader links to. Plain links only: nothing here signs in or sends data.
export const GHOST_CHAT_URL = 'https://ghostchat.tech';

export type GhostApp = { name: string; href: string; hint: string };

export const GHOST_APPS: GhostApp[] = [
  { name: 'Ghost Chat', href: 'https://ghostchat.tech', hint: 'Chat, pictures and coding' },
  // Address assumed from reader.ghostchat.tech's pattern: confirm before merging.
  { name: 'Ghost Translate', href: 'https://translate.ghostchat.tech', hint: 'Translate text and files' },
  { name: 'PipReader', href: 'https://reader.ghostchat.tech', hint: 'This reader' },
];
