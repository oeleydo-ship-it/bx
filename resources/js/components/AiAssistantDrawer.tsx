import React, { useEffect, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    ArrowUpRight,
    Bot,
    CalendarClock,
    FileText,
    PenTool,
    RotateCcw,
    Send,
    Sparkles,
    X,
} from 'lucide-react';
import { Badge, Button, Input } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

interface ActionCard {
    type: string;
    title: string;
    subtitle: string;
    badge: string;
    tone?: 'blue' | 'purple' | 'green' | 'amber' | 'red';
    href: string;
}

interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    text: string;
    cards?: ActionCard[];
    suggestions?: string[];
}

interface BriefingData {
    organization: string;
    plan: string;
    storage_percent: number;
    counts: {
        documents: number;
        pending_reviews: number;
        pending_signatures: number;
        expired_reminders: number;
        expiring_soon_reminders: number;
        active_requests: number;
    };
}

const DEFAULT_PROMPTS = [
    'Full status of all modules',
    'What renewals or documents are expiring?',
    'Show pending signatures & client reviews',
    'Find my recent documents',
];

function getCsrfToken(): string {
    return document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content || '';
}

function renderFormattedReply(text: string): React.ReactNode {
    return text.split('\n').map((line, i) => {
        const parts = line.split(/(\*\*[^*]+\*\*)/g);
        return (
            <p key={i} className={i > 0 ? 'mt-1' : ''}>
                {parts.map((part, idx) =>
                    part.startsWith('**') && part.endsWith('**') ? (
                        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
                            {part.slice(2, -2)}
                        </strong>
                    ) : (
                        <React.Fragment key={idx}>{part}</React.Fragment>
                    )
                )}
            </p>
        );
    });
}

