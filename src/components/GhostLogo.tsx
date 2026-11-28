export function GhostLogo({ small = false }: { small?: boolean }) {
  return <div className={`brand ${small ? 'brand-small' : ''}`}>
    <svg className="ghost-mark" viewBox="0 0 40 44" fill="none" aria-hidden="true"><path d="M6 39V19a14 14 0 0 1 28 0v20l-5-4-5 4-4-4-5 4-4-4-5 4Z" fill="currentColor"/><circle cx="14" cy="19" r="1.7" fill="#152219"/><circle cx="26" cy="19" r="1.7" fill="#152219"/></svg>
    {!small && <span>ghost<span className="brand-light">reader</span></span>}
  </div>;
}
