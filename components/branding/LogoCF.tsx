import React, { useId } from 'react';

interface LogoCFProps {
  className?: string;
  showBackground?: boolean;
}

export const LogoCF: React.FC<LogoCFProps> = ({
  className = 'w-12 h-12',
  showBackground = false,
}) => {
  // Instance-local gradient identifiers prevent collisions between mounted logos.
  const id = useId();
  const base = id + '-cfLeafBase';
  const highlight = id + '-cfLeafHighlight';
  return (
    <svg viewBox="0 0 240 240" fill="none" xmlns="http://www.w3.org/2000/svg"
      className={className} role="img" aria-label="CapitalFlow">
      <defs>
        <linearGradient id={base} x1="118" y1="108" x2="205" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0E5A38" />
          <stop offset="50%" stopColor="#1B8A5A" />
          <stop offset="100%" stopColor="#26A96C" />
        </linearGradient>
        <linearGradient id={highlight} x1="125" y1="68" x2="205" y2="92" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" stopOpacity="0.45" />
          <stop offset="65%" stopColor="#1B8A5A" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#0B462B" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      {showBackground && <rect width="240" height="240" rx="48" fill="#060D1A" />}
      <path d="M126.5 64.5C117.8 59.1 107.5 56 96.5 56C64.2 56 38 82.2 38 114.5C38 146.8 64.2 173 96.5 173H108V148.5H96.5C77.7 148.5 62.5 133.3 62.5 114.5C62.5 95.7 77.7 80.5 96.5 80.5C102.7 80.5 108.5 82.2 113.5 85.1L126.5 64.5Z" fill="#FFFFFF" />
      <path d="M118 173V132C118 118.2 129.2 107 143 107H188C188 119.7 177.7 130 165 130H146C143.8 130 142 131.8 142 134V151C142 163.2 132.2 173 120 173H118Z" fill="#FFFFFF" />
      <path d="M118 113C119.5 88.5 137.5 72 162 72H204C201.5 87.5 188 98 171.5 98H154C137.5 98 124.5 103.5 118 113Z" fill={`url(#${base})`} />
      <path d="M118 113C122 93 139 81 160 81H199.5C201.8 78.3 203.3 75.3 204 72H162C137.5 72 119.5 88.5 118 113Z" fill={`url(#${highlight})`} />
    </svg>
  );
};
