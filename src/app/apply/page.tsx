'use client';
import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';

export default function ApplyPage() {
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<null | { ok: boolean; message: string }>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setResult(null);
    const form = new FormData(e.currentTarget);
    const answers: Record<string, string> = {};
    ['experience', 'availability', 'computer', 'why', 'other'].forEach((k) => {
      const v = form.get(k); if (typeof v === 'string') answers[k] = v;
    });
    const payload = {
      charName: form.get('charName'),
      className: form.get('className'),
      spec: form.get('spec'),
      role: form.get('role'),
      answers,
    };
    const res = await fetch('/api/applications', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.status === 401) { setResult({ ok: false, message: 'Please sign in with Discord first.' }); setSubmitting(false); return; }
    if (res.status === 429) { setResult({ ok: false, message: 'You have already applied recently. Try again in 24 hours.' }); setSubmitting(false); return; }
    if (!res.ok) { setResult({ ok: false, message: 'Application failed. Please check your answers and try again.' }); setSubmitting(false); return; }
    setResult({ ok: true, message: 'Application received. An officer will reach out on Discord.' });
    setSubmitting(false);
  }

  return (
    <>
      <h1>Apply to Persistent</h1>
      <p>All fields required except "Anything else". You must be signed in with Discord.</p>
      <form onSubmit={onSubmit} style={{ display: 'grid', gap: '0.75rem', maxWidth: 640 }}>
        <label>Character name<Input name="charName" required minLength={2} maxLength={24} /></label>
        <label>Class<Input name="className" required /></label>
        <label>Spec<Input name="spec" required /></label>
        <label>Role
          <select name="role" required style={{ display: 'block', width: '100%', padding: '0.55rem 0.75rem', background: 'var(--bg-elev)', color: 'var(--fg)', border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
            <option value="">Pick one</option>
            <option value="tank">Tank</option>
            <option value="healer">Healer</option>
            <option value="dps">DPS</option>
          </select>
        </label>
        <label>Raiding experience<Textarea name="experience" required /></label>
        <label>Raid availability<Textarea name="availability" required /></label>
        <label>Computer / connection<Textarea name="computer" required /></label>
        <label>Why Persistent?<Textarea name="why" required /></label>
        <label>Anything else?<Textarea name="other" /></label>
        <button className="btn" type="submit" disabled={submitting}>{submitting ? 'Submitting…' : 'Submit application'}</button>
        {result && <p style={{ color: result.ok ? 'var(--fg)' : 'var(--accent)' }}>{result.message}</p>}
      </form>
    </>
  );
}
