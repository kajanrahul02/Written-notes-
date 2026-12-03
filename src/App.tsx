import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, LogOut, Search, Tag as TagIcon, X } from 'lucide-react';
import {
  ApiError,
  createNote,
  deleteNote,
  fetchNotes,
  logoutAccount,
  updateNote,
} from './api';
import { AuthScreen } from './components/AuthScreen';
import { NoteCard } from './components/NoteCard';
import { NoteComposer } from './components/NoteComposer';
import type { AuthView, Note, TagSummary, User, WorkspaceFilter } from './types';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authView, setAuthView] = useState<AuthView>('login');

  const [notes, setNotes] = useState<Note[]>([]);
  const [tags, setTags] = useState<TagSummary[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [workspaceFilter, setWorkspaceFilter] = useState<WorkspaceFilter>('all');

  const [loadingNotes, setLoadingNotes] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const handleAuthenticated = (nextUser: User, nextToken: string) => {
    setUser(nextUser);
    setToken(nextToken);
    setSelectedTags([]);
    setSearchQuery('');
    setWorkspaceFilter('all');
    setLoadError(null);
  };

  const handleSignOut = async () => {
    const activeToken = token;
    setToken(null);
    setUser(null);
    setNotes([]);
    setTags([]);
    setSelectedTags([]);
    setSearchQuery('');
    setAuthView('login');
    try {
      await logoutAccount(activeToken);
    } catch {
      // Session already cleared in client memory
    }
  };

  const loadNotes = useCallback(async () => {
    if (!token) return;
    setLoadingNotes(true);
    setLoadError(null);
    try {
      const data = await fetchNotes(token, {
        tags: selectedTags,
        q: searchQuery,
        pinned: workspaceFilter === 'pinned',
      });
      setNotes(data.notes);
      setTags(data.tags);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
        setUser(null);
        return;
      }
      setLoadError(
        err instanceof ApiError ? err.message : 'Unable to load your notes right now.',
      );
    } finally {
      setLoadingNotes(false);
    }
  }, [token, selectedTags, searchQuery, workspaceFilter]);

  useEffect(() => {
    if (!token) return;
    const handle = setTimeout(() => {
      void loadNotes();
    }, 120);
    return () => clearTimeout(handle);
  }, [token, loadNotes]);

  const handleCreateNote = async (input: {
    title: string;
    content: string;
    tags: string[];
    is_pinned: boolean;
  }) => {
    if (!token) return;
    const res = await createNote(token, input);
    setTags(res.tags);

    const matchesFilter =
      (workspaceFilter !== 'pinned' || res.note.is_pinned) &&
      selectedTags.every((t) => res.note.tags.includes(t)) &&
      (!searchQuery.trim() ||
        res.note.title.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
        res.note.content.toLowerCase().includes(searchQuery.trim().toLowerCase()));

    if (matchesFilter) {
      await loadNotes();
    } else {
      setSelectedTags([]);
      setSearchQuery('');
      setWorkspaceFilter('all');
    }
  };

  const handleUpdateNote = async (
    noteId: number,
    input: { title: string; content: string; tags: string[]; is_pinned: boolean },
  ) => {
    if (!token) return;
    const res = await updateNote(token, noteId, input);
    setTags(res.tags);
    await loadNotes();
  };

  const handleDeleteNote = async (noteId: number) => {
    if (!token) return;
    const res = await deleteNote(token, noteId);
    setTags(res.tags);
    setSelectedTags((prev) =>
      prev.filter((tagName) => res.tags.some((existing) => existing.name === tagName)),
    );
    setNotes((prev) => prev.filter((item) => item.id !== noteId));
  };

  const toggleTagFilter = (tagName: string) => {
    setSelectedTags((prev) =>
      prev.includes(tagName) ? prev.filter((item) => item !== tagName) : [...prev, tagName],
    );
  };

  const clearFilters = () => {
    setSelectedTags([]);
    setSearchQuery('');
    setWorkspaceFilter('all');
  };

  if (!user || !token) {
    return (
      <AuthScreen
        view={authView}
        onChangeView={setAuthView}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const hasActiveFilters =
    selectedTags.length > 0 || searchQuery.trim().length > 0 || workspaceFilter === 'pinned';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-[1240px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Written Note
          </span>

          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setWorkspaceFilter('all')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                workspaceFilter === 'all'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              All Notes
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceFilter('pinned')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                workspaceFilter === 'pinned'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Pinned
            </button>
          </nav>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-sm text-slate-600 truncate max-w-[180px]">
              {user.username}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1240px] w-full mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <aside className="lg:col-span-4 lg:sticky lg:top-8">
            <NoteComposer existingTags={tags} onSave={handleCreateNote} />
          </aside>

          <section className="lg:col-span-8 space-y-5" aria-label="Saved notes">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search notes by title or content..."
                    aria-label="Search notes"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-10 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {notes.length} {notes.length === 1 ? 'note' : 'notes'}
                  </span>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      Clear filters
                    </button>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 mr-1">
                  <TagIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  Filter by tag:
                </span>

                <button
                  type="button"
                  onClick={() => setSelectedTags([])}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedTags.length === 0
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  All
                </button>

                {tags.length === 0 ? (
                  <span className="text-xs text-slate-400">
                    Add tags when saving a note to filter here.
                  </span>
                ) : (
                  tags.map((tag) => {
                    const active = selectedTags.includes(tag.name);
                    return (
                      <button
                        key={tag.name}
                        type="button"
                        onClick={() => toggleTagFilter(tag.name)}
                        aria-pressed={active}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                        }`}
                      >
                        <span>#{tag.name}</span>
                        <span
                          className={`ml-1.5 font-mono tabular-nums ${
                            active ? 'text-blue-100' : 'text-slate-400'
                          }`}
                        >
                          {tag.count}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {loadError && (
              <div
                role="alert"
                className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{loadError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadNotes()}
                  className="text-xs font-semibold text-red-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {loadingNotes && notes.length === 0 ? (
              <div className="space-y-4" aria-label="Loading notes">
                {[1, 2, 3].map((item) => (
                  <div
                    key={item}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 animate-pulse"
                  >
                    <div className="h-5 w-1/3 bg-slate-200 rounded" />
                    <div className="h-4 w-5/6 bg-slate-100 rounded" />
                    <div className="h-4 w-2/3 bg-slate-100 rounded" />
                  </div>
                ))}
              </div>
            ) : notes.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  {hasActiveFilters ? 'No notes match your current filter' : 'No saved notes yet'}
                </h3>
                <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
                  {hasActiveFilters
                    ? 'Try clearing the selected tag filter or adjusting your search query.'
                    : 'Write your first note using the form on the left and click Save Note to store it in your account.'}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {notes.map((note) => (
                  <NoteCard
                    key={note.id}
                    note={note}
                    selectedTags={selectedTags}
                    onToggleTagFilter={toggleTagFilter}
                    onUpdate={handleUpdateNote}
                    onDelete={handleDeleteNote}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
