export interface User {
  id: number;
  username: string;
  email: string;
  created_at: string;
}

export interface Note {
  id: number;
  user_id: number;
  title: string;
  content: string;
  is_pinned: boolean;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface TagSummary {
  name: string;
  count: number;
}

export type AuthView = 'login' | 'register';

export type WorkspaceFilter = 'all' | 'pinned';
