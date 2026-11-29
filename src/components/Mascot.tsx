type Props = { zoom?: number; excited?: boolean; compact?: boolean; reading?: boolean };

export default function Mascot({ zoom = 1, excited = false, compact = false, reading = false }: Props) {
  const turn = Math.max(-5, Math.min(5, (zoom - 1) * 12));
  return <div className={`mascot ${compact ? 'mascot-compact' : ''} ${excited ? 'is-excited' : ''} ${reading ? 'is-reading' : ''}`} aria-label="Pip, your reading companion" role="img">
    <svg className="pip" viewBox="0 0 360 310" aria-hidden="true">
      <path className="mascot-tail" d="M266 205 C337 174 344 246 296 251 C320 235 311 216 280 232" fill="#A3C9C4" stroke="#2D3130" strokeWidth="9" strokeLinecap="round" />
      <g className="mascot-head" style={{ transform: `rotate(${turn}deg) scale(${Math.min(1.04, 0.98 + zoom * 0.02)})` }}>
        <path d="M91 98 L67 27 Q66 14 79 22 L142 65" fill="#FAF6EE" stroke="#2D3130" strokeWidth="10" strokeLinejoin="round" />
        <path d="M269 98 L293 27 Q294 14 281 22 L218 65" fill="#FAF6EE" stroke="#2D3130" strokeWidth="10" strokeLinejoin="round" />
        <path d="M88 54 L104 82" stroke="#A3C9C4" strokeWidth="13" strokeLinecap="round" />
        <path d="M272 54 L256 82" stroke="#A3C9C4" strokeWidth="13" strokeLinecap="round" />
        <path d="M72 149 C72 70 119 48 180 48 C241 48 288 70 288 149 L288 205 C288 258 240 278 180 278 C120 278 72 258 72 205Z" fill="#FAF6EE" stroke="#2D3130" strokeWidth="10" />
        <path d="M78 187 C106 222 132 222 150 208 C170 230 197 230 213 208 C240 225 264 216 284 190 L284 215 C276 258 235 273 180 273 C125 273 84 258 76 215Z" fill="#A3C9C4" />
        <g className="mascot-eyes" style={{ transform: `translate(${(zoom - 1) * 10}px, 0)` }}>
          <ellipse cx="132" cy="146" rx="24" ry="31" fill="#2D3130" />
          <ellipse cx="228" cy="146" rx="24" ry="31" fill="#2D3130" />
          <circle cx="140" cy="135" r="8" fill="white" /><circle cx="236" cy="135" r="8" fill="white" />
          <circle cx="125" cy="156" r="4" fill="#A3C9C4" /><circle cx="221" cy="156" r="4" fill="#A3C9C4" />
        </g>
        <path d="M171 177 Q180 169 189 177 Q188 187 180 187 Q172 187 171 177" fill="#2D3130" />
        <path className="mouth-smile" d="M157 201 Q180 218 203 201" fill="none" stroke="#2D3130" strokeWidth="7" strokeLinecap="round" />
        <ellipse className="mouth-open" cx="180" cy="207" rx="19" ry="15" fill="#2D3130" />
        <path className="mouth-tongue" d="M166 214 Q180 201 194 214 Q187 224 173 221Z" fill="#E65C4F" />
        <ellipse cx="106" cy="190" rx="18" ry="9" fill="#E65C4F" opacity=".35" /><ellipse cx="254" cy="190" rx="18" ry="9" fill="#E65C4F" opacity=".35" />
      </g>
      {!compact && reading && <g className="mascot-book">
        <path className="mascot-flashlight" d="M96 238 L140 222 L150 236 L106 252Z" fill="#E65C4F" stroke="#2D3130" strokeWidth="5" strokeLinejoin="round" />
        <path className="mascot-beam" d="M150 229 L214 200 L222 262 Z" fill="#E65C4F" opacity=".22" />
        <path d="M214 214 Q246 202 276 216 L276 290 Q246 276 214 288Z" fill="#E7E1D4" stroke="#2D3130" strokeWidth="5" strokeLinejoin="round" />
        <path d="M245 208 L245 282" stroke="#2D3130" strokeWidth="4" />
        <path d="M224 232h14 M224 246h14 M252 230h16 M252 244h16" stroke="#6B6862" strokeWidth="3" strokeLinecap="round" />
      </g>}
      {!compact && !reading && <g transform="rotate(-8 244 251)"><rect x="210" y="220" width="68" height="74" rx="5" fill="#FFFFFF" stroke="#2D3130" strokeWidth="5" /><path d="M224 240h38 M224 252h38 M224 264h25" stroke="#E65C4F" strokeWidth="4" strokeLinecap="round" /></g>}
    </svg>
    {!compact && <span className="mascot-name">MEET PIP <i /> YOUR READING BUDDY</span>}
  </div>;
}
