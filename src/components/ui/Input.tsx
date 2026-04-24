import type { InputHTMLAttributes } from 'react';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      style={{
        display: 'block', width: '100%', padding: '0.55rem 0.75rem',
        background: 'var(--bg-elev)', color: 'var(--fg)', border: '1px solid var(--border)',
        borderRadius: 'var(--radius)',
        ...(props.style ?? {}),
      }}
    />
  );
}
