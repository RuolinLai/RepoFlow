// Channels on the home page (DESIGN.md 10: which categories). A repo is put in a
// channel by rules on its GitHub topics, language, name and summary; no AI.
// One repo can be in several channels. "For you" (all) is not a rule.
// Pure functions, no DOM, so they can be unit-tested.

/**
 * topics: any GitHub topic that matches (exact, or the word inside a topic such as "ai-agents")
 * words:  whole words looked for in the name and the summary (lower case)
 * languages: programming languages that alone put a repo here
 */
export const CATEGORIES = [
  {
    id: 'ai',
    label: { zh: 'AI', en: 'AI' },
    topics: ['ai', 'llm', 'llms', 'gpt', 'chatgpt', 'openai', 'claude', 'gemini', 'deepseek', 'agent', 'agents',
      'mcp', 'rag', 'machine-learning', 'deep-learning', 'diffusion', 'stable-diffusion', 'ollama', 'llama', 'codex', 'copilot'],
    words: ['ai', 'llm', 'llms', 'gpt', 'chatgpt', 'claude', 'gemini', 'agent', 'agents', 'mcp', 'model context protocol',
      'machine learning', '人工智能', '大模型', '智能体'],
  },
  {
    id: 'tools',
    label: { zh: '效率工具', en: 'Productivity' },
    topics: ['productivity', 'tool', 'tools', 'utility', 'utilities', 'automation', 'self-hosted', 'selfhosted',
      'note-taking', 'notes', 'clipboard', 'launcher', 'downloader', 'browser-extension', 'local-first'],
    words: ['productivity', 'self-hosted', 'notes', 'clipboard', 'launcher', 'downloader', 'extension', '效率', '工具', '笔记'],
  },
  {
    id: 'cli',
    label: { zh: '命令行', en: 'Terminal' },
    topics: ['cli', 'terminal', 'tui', 'shell', 'command-line', 'zsh', 'bash', 'neovim', 'vim'],
    words: ['cli', 'terminal', 'tui', 'command line', 'command-line', 'shell', '命令行', '终端'],
  },
  {
    id: 'mobile',
    label: { zh: '手机', en: 'Mobile' },
    topics: ['android', 'ios', 'jetpack-compose', 'flutter', 'react-native', 'xposed', 'lsposed', 'mobile', 'iphone'],
    words: ['android', 'ios', 'iphone', 'mobile', '手机', '安卓'],
    languages: ['Kotlin', 'Dart'],
  },
  {
    id: 'desktop',
    label: { zh: '电脑软件', en: 'Desktop apps' },
    topics: ['windows', 'macos', 'linux-desktop', 'desktop', 'desktop-app', 'electron', 'tauri', 'wpf', 'winui'],
    words: ['windows', 'macos', 'desktop app', 'menu bar', '桌面'],
  },
  {
    id: 'security',
    label: { zh: '安全', en: 'Security' },
    topics: ['security', 'cybersecurity', 'pentest', 'pentesting', 'reverse-engineering', 'malware', 'vulnerability',
      'exploit', 'cve', 'ctf', 'privacy', 'encryption', 'static-analysis'],
    words: ['security', 'vulnerability', 'exploit', 'reverse engineering', 'privacy', 'encryption', '安全', '逆向'],
  },
  {
    id: 'games',
    label: { zh: '游戏', en: 'Games' },
    topics: ['game', 'games', 'gamedev', 'game-engine', 'godot', 'unity', 'minecraft', 'emulator', '2d-animation', 'pixel-art'],
    words: ['game', 'games', 'emulator', 'minecraft', '游戏'],
    languages: ['GDScript'],
  },
  {
    id: 'learn',
    label: { zh: '学习资料', en: 'Learning' },
    topics: ['education', 'tutorial', 'tutorials', 'awesome', 'awesome-list', 'course', 'learning', 'book', 'books',
      'interview', 'roadmap', 'cheatsheet'],
    words: ['tutorial', 'course', 'learn', 'learning', 'awesome', 'roadmap', 'cheatsheet', 'interview', '教程', '学习', '面试'],
  },
];

const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Latin words need word boundaries ("ai" must not match "detail"); Chinese has none.
const wordPattern = w => /^[\x00-\x7f]+$/.test(w) ? new RegExp(`(^|[^a-z0-9])${escape(w)}([^a-z0-9]|$)`) : new RegExp(escape(w));
const PATTERNS = new Map(CATEGORIES.map(c => [c.id, c.words.map(wordPattern)]));

/** Whether one topic hits the list: exactly, or as a part between dashes ("ai-agents" → "ai", "agents"). */
function topicHits(topic, list) {
  const t = topic.toLowerCase();
  return list.includes(t) || t.split('-').some(part => list.includes(part));
}

/** The ids of the channels this repo belongs to, in CATEGORIES order. */
export function categoriesOf(repo) {
  const topics = repo.topics || [];
  const s = repo.summary || {};
  const text = [repo.name, repo.description, s.original, s.en, s.zh].filter(Boolean).join(' \n ')
    .replace(/[_-]+/g, ' ').toLowerCase();
  return CATEGORIES.filter(c =>
    topics.some(tp => topicHits(tp, c.topics)) ||
    (c.languages || []).includes(repo.language) ||
    PATTERNS.get(c.id).some(re => re.test(text)),
  ).map(c => c.id);
}

export const inCategory = (repo, id) => !id || categoriesOf(repo).includes(id);
