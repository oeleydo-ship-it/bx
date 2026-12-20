import React from 'react';
import { Head, router, useForm } from '@inertiajs/react';
import { KeyRound, PlugZap, ShieldCheck, Sparkles } from 'lucide-react';
import { AdminLayout } from '@/layouts/AdminLayout';
import {
    Badge,
    Button,
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
    Input,
    Label,
    Select,
} from '@/components/ui/primitives';

interface AiConfigProps {
    provider: 'local' | 'openai' | 'gemini' | 'anthropic' | 'deepseek';
    model: string;
    base_url: string;
    temperature: number;
    max_tokens: number;
    chat_enabled: boolean;
    processing_enabled: boolean;
    has_openai_key: boolean;
    openai_key_masked: string | null;
    has_gemini_key: boolean;
    gemini_key_masked: string | null;
    has_anthropic_key: boolean;
    anthropic_key_masked: string | null;
    has_deepseek_key: boolean;
    deepseek_key_masked: string | null;
}

const DEFAULT_MODELS: Record<string, string> = {
    local: 'boxdocs-nlp-v1',
    openai: 'gpt-4o-mini',
    gemini: 'gemini-2.0-flash',
    anthropic: 'claude-3-5-sonnet-latest',
    deepseek: 'deepseek-flash',
};

