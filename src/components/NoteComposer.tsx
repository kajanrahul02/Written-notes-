import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { AlertCircle, Check, Pin, Plus, X } from 'lucide-react';
import type { TagSummary } from '../types';

interface NoteComposerProps {
  existingTags: TagSummary[];
  onSave: (input: {
    title: string;
    content: string;
    tags: string[];
    is_pinned: boolean;
  }) => Promise<void>;
}

function parseTagTokens(raw: string): string[] {
  return raw
    .split(',')
    .map((part) => part.trim().replace(/^#+/, '').toLowerCase())
    .filter(Boolean);
}

export function NoteComposer({ existingTags, onSave }: NoteComposerProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mergeTags = (incoming: string[]) => {
    setTags((prev) => {
      const next = [...prev];
      for (const t of incoming) {
        if (!next.includes(t) && next.length < 20) {
          next.push(t);
        }
      }
      return next;
    });
  };

  const commitPendingTagInput = () => {
    const parsed = parseTagTokens(tagInput);
    if (parsed.length > 0) {
      mergeTags(parsed);
      setTagInput('');
    }
  };

  const handleTagKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commitPendingTagInput();
    } else if (event.key === 'Backspace' && !tagInput && tags.length > 0) {
      setTags((prev) => prev.slice(0, -1));
    }
  };

  const toggleSuggestedTag = (tagName: string) => {
    setTags((prev) =>
      prev.includes(tagName)
        ? prev.filter((t) => t !== tagName)
        : prev.length < 20
          ? [...prev, tagName]
          : prev,
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSavedNotice(false);

    const pendingTags = parseTagTokens(tagInput);
    const mergedTags = [...tags];
    for (const t of pendingTags) {
      if (!mergedTags.includes(t) && mergedTags.length < 20) {
        mergedTags.push(t);
      }
    }

    if (!title.trim() && !content.trim()) {
      setError('Write a title or note content before saving.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        title: title.trim(),
        content: content.trim(),
        tags: mergedTags,
        is_pinned: isPinned,
      });
      setTitle('');
      setContent('');
      setTagInput('');
      setTags([]);
      setIsPinned(false);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2400);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save note.');
    } finally {
      setSaving(false);
    }
  };

  const suggestedTags = existingTags.slice(0, 8);

  return (
    <section
      aria-label="Create note"
      className="bg-white border border-slate-200 rounded-xl p-6"
    >
      <div className="flex items-center justify-between gap-4 mb-5">
        <h2 className="font-display text-lg font-bold text-slate-900">New Note</h2>
        {savedNotice && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            Saved
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="note-title" className="block text-sm font-medium text-slate-700 mb-1.5">
            Title
          </label>
          <input
            id="note-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder="Note title..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div>
          <label htmlFor="note-content" className="block text-sm font-medium text-slate-700 mb-1.5">
            Note
          </label>
          <textarea
            id="note-content"
            rows={5}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={20000}
            placeholder="Write your note..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 leading-relaxed placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 resize-y"
          />
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-2 mb-1.5">
            <label htmlFor="note-tags" className="block text-sm font-medium text-slate-700">
              Tags
            </label>
            <span className="text-xs text-slate-500">Comma or Enter to add</span>
          </div>

          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                >
                  <span>#{tag}</span>
                  <button
                    type="button"
                    onClick={() => setTags((prev) => prev.filter((item) => item !== tag))}
                    aria-label={`Remove tag ${tag}`}
                    className="text-slate-400 hover:text-slate-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              id="note-tags"
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleTagKeyDown}
              placeholder="e.g. work, ideas, reading"
              className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            <button
              type="button"
              onClick={commitPendingTagInput}
              disabled={!tagInput.trim()}
              aria-label="Add tag"
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add
            </button>
          </div>

          {suggestedTags.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500 mr-0.5">Existing:</span>
              {suggestedTags.map((item) => {
                const active = tags.includes(item.name);
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => toggleSuggestedTag(item.name)}
                    className={`rounded-md px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    #{item.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-2 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setIsPinned((prev) => !prev)}
            aria-pressed={isPinned}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isPinned
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Pin className="w-3.5 h-3.5" aria-hidden="true" />
            {isPinned ? 'Pinned' : 'Pin note'}
          </button>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Note'}
          </button>
        </div>
      </form>
    </section>
  );
}
