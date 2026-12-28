import { useEffect, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Copy,
  Globe,
  Loader2,
  MessageSquare,
  PenLine,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';

interface AiAssistantViewProps {
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  section?: 'both' | 'chat-only' | 'editor-only';
}

type AiLanguage = 'Kiswahili' | 'English' | 'Français' | 'Español' | 'Português' | 'العربية';
type EditAction = 'proofread' | 'rewrite' | 'translate' | 'shorten' | 'expand' | 'caption';
type EditTone = 'Hype Gaming' | 'Kirafiki' | 'Kitaalamu' | 'Rasmi';

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
}

const LANGUAGES: Array<{ value: AiLanguage; label: string }> = [
  { value: 'Kiswahili', label: 'Kiswahili' },
  { value: 'English', label: 'English' },
  { value: 'Français', label: 'Français' },
  { value: 'Español', label: 'Español' },
  { value: 'Português', label: 'Português' },
  { value: 'العربية', label: 'العربية' },
];

const ACTIONS: Array<{ id: EditAction; label: string; hint: string }> = [
  { id: 'proofread', label: 'Sahihisha', hint: 'Fix grammar & spelling' },
  { id: 'rewrite', label: 'Andika Upya', hint: 'Rewrite clearly' },
  { id: 'translate', label: 'Tafsiri', hint: 'Translate language' },
  { id: 'shorten', label: 'Fupisha', hint: 'Shorten text' },
  { id: 'expand', label: 'Refusha', hint: 'Add more detail' },
  { id: 'caption', label: 'Caption', hint: 'Match Day post' },
];

const TONES: EditTone[] = ['Hype Gaming', 'Kirafiki', 'Kitaalamu', 'Rasmi'];

const STARTER_PROMPTS: Record<AiLanguage, string[]> = {
  Kiswahili: [
    'Niandikie tangazo kali la mechi ya leo',
    'Nisaidie kuandika bio ya profaili ya mchezaji',
    'Tafsiri ujumbe huu kwenda Kiingereza',
    'Sheria fupi za mashindano ya ligi',
  ],
  English: [
    'Write a hype Match Day announcement for today',
    'Help me write a football gamer profile bio',
    'Draft short league tournament rules',
    'Translate a message into Kiswahili',
  ],
  Français: [
    'Écris une annonce Match Day dynamique',
    'Aide-moi à rédiger ma bio de joueur',
    'Propose des règles simples pour un tournoi',
  ],
  Español: [
    'Escribe un anuncio de Match Day emocionante',
    'Ayúdame a crear una biografía gamer',
    'Redacta reglas cortas para una liga',
  ],
  Português: [
    'Escreva um anúncio de Match Day animado',
    'Ajude-me a criar uma bio de jogador',
    'Crie regras curtas para um torneio',
  ],
  'العربية': [
    'اكتب إعلانًا حماسيًا لمباراة اليوم',
    'ساعدني في كتابة نبذة لاعب كرة قدم',
    'اكتب قوانين مختصرة للبطولة',
  ],
};

function makeTurnId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function AiAssistantView({ onToast, section = 'both' }: AiAssistantViewProps) {
  const showEditor = section === 'both' || section === 'editor-only';
  const showChat = section === 'both' || section === 'chat-only';
  const [mobilePanel, setMobilePanel] = useState<'editor' | 'chat'>(
    section === 'chat-only' ? 'chat' : 'editor',
  );
  const [language, setLanguage] = useState<AiLanguage>(() => {
    try {
      const saved = window.localStorage.getItem('lega_ai_language') as AiLanguage | null;
      if (saved && LANGUAGES.some((l) => l.value === saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return 'Kiswahili';
  });

  // Text Editor state
  const [draftText, setDraftText] = useState('');
  const [editedText, setEditedText] = useState('');
  const [tone, setTone] = useState<EditTone>('Hype Gaming');
  const [activeAction, setActiveAction] = useState<EditAction | null>(null);
  const [editorError, setEditorError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Chat state
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem('lega_ai_language', language);
    } catch {
      // Ignore storage errors
    }
  }, [language]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, chatLoading]);

  const wordCount = draftText.trim() ? draftText.trim().split(/\s+/).length : 0;

  const copyText = async (text: string, id: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onToast('Copied!', 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      onToast('Unable to copy text.', 'error');
    }
  };

  const runEditAction = async (action: EditAction) => {
    const clean = draftText.trim();
    if (!clean) {
      setEditorError('Andika au bandika maandishi kwanza.');
      return;
    }
    setEditorError('');
    setActiveAction(action);
    try {
      const res = await fetch('/api/ai/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: clean,
          action,
          targetLanguage: language,
          tone,
        }),
      });
      const data = (await res.json()) as { result?: string; error?: string };
      if (!res.ok || !data.result) {
        throw new Error(data.error || 'Imeshindikana kuhariri maandishi.');
      }
      setEditedText(data.result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Imeshindikana kuwasiliana na AI.';
      setEditorError(msg);
      onToast(msg, 'error');
    } finally {
      setActiveAction(null);
    }
  };

  const sendChatMessage = async (overrideText?: string) => {
    const clean = (overrideText ?? chatInput).trim();
    if (!clean || chatLoading) return;

    const userTurn: ChatTurn = { id: makeTurnId(), role: 'user', text: clean };
    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    if (!overrideText) setChatInput('');
    setChatError('');
    setChatLoading(true);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          language,
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Imeshindikana kupata jibu la AI.');
      }
      setMessages((prev) => [...prev, { id: makeTurnId(), role: 'model', text: data.reply || '' }]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Imeshindikana kuwasiliana na AI.';
      setChatError(msg);
      onToast(msg, 'error');
    } finally {
      setChatLoading(false);
    }
  };

  const moveToEditor = (text: string) => {
    setDraftText(text);
    setMobilePanel('editor');
    onToast('Imehamishiwa kwenye Mhariri!', 'info');
  };

  const sendDraftToChat = (text: string) => {
    if (!text.trim()) return;
    setMobilePanel('chat');
    setChatInput(
      language === 'Kiswahili'
        ? `Nisaidie kuboresha maandishi haya:\n\n${text}`
        : `Help me improve this text:\n\n${text}`,
    );
  };

  const starterList = STARTER_PROMPTS[language] || STARTER_PROMPTS.Kiswahili;

  return (
    <div className="space-y-6">
      {/* Header & Language Switcher */}
      <section className="relative overflow-hidden rounded-3xl lega-stadium-bg border border-blue-500/25 p-5 sm:p-6">
        <div className="absolute inset-0 lega-pitch-grid opacity-45 pointer-events-none" />
        <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-blue-600 to-purple-600 flex items-center justify-center shadow-lg shadow-blue-950/60 shrink-0">
              {section === 'editor-only' ? (
                <PenLine className="h-6 w-6 text-white" />
              ) : (
                <Sparkles className="h-6 w-6 text-white" />
              )}
            </div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white leading-none">
                {section === 'editor-only'
                  ? 'Edita Maandishi & Lugha (Admin)'
                  : section === 'chat-only'
                  ? 'AI Chat Msaidizi'
                  : 'Msaidizi AI · Maandishi & Lugha'}
              </h1>
              <p className="text-xs sm:text-sm text-blue-200/85 mt-1">
                {section === 'editor-only'
                  ? 'Sahihisha, andika upya, tafsiri lugha, au tengeneza caption za Match Day.'
                  : section === 'chat-only'
                  ? 'Zungumza na LEGA AI kwa lugha yoyote. (Edita Maandishi ipo kwenye Admin Panel.)'
                  : 'Hariri maandishi, tafsiri lugha, au zungumza na LEGA AI moja kwa moja.'}
              </p>
            </div>
          </div>

          {/* Language Picker */}
          <div className="flex items-center gap-2 bg-[#070B1E]/90 border border-blue-500/30 rounded-xl px-3 py-2 self-start md:self-auto">
            <Globe className="h-4 w-4 text-blue-400 shrink-0" />
            <label htmlFor="lega-ai-lang" className="text-xs font-semibold text-slate-300">
              Lugha:
            </label>
            <select
              id="lega-ai-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value as AiLanguage)}
              className="bg-transparent text-xs font-bold text-white focus:outline-none cursor-pointer"
            >
              {LANGUAGES.map((l) => (
                <option key={l.value} value={l.value} className="bg-[#0D1330] text-white">
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Mobile Toggle (only when both panels are shown) */}
        {section === 'both' && (
          <div className="relative grid grid-cols-2 gap-2 mt-4 lg:hidden">
            <button
              type="button"
              onClick={() => setMobilePanel('editor')}
              className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                mobilePanel === 'editor'
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#070B1E]/85 text-slate-300 border border-blue-500/20'
              }`}
            >
              <PenLine className="h-4 w-4" />
              Edita Maandishi
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel('chat')}
              className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                mobilePanel === 'chat'
                  ? 'bg-purple-600 text-white'
                  : 'bg-[#070B1E]/85 text-slate-300 border border-blue-500/20'
              }`}
            >
              <MessageSquare className="h-4 w-4" />
              AI Chat Msaidizi
            </button>
          </div>
        )}
      </section>

      {/* Main Workspace */}
      <div className={`grid grid-cols-1 ${section === 'both' ? 'lg:grid-cols-12' : ''} gap-6 items-start`}>
        {/* Left: Text Editor & Translator (Admin) */}
        {showEditor && (
        <section
          className={`${section === 'both' ? 'lg:col-span-6' : 'max-w-4xl w-full mx-auto'} lega-surface rounded-3xl p-5 space-y-4 ${
            section === 'both' && mobilePanel === 'chat' ? 'hidden lg:block' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PenLine className="h-5 w-5 text-blue-400" />
              <h2 className="font-display text-2xl font-bold text-white">Mhariri wa Maandishi</h2>
            </div>
            <span className="font-mono-num text-[11px] text-slate-400">
              {wordCount} words · {draftText.length}/4000
            </span>
          </div>

          {/* Input Textarea */}
          <div className="space-y-2">
            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value.slice(0, 4000))}
              rows={5}
              placeholder="Andika au bandika maandishi yako hapa (mfano: tangazo la mechi, ujumbe, bio, caption)..."
              className="w-full rounded-2xl bg-[#070B1E] border border-blue-500/25 focus:border-blue-400 focus:outline-none p-4 text-sm text-white placeholder:text-slate-500 resize-y"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-semibold text-slate-400 mr-1">Sauti:</span>
                {TONES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTone(t)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                      tone === t
                        ? 'bg-purple-600 text-white'
                        : 'bg-[#0D1536] text-slate-300 hover:text-white border border-blue-500/20'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {draftText && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftText('');
                    setEditorError('');
                  }}
                  className="text-xs text-slate-400 hover:text-red-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Futa
                </button>
              )}
            </div>
          </div>

          {/* Edit Action Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {ACTIONS.map((action) => {
              const busy = activeAction === action.id;
              return (
                <button
                  key={action.id}
                  type="button"
                  disabled={activeAction !== null}
                  onClick={() => void runEditAction(action.id)}
                  className="min-h-[46px] rounded-xl bg-[#0D1536] hover:bg-blue-600/25 disabled:opacity-60 border border-blue-500/25 hover:border-blue-400 px-3 py-2 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400 shrink-0" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                    )}
                    <span className="truncate">
                      {action.id === 'translate' ? `Tafsiri (${language})` : action.label}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 truncate">{action.hint}</div>
                </button>
              );
            })}
          </div>

          {editorError && (
            <div className="rounded-xl bg-red-950/60 border border-red-500/35 px-3.5 py-2.5 text-xs text-red-200">
              {editorError}
            </div>
          )}

          {/* Edited Result Output */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-blue-300">Matokeo ya AI ({language})</span>
              <div className="flex items-center gap-1.5">
                {editedText && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftText(editedText);
                        onToast('Matokeo yamewekwa kwenye mhariri.', 'info');
                      }}
                      className="h-8 px-2.5 rounded-lg bg-[#0D1536] hover:bg-blue-600/25 border border-blue-500/20 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowRightLeft className="h-3 w-3" />
                      Tumia
                    </button>
                    {section === 'both' && (
                      <button
                        type="button"
                        onClick={() => sendDraftToChat(editedText)}
                        className="h-8 px-2.5 rounded-lg bg-[#0D1536] hover:bg-purple-600/25 border border-purple-500/25 text-[11px] font-semibold text-purple-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <MessageSquare className="h-3 w-3" />
                        Chat
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void copyText(editedText, 'editor-out')}
                      className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === 'editor-out' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      Copy
                    </button>
                  </>
                )}
              </div>
            </div>
            <textarea
              value={editedText}
              onChange={(e) => setEditedText(e.target.value)}
              rows={5}
              placeholder="Maandishi yaliyohaririwa au kutafsiriwa na AI yataonekana hapa..."
              className="w-full rounded-2xl bg-[#050919] border border-purple-500/25 focus:border-purple-400 focus:outline-none p-4 text-sm text-slate-100 placeholder:text-slate-500 resize-y"
            />
          </div>
        </section>
        )}

        {/* Right: AI Chat Assistant */}
        {showChat && (
        <section
          className={`${section === 'both' ? 'lg:col-span-6' : 'max-w-4xl w-full mx-auto'} lega-surface rounded-3xl p-5 flex flex-col h-[600px] ${
            section === 'both' && mobilePanel === 'editor' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-blue-500/15">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-purple-400" />
              <h2 className="font-display text-2xl font-bold text-white">AI Chat Msaidizi</h2>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setChatError('');
                }}
                className="text-xs text-slate-400 hover:text-red-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Futa Chat
              </button>
            )}
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto py-4 space-y-3 pr-1">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-3 gap-4">
                <div className="h-14 w-14 rounded-2xl bg-purple-600/15 border border-purple-500/30 flex items-center justify-center">
                  <Sparkles className="h-7 w-7 text-purple-400" />
                </div>
                <div className="space-y-1">
                  <div className="font-display text-xl font-bold text-white">Uliza LEGA AI Chochote</div>
                  <p className="text-xs text-slate-400 max-w-sm">
                    Andika kwa <span className="text-white font-semibold">{language}</span> au lugha yoyote — nitakusaidia kuandika, kutafsiri, na kurekebisha maandishi.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 max-w-md">
                  {starterList.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendChatMessage(prompt)}
                      className="px-3 py-2 rounded-xl bg-[#0D1536] hover:bg-purple-600/25 border border-blue-500/20 hover:border-purple-400/50 text-xs text-slate-200 text-left cursor-pointer transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                        m.role === 'user'
                          ? 'bg-blue-600 text-white rounded-br-sm'
                          : 'bg-[#070B1E] border border-purple-500/25 text-slate-100 rounded-bl-sm'
                      }`}
                    >
                      {m.text}
                    </div>
                    {m.role === 'model' && (
                      <div className="flex items-center gap-2 mt-1 px-1">
                        <button
                          type="button"
                          onClick={() => void copyText(m.text, m.id)}
                          className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedId === m.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          Copy
                        </button>
                        {showEditor && (
                          <button
                            type="button"
                            onClick={() => moveToEditor(m.text)}
                            className="text-[11px] text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <PenLine className="h-3 w-3" />
                            Weka kwa Mhariri
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {chatLoading && (
                  <div className="flex items-start">
                    <div className="rounded-2xl rounded-bl-sm bg-[#070B1E] border border-purple-500/25 px-4 py-3 text-xs text-purple-200 inline-flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-purple-400" />
                      LEGA AI inafikiria...
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </>
            )}
          </div>

          {chatError && (
            <div className="mb-2 rounded-xl bg-red-950/60 border border-red-500/35 px-3 py-2 text-xs text-red-200">
              {chatError}
            </div>
          )}

          {/* Chat Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendChatMessage();
            }}
            className="flex items-end gap-2 pt-3 border-t border-blue-500/15"
          >
            <textarea
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value.slice(0, 2000))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendChatMessage();
                }
              }}
              rows={2}
              placeholder={`Andika ujumbe kwa ${language}...`}
              className="flex-1 rounded-2xl bg-[#070B1E] border border-blue-500/25 focus:border-purple-400 focus:outline-none px-4 py-2.5 text-sm text-white placeholder:text-slate-500 resize-none"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || chatLoading}
              className="h-11 w-11 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 disabled:opacity-50 text-white flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Send message"
            >
              {chatLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
        </section>
        )}
      </div>
    </div>
  );
}
