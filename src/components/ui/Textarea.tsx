import type { TextareaHTMLAttributes } from 'react';

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      rows={5}
      {...props}
      style={{
        display: 'block', width: '100%', padding: '0.55rem 0.75rem',
        background: 'var(--bg-elev)', color: 'var(--fg)', border: '1px solid var(--border)',
        borderRadius: 'var(--radius)', fontFamily: 'inherit',
        ...(props.style ?? {}),
      }}
    />
  );
}
