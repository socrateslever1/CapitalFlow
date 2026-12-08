import React from 'react';

/** Silhueta de pessoa para cliente sem foto: no lugar da inicial, herda a cor do texto do quadro. */
export const PersonGlyph: React.FC<{ size?: number; className?: string }> = ({ size = 20, className = '' }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false" className={`shrink-0 ${className}`}>
    <circle cx="12" cy="8.2" r="4.2" fill="currentColor" opacity="0.95" />
    <path d="M3.6 21.2c0-4.6 3.8-7.4 8.4-7.4s8.4 2.8 8.4 7.4c0 .5-.4.8-.8.8H4.4c-.4 0-.8-.3-.8-.8Z" fill="currentColor" opacity="0.75" />
  </svg>
);