export default function AdminAiSettings({ config }: { config: AiConfigProps }) {
    const form = useForm({
        provider: config.provider || 'deepseek',
        model: config.model || 'deepseek-flash',
        base_url: config.base_url || '',
        temperature: config.temperature ?? 0.2,
        max_tokens: config.max_tokens ?? 800,
        chat_enabled: config.chat_enabled ?? true,
        processing_enabled: config.processing_enabled ?? true,
        openai_api_key: '',
        gemini_api_key: '',
        anthropic_api_key: '',
        deepseek_api_key: '',
        clear_openai_key: false,
        clear_gemini_key: false,
        clear_anthropic_key: false,
        clear_deepseek_key: false,
    });

    const handleProviderChange = (next: AiConfigProps['provider']) => {
        form.setData({
            ...form.data,
            provider: next,
            model: DEFAULT_MODELS[next] || form.data.model,
        });
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        form.put('/admin/ai-settings', {
            onSuccess: () => {
                form.setData({
                    ...form.data,
                    openai_api_key: '',
                    gemini_api_key: '',
                    anthropic_api_key: '',
                    deepseek_api_key: '',
                    clear_openai_key: false,
                    clear_gemini_key: false,
                    clear_anthropic_key: false,
                    clear_deepseek_key: false,
                });
            },
        });
    };

    return (
        <AdminLayout>
            <Head title="AI Configuration · Super Admin" />

            <div className="page-body space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                                Platform AI Configuration
                            </h1>
                            <p className="text-xs text-slate-500">
                                Centrally manage AI providers, encrypted API keys, and global feature toggles for
                                BoxDocuments AI Chat &amp; AI Document Processing.
                            </p>
                        </div>

                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => router.post('/admin/ai-settings/test')}
                    >
                        <PlugZap className="h-4 w-4 text-emerald-600" />
                        Test AI Connection
                    </Button>
                </div>

                <form onSubmit={submit} className="space-y-6">
                    {/* Active Provider & Model */}
                    <Card>
                        <CardHeader>
                            <CardTitle>Active AI Provider &amp; Model</CardTitle>
                            <CardDescription>
                                Select an external LLM provider or use the built-in local engine (automatic fallback if
                                an external API is unavailable).
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <Label htmlFor="ai-provider">Provider</Label>
                                    <Select
                                        id="ai-provider"
                                        value={form.data.provider}
                                        onChange={(e) =>
                                            handleProviderChange(e.target.value as AiConfigProps['provider'])
                                        }
                                        className="mt-1"
                                    >
                                        <option value="local">BoxDocuments Built-in Local Engine (No API Key)</option>
                                        <option value="openai">OpenAI / OpenAI-Compatible (OpenRouter, Ollama)</option>
                                        <option value="gemini">Google Gemini API</option>
                                        <option value="anthropic">Anthropic Claude API</option>
                                        <option value="deepseek">DeepSeek API (lowest cost)</option>
                                    </Select>
                                </div>
                                <div>
                                    <Label htmlFor="ai-model">Model Identifier</Label>
                                    <Input
                                        id="ai-model"
                                        value={form.data.model}
                                        onChange={(e) => form.setData('model', e.target.value)}
                                        placeholder="gpt-4o-mini / gemini-2.0-flash / claude-3-5-sonnet-latest / deepseek-flash"
                                        required
                                        className="mt-1 font-mono text-xs"
                                    />
                                </div>
                            </div>

                            {form.data.provider === 'deepseek' && (
                                <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                                    <p className="font-semibold">Cost-saving setup applied automatically</p>
                                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                                        <li>
                                            Uses <span className="font-mono">deepseek-flash</span>, DeepSeek's cheapest model.{' '}
                                            <span className="font-mono">deepseek-v4-pro</span> is stronger but costs several times more.
                                        </li>
                                        <li>"Thinking" mode is turned off, so you aren't billed for hidden reasoning tokens.</li>
                                        <li>Repeated instructions are billed at DeepSeek's much cheaper cache rate.</li>
                                        <li>Max output tokens caps the cost of each reply; 800 is plenty for summaries and chat.</li>
                                        <li>DeepSeek charges half price outside peak hours (weekdays 01:00–04:00 and 06:00–10:00 UTC are peak).</li>
                                    </ul>
                                </div>
                            )}

                            {form.data.provider === 'openai' && (
                                <div>
                                    <Label htmlFor="ai-base-url">Custom Base URL (Optional)</Label>
                                    <Input
                                        id="ai-base-url"
                                        type="url"
                                        value={form.data.base_url}
                                        onChange={(e) => form.setData('base_url', e.target.value)}
                                        placeholder="https://api.openai.com/v1 (or OpenRouter / Ollama endpoint)"
                                        className="mt-1"
                                    />
                                </div>
                            )}

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <Label htmlFor="ai-temp">Temperature (0.0 – 2.0)</Label>
                                    <Input
                                        id="ai-temp"
                                        type="number"
                                        step="0.1"
                                        min={0}
                                        max={2}
                                        value={form.data.temperature}
                                        onChange={(e) => form.setData('temperature', Number(e.target.value))}
                                        className="mt-1"
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="ai-tokens">Max Output Tokens</Label>
                                    <Input
                                        id="ai-tokens"
                                        type="number"
                                        min={100}
                                        max={8192}
                                        value={form.data.max_tokens}
                                        onChange={(e) => form.setData('max_tokens', Number(e.target.value))}
                                        className="mt-1"
                                    />
                                </div>
                            </div>

                            <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                                    <input
                                        type="checkbox"
                                        checked={form.data.chat_enabled}
                                        onChange={(e) => form.setData('chat_enabled', e.target.checked)}
                                    />
                                    Enable global <strong>BoxDocuments AI Chat</strong> assistant across all workspaces
                                </label>
                                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                                    <input
                                        type="checkbox"
                                        checked={form.data.processing_enabled}
                                        onChange={(e) => form.setData('processing_enabled', e.target.checked)}
                                    />
                                    Enable <strong>AI Document Processing</strong> module
                                </label>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Encrypted API Keys */}
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <KeyRound className="h-4 w-4 text-blue-600" />
                                Provider API Keys (Encrypted at Rest)
                            </CardTitle>
                            <CardDescription>
                                Keys are encrypted with Laravel Crypt before storage and never displayed in plaintext.
                                Leave blank to keep an existing key unchanged.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {/* OpenAI Key */}
                            <div>
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="key-openai">OpenAI / Compatible API Key</Label>
                                    <Badge variant={config.has_openai_key ? 'green' : 'default'}>
                                        {config.has_openai_key
                                            ? `Configured (${config.openai_key_masked})`
                                            : 'Not Set'}
                                    </Badge>
                                </div>
                                <Input
                                    id="key-openai"
                                    type="password"
                                    value={form.data.openai_api_key}
                                    onChange={(e) => form.setData('openai_api_key', e.target.value)}
                                    placeholder="sk-..."
                                    className="mt-1 font-mono"
                                />
                                {config.has_openai_key && (
                                    <label className="mt-1.5 flex items-center gap-2 text-2xs text-red-600">
                                        <input
                                            type="checkbox"
                                            checked={form.data.clear_openai_key}
                                            onChange={(e) => form.setData('clear_openai_key', e.target.checked)}
                                        />
                                        Clear saved OpenAI key
                                    </label>
                                )}
                            </div>

                            {/* Gemini Key */}
                            <div>
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="key-gemini">Google Gemini API Key</Label>
                                    <Badge variant={config.has_gemini_key ? 'green' : 'default'}>
                                        {config.has_gemini_key
                                            ? `Configured (${config.gemini_key_masked})`
                                            : 'Not Set'}
                                    </Badge>
                                </div>
                                <Input
                                    id="key-gemini"
                                    type="password"
                                    value={form.data.gemini_api_key}
                                    onChange={(e) => form.setData('gemini_api_key', e.target.value)}
                                    placeholder="AIza..."
                                    className="mt-1 font-mono"
                                />
                                {config.has_gemini_key && (
                                    <label className="mt-1.5 flex items-center gap-2 text-2xs text-red-600">
                                        <input
                                            type="checkbox"
                                            checked={form.data.clear_gemini_key}
                                            onChange={(e) => form.setData('clear_gemini_key', e.target.checked)}
                                        />
                                        Clear saved Gemini key
                                    </label>
                                )}
                            </div>

                            {/* Anthropic Key */}
                            <div>
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="key-anthropic">Anthropic Claude API Key</Label>
                                    <Badge variant={config.has_anthropic_key ? 'green' : 'default'}>
                                        {config.has_anthropic_key
                                            ? `Configured (${config.anthropic_key_masked})`
                                            : 'Not Set'}
                                    </Badge>
                                </div>
                                <Input
                                    id="key-anthropic"
                                    type="password"
                                    value={form.data.anthropic_api_key}
                                    onChange={(e) => form.setData('anthropic_api_key', e.target.value)}
                                    placeholder="sk-ant-..."
                                    className="mt-1 font-mono"
                                />
                                {config.has_anthropic_key && (
                                    <label className="mt-1.5 flex items-center gap-2 text-2xs text-red-600">
                                        <input
                                            type="checkbox"
                                            checked={form.data.clear_anthropic_key}
                                            onChange={(e) => form.setData('clear_anthropic_key', e.target.checked)}
                                        />
                                        Clear saved Anthropic key
                                    </label>
                                )}
                            </div>

                            {/* DeepSeek Key */}
                            <div>
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="key-deepseek">DeepSeek API Key</Label>
                                    <Badge variant={config.has_deepseek_key ? 'green' : 'default'}>
                                        {config.has_deepseek_key
                                            ? `Configured (${config.deepseek_key_masked})`
                                            : 'Not Set'}
                                    </Badge>
                                </div>
                                <Input
                                    id="key-deepseek"
                                    type="password"
                                    value={form.data.deepseek_api_key}
                                    onChange={(e) => form.setData('deepseek_api_key', e.target.value)}
                                    placeholder="sk-..."
                                    autoComplete="off"
                                    className="mt-1 font-mono"
                                />
                                {config.has_deepseek_key && (
                                    <label className="mt-1.5 flex items-center gap-2 text-2xs text-red-600">
                                        <input
                                            type="checkbox"
                                            checked={form.data.clear_deepseek_key}
                                            onChange={(e) => form.setData('clear_deepseek_key', e.target.checked)}
                                        />
                                        Clear saved DeepSeek key
                                    </label>
                                )}
                            </div>

                            <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
                                <span className="flex items-center gap-1.5 text-2xs text-slate-500">
                                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                                    All changes are recorded in Platform Audit Logs.
                                </span>
                                <Button type="submit" disabled={form.processing}>
                                    {form.processing ? 'Saving...' : 'Save AI Configuration'}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </form>
            </div>
        </AdminLayout>
    );
}
