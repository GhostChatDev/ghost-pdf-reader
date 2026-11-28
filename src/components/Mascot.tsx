type Props = { zoom?: number; excited?: boolean; compact?: boolean; reading?: boolean };

export default function Mascot({ zoom = 1, excited = false, compact = false, reading = false }: Props) {
  const turn = Math.max(-5, Math.min(5, (zoom - 1) * 12));
  return <div className={`mascot ${compact ? 'mascot-compact' : ''} ${excited ? 'is-excited' : ''} ${reading ? 'is-reading' : ''}`} aria-label="Pip, your aqua reading companion" role="img">
    <svg viewBox="0 0 360 310" aria-hidden="true">
      <path className="mascot-tail" d="M266 205 C337 174 344 246 296 251 C320 235 311 216 280 232" fill="#54E6D2" stroke="#111615" strokeWidth="9" strokeLinecap="round" />
      <g className="mascot-head" style={{ transform: `rotate(${turn}deg) scale(${Math.min(1.04, 0.98 + zoom * 0.02)})` }}>
        <path d="M91 98 L67 27 Q66 14 79 22 L142 65" fill="#F9FCFA" stroke="#111615" strokeWidth="10" strokeLinejoin="round" />
        <path d="M269 98 L293 27 Q294 14 281 22 L218 65" fill="#F9FCFA" stroke="#111615" strokeWidth="10" strokeLinejoin="round" />
        <path d="M88 54 L104 82" stroke="#54E6D2" strokeWidth="13" strokeLinecap="round" />
        <path d="M272 54 L256 82" stroke="#54E6D2" strokeWidth="13" strokeLinecap="round" />
        <path d="M72 149 C72 70 119 48 180 48 C241 48 288 70 288 149 L288 205 C288 258 240 278 180 278 C120 278 72 258 72 205Z" fill="#F9FCFA" stroke="#111615" strokeWidth="10" />
        <path d="M78 187 C106 222 132 222 150 208 C170 230 197 230 213 208 C240 225 264 216 284 190 L284 215 C276 258 235 273 180 273 C125 273 84 258 76 215Z" fill="#54E6D2" />
        <g className="mascot-eyes" style={{ transform: `translate(${(zoom - 1) * 10}px, 0)` }}>
          <ellipse cx="132" cy="146" rx="24" ry="31" fill="#111615" />
          <ellipse cx="228" cy="146" rx="24" ry="31" fill="#111615" />
          <circle cx="140" cy="135" r="8" fill="white" /><circle cx="236" cy="135" r="8" fill="white" />
          <circle cx="125" cy="156" r="4" fill="#54E6D2" /><circle cx="221" cy="156" r="4" fill="#54E6D2" />
        </g>
        <path d="M171 177 Q180 169 189 177 Q188 187 180 187 Q172 187 171 177" fill="#111615" />
        <path className="mouth-smile" d="M157 201 Q180 218 203 201" fill="none" stroke="#111615" strokeWidth="7" strokeLinecap="round" />
        <ellipse className="mouth-open" cx="180" cy="207" rx="19" ry="15" fill="#111615" />
        <path className="mouth-tongue" d="M166 214 Q180 201 194 214 Q187 224 173 221Z" fill="#54E6D2" />
        <ellipse cx="106" cy="190" rx="18" ry="9" fill="#54E6D2" opacity=".6" /><ellipse cx="254" cy="190" rx="18" ry="9" fill="#54E6D2" opacity=".6" />
      </g>
    </svg>
    {!compact && <span className="mascot-name">MEET PIP <i /> YOUR READING BUDDY</span>}
  </div>;
}
