import { useState, type FormEvent } from 'react';
import { AlertCircle, Check, Pencil, Pin, Trash2, X } from 'lucide-react';
import type { Note } from '../types';

interface NoteCardProps {
  note: Note;
  selectedTags: string[];
  onToggleTagFilter: (tagName: string) => void;
  onUpdate: (
    noteId: number,
    input: { title: string; content: string; tags: string[]; is_pinned: boolean },
  ) => Promise<void>;
  onDelete: (noteId: number) => Promise<void>;
}

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function parseTagInput(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim().replace(/^#+/, '').toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

export function NoteCard({
  note,
  selectedTags,
  onToggleTagFilter,
  onUpdate,
  onDelete,
}: NoteCardProps) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [editTitle, setEditTitle] = useState(note.title);
  const [editContent, setEditContent] = useState(note.content);
  const [editTagsText, setEditTagsText] = useState(note.tags.join(', '));
  const [editPinned, setEditPinned] = useState(note.is_pinned);

  const startEditing = () => {
    setEditTitle(note.title);
    setEditContent(note.content);
    setEditTagsText(note.tags.join(', '));
    setEditPinned(note.is_pinned);
    setEditError(null);
    setConfirmingDelete(false);
    setEditing(true);
  };

  const handleTogglePin = async () => {
    setBusy(true);
    try {
      await onUpdate(note.id, {
        title: note.title,
        content: note.content,
        tags: note.tags,
        is_pinned: !note.is_pinned,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEditError(null);
    if (!editTitle.trim() && !editContent.trim()) {
      setEditError('Note cannot be empty.');
      return;
    }

    setBusy(true);
    try {
      await onUpdate(note.id, {
        title: editTitle.trim(),
        content: editContent.trim(),
        tags: parseTagInput(editTagsText),
        is_pinned: editPinned,
      });
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update note.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    setBusy(true);
    try {
      await onDelete(note.id);
    } finally {
      setBusy(false);
      setConfirmingDelete(false);
    }
  };

  if (editing) {
    return (
      <article className="bg-white border border-blue-300 rounded-xl p-5">
        {editError && (
          <div
            role="alert"
            className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{editError}</span>
          </div>
        )}
        <form onSubmit={handleSaveEdit} className="space-y-3">
          <div>
            <label
              htmlFor={`edit-title-${note.id}`}
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Title
            </label>
            <input
              id={`edit-title-${note.id}`}
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label
              htmlFor={`edit-content-${note.id}`}
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Content
            </label>
            <textarea
              id={`edit-content-${note.id}`}
              rows={4}
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 leading-relaxed focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label
              htmlFor={`edit-tags-${note.id}`}
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Tags (comma-separated)
            </label>
            <input
              id={`edit-tags-${note.id}`}
              type="text"
              value={editTagsText}
              onChange={(e) => setEditTagsText(e.target.value)}
              placeholder="work, planning, personal"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="pt-1 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setEditPinned((prev) => !prev)}
              aria-pressed={editPinned}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                editPinned
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Pin className="w-3.5 h-3.5" aria-hidden="true" />
              {editPinned ? 'Pinned' : 'Pin'}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                {busy ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </article>
    );
  }

  const wordCount = countWords(note.content);

  return (
    <article
      className={`rounded-xl border p-5 transition-colors ${
        note.is_pinned ? 'border-blue-200 bg-white' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <h3 className="font-display text-base font-semibold text-slate-900 leading-snug">
          {note.title}
        </h3>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleTogglePin}
            disabled={busy}
            aria-label={note.is_pinned ? 'Unpin note' : 'Pin note'}
            title={note.is_pinned ? 'Unpin note' : 'Pin note'}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              note.is_pinned
                ? 'text-blue-600 bg-blue-50 hover:bg-blue-100'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Pin className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={startEditing}
            disabled={busy}
            aria-label="Edit note"
            title="Edit note"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
          </button>

          {confirmingDelete ? (
            <div className="flex items-center gap-1 ml-1">
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={busy}
                className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors cursor-pointer"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                disabled={busy}
                className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 rounded-md transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              disabled={busy}
              aria-label="Delete note"
              title="Delete note"
              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {note.content && (
        <p className="mt-2.5 text-[15px] text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
          {note.content}
        </p>
      )}

      {note.tags.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {note.tags.map((tag) => {
            const isSelected = selectedTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => onToggleTagFilter(tag)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                #{tag}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
        {note.is_pinned && (
          <>
            <span className="font-sans font-medium text-blue-700">Pinned</span>
            <span aria-hidden="true">·</span>
          </>
        )}
        <span>Updated {formatDate(note.updated_at)}</span>
        <span aria-hidden="true">·</span>
        <span>
          {wordCount} {wordCount === 1 ? 'word' : 'words'}
        </span>
      </div>
    </article>
  );
}
