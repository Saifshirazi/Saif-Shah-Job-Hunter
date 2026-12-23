import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/store';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  async function submit(e: FormEvent, signUp = false) {
    e.preventDefault(); setMsg('');
    const { error } = signUp ? await supabase!.auth.signUp({ email, password }) : await supabase!.auth.signInWithPassword({ email, password });
    setMsg(error ? error.message : signUp ? 'Check your email to confirm, then sign in.' : '');
  }
  return (
    <form onSubmit={submit} className="card mx-auto mt-16 max-w-sm space-y-3">
      <h1 className="text-xl font-bold">Saif AI Job Hunter</h1>
      <input className="input" type="email" required autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input className="input" type="password" required minLength={8} autoComplete="current-password" placeholder="Password (8+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="flex gap-2"><button className="btn-primary">Sign in</button><button type="button" className="btn" onClick={(e) => submit(e, true)}>Create account</button></div>
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </form>
  );
}