export function AiAssistantDrawer({
    open,
    onClose,
}: {
    open: boolean;
    onClose: () => void;
}) {
    const [briefing, setBriefing] = useState<BriefingData | null>(null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        fetch('/ai-chat/briefing', { headers: { Accept: 'application/json' } })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (data) setBriefing(data);
            })
            .catch(() => {});
    }, [open]);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages, loading]);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    const sendMessage = async (textToSend?: string) => {
        const content = (textToSend ?? input).trim();
        if (!content || loading) return;

        const userMsg: ChatMessage = {
            id: crypto.randomUUID(),
            role: 'user',
            text: content,
        };
        setMessages((prev) => [...prev, userMsg]);
        if (!textToSend) setInput('');
        setLoading(true);

        try {
            const res = await fetch('/ai-chat/message', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': getCsrfToken(),
                },
                body: JSON.stringify({ message: content }),
            });

            if (!res.ok) throw new Error('Unable to reach AI Assistant.');
            const data = await res.json();

            setMessages((prev) => [
                ...prev,
                {
                    id: crypto.randomUUID(),
                    role: 'assistant',
                    text: data.reply || 'Done.',
                    cards: data.cards || [],
                    suggestions: data.suggestions || [],
                },
            ]);
        } catch {
            setMessages((prev) => [
                ...prev,
                {
                    id: crypto.randomUUID(),
                    role: 'assistant',
                    text: 'Sorry, I encountered an error checking your workspace. Please try again.',
                },
            ]);
        } finally {
            setLoading(false);
        }
    };

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex justify-end">
            <div className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]" onClick={onClose} />

            <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
                {/* Drawer Header */}
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-blue-600 text-white shadow-xs">
                            <Sparkles className="h-4 w-4" />
                        </div>
                        <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                                BoxDocuments AI
                            </div>
                            <div className="text-2xs text-slate-500">
                                Workspace Analyst · Live Data
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-1">
                        {messages.length > 0 && (
                            <button
                                type="button"
                                title="Clear conversation"
                                onClick={() => setMessages([])}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                            >
                                <RotateCcw className="h-4 w-4" />
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                </div>

                {/* Live Workspace Pulse Strip */}
                {briefing && (
                    <div className="grid grid-cols-3 gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-2xs dark:border-slate-800 dark:bg-slate-950/60">
                        <button
                            type="button"
                            onClick={() => sendMessage('What renewals or documents are expiring?')}
                            className="flex flex-col rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:border-amber-400 dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
                        >
                            <span className="flex items-center gap-1 text-slate-500">
                                <CalendarClock className="h-3 w-3 text-amber-500" /> Renewals
                            </span>
                            <span className="mt-0.5 font-bold text-slate-900 dark:text-white">
                                {briefing.counts.expired_reminders + briefing.counts.expiring_soon_reminders} due
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => sendMessage('What needs my signature?')}
                            className="flex flex-col rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:border-emerald-400 dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
                        >
                            <span className="flex items-center gap-1 text-slate-500">
                                <PenTool className="h-3 w-3 text-emerald-600" /> Signatures
                            </span>
                            <span className="mt-0.5 font-bold text-slate-900 dark:text-white">
                                {briefing.counts.pending_signatures} pending
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => sendMessage('Show pending client reviews')}
                            className="flex flex-col rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900 cursor-pointer"
                        >
                            <span className="flex items-center gap-1 text-slate-500">
                                <FileText className="h-3 w-3 text-blue-600" /> Reviews
                            </span>
                            <span className="mt-0.5 font-bold text-slate-900 dark:text-white">
                                {briefing.counts.pending_reviews} waiting
                            </span>
                        </button>
                    </div>
                )}

                {/* Chat Messages Body */}
                <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4">
                    {messages.length === 0 ? (
                        <div className="space-y-4 pt-2">
                            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                                    <Bot className="h-4 w-4 text-blue-600" />
                                    How can I help with {briefing?.organization || 'your workspace'}?
                                </div>
                                <p className="mt-1.5 leading-relaxed">
                                    Ask me to find documents, check expiring licenses or subscriptions, list pending
                                    signatures or client reviews, or report the live status of every module.
                                </p>
                            </div>

                            <div className="space-y-1.5">
                                <div className="text-2xs font-semibold tracking-wider text-slate-400 uppercase">
                                    Quick Prompts
                                </div>
                                {DEFAULT_PROMPTS.map((prompt) => (
                                    <button
                                        key={prompt}
                                        type="button"
                                        onClick={() => sendMessage(prompt)}
                                        className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:border-blue-400 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-700 cursor-pointer"
                                    >
                                        <span>{prompt}</span>
                                        <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : (
                        messages.map((msg) => (
                            <div
                                key={msg.id}
                                className={cn('flex flex-col gap-2', msg.role === 'user' ? 'items-end' : 'items-start')}
                            >
                                <div
                                    className={cn(
                                        'max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed',
                                        msg.role === 'user'
                                            ? 'bg-blue-600 text-white'
                                            : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                                    )}
                                >
                                    {msg.role === 'user' ? msg.text : renderFormattedReply(msg.text)}
                                </div>

                                {/* Actionable Result Cards */}
                                {msg.cards && msg.cards.length > 0 && (
                                    <div className="w-full space-y-1.5">
                                        {msg.cards.map((card, idx) => (
                                            <Link
                                                key={idx}
                                                href={card.href}
                                                onClick={onClose}
                                                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs transition-colors hover:border-blue-400 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
                                            >
                                                <div className="min-w-0">
                                                    <div className="truncate font-semibold text-slate-900 dark:text-white">
                                                        {card.title}
                                                    </div>
                                                    <div className="truncate text-2xs text-slate-500">
                                                        {card.subtitle}
                                                    </div>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-1.5">
                                                    <Badge variant={card.tone || 'default'}>{card.badge}</Badge>
                                                    <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
                                                </div>
                                            </Link>
                                        ))}
                                    </div>
                                )}

                                {/* Follow-up Suggestions */}
                                {msg.suggestions && msg.suggestions.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                                        {msg.suggestions.map((sug) => (
                                            <button
                                                key={sug}
                                                type="button"
                                                onClick={() => sendMessage(sug)}
                                                className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-2xs font-medium text-slate-600 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                                            >
                                                {sug}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ))
                    )}

                    {loading && (
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                            <Sparkles className="h-3.5 w-3.5 animate-pulse text-blue-600" />
                            Analyzing live workspace data...
                        </div>
                    )}
                </div>

                {/* Chat Input Bar */}
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        sendMessage();
                    }}
                    className="flex items-center gap-2 border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                >
                    <Input
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder="Ask about files, renewals, signatures, status..."
                        disabled={loading}
                        className="flex-1"
                    />
                    <Button type="submit" size="icon" disabled={loading || !input.trim()}>
                        <Send className="h-4 w-4" />
                    </Button>
                </form>
            </aside>
        </div>
    );
}
