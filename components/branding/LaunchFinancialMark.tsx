import { LogoCF } from './LogoCF';

/** Offline vector interpretation of the supplied opening, not a replacement MP4.
 * The official monogram remains unchanged underneath the dissolving financial arc. */
export function LaunchFinancialMark() {
  return (
    <div className="cf-intro-mark" aria-hidden="true">
      <LogoCF className="cf-intro-logo" />
      <svg viewBox="0 0 240 240" className="cf-intro-financial" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M134.4 66.88 C124.16 60.16 112.64 56.64 100.16 56.64 C65.168 56.64 36.8 85.008 36.8 120 C36.8 154.992 65.168 183.36 100.16 183.36 C102.4 183.36 104.64 183.264 106.88 182.944 L106.88 159.68 C104.64 160.096 102.4 160.32 100.16 160.32 C77.888 160.32 59.84 142.272 59.84 120 C59.84 97.728 77.888 79.68 100.16 79.68 C105.92 79.68 111.68 80.96 116.8 83.2 C121.28 76.16 127.68 70.72 134.4 66.88 Z" fill="#060D1A" />
        <g stroke="#fff" strokeLinecap="round">
          <path d="M130 64 C79 35 38 76 38 120 C38 145 52 165 70 176" strokeWidth="3.5"/>
          <path d="M122 72 C79 49 46 80 46 120 C46 142 57 158 74 168" strokeWidth="2"/>
          <path d="M114 79 C80 60 54 88 54 120 C54 140 63 151 78 160" strokeWidth="2"/>
          <path d="M65 178 L81 168 L91 174 L108 157" strokeWidth="3" strokeLinejoin="round"/>
        </g>
        <path d="M101 157 L110 154 L108 163 Z" fill="#fff"/>
        <g fill="#fff">
          <rect x="74" y="181" width="5" height="6" rx=".5"/>
          <rect x="82" y="176" width="5" height="11" rx=".5"/>
          <rect x="90" y="179" width="5" height="8" rx=".5"/>
          <rect x="98" y="169" width="5" height="18" rx=".5"/>
          <rect x="106" y="163" width="5" height="24" rx=".5"/>
        </g>
        {[[48,117,12],[66,79,12],[97,61,12],[117,70,9]].map(([x,y,r]) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <circle r={r} fill="#060D1A" stroke="#fff" strokeWidth="2"/>
            <circle r={r-3} stroke="#fff" strokeWidth=".8"/>
            <text y="2.6" textAnchor="middle" fill="#fff" fontSize={r*.82} fontWeight="700">R$</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
