import { supabase, isSupabaseConfigured } from './supabase.js';

export const state = {
  ready: false,
  session: null,
  user: null,
  profile: null,
};

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  listeners.forEach((fn) => fn(state));
}

export async function loadProfile(userId) {
  if (!supabase || !userId) {
    state.profile = null;
    return null;
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, avatar_url, role, created_at')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    console.error('Gagal memuat profil:', error.message);
    return null;
  }

  state.profile = data;
  return data;
}

export async function initAuth() {
  if (!isSupabaseConfigured || !supabase) {
    state.ready = true;
    notify();
    return;
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  state.session = session;
  state.user = session?.user ?? null;

  if (state.user) {
    await loadProfile(state.user.id);
  }

  state.ready = true;
  notify();

  supabase.auth.onAuthStateChange(async (_event, nextSession) => {
    const prevUserId = state.user?.id;
    state.session = nextSession;
    state.user = nextSession?.user ?? null;

    if (state.user && state.user.id !== prevUserId) {
      await loadProfile(state.user.id);
    } else if (!state.user) {
      state.profile = null;
    }

    notify();
  });
}

export function isAdmin() {
  return state.profile?.role === 'admin';
}

export async function signOut() {
  if (!supabase) return;
  await supabase.auth.signOut();
  state.session = null;
  state.user = null;
  state.profile = null;
  notify();
}