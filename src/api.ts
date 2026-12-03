import type { Note, TagSummary, User } from './types';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

interface AuthResponse {
  user: User;
  token: string;
}

interface NotesListResponse {
  notes: Note[];
  tags: TagSummary[];
}

interface NoteMutationResponse {
  note: Note;
  tags: TagSummary[];
}

interface DeleteNoteResponse {
  deleted: boolean;
  tags: TagSummary[];
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof payload?.error === 'string'
        ? payload.error
        : `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return payload as T;
}

export function registerAccount(
  username: string,
  email: string,
  password: string,
): Promise<AuthResponse> {
  return requestJson<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, email, password }),
  });
}

export function loginAccount(
  identifier: string,
  password: string,
): Promise<AuthResponse> {
  return requestJson<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password }),
  });
}

export function logoutAccount(token: string | null): Promise<{ message: string }> {
  return requestJson<{ message: string }>(
    '/api/auth/logout',
    { method: 'POST' },
    token,
  );
}

export function fetchNotes(
  token: string,
  filters: { tags?: string[]; q?: string; pinned?: boolean } = {},
): Promise<NotesListResponse> {
  const params = new URLSearchParams();
  if (filters.tags && filters.tags.length > 0) {
    params.set('tags', filters.tags.join(','));
  }
  if (filters.q && filters.q.trim()) {
    params.set('q', filters.q.trim());
  }
  if (filters.pinned) {
    params.set('pinned', 'true');
  }
  const query = params.toString();
  return requestJson<NotesListResponse>(
    query ? `/api/notes?${query}` : '/api/notes',
    { method: 'GET' },
    token,
  );
}

export function createNote(
  token: string,
  input: { title: string; content: string; tags: string[]; is_pinned: boolean },
): Promise<NoteMutationResponse> {
  return requestJson<NoteMutationResponse>(
    '/api/notes',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function updateNote(
  token: string,
  noteId: number,
  input: { title: string; content: string; tags: string[]; is_pinned: boolean },
): Promise<NoteMutationResponse> {
  return requestJson<NoteMutationResponse>(
    `/api/notes/${noteId}`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function deleteNote(
  token: string,
  noteId: number,
): Promise<DeleteNoteResponse> {
  return requestJson<DeleteNoteResponse>(
    `/api/notes/${noteId}`,
    { method: 'DELETE' },
    token,
  );
}
