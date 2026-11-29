import { ShieldCheck } from 'lucide-react';

export const privacyLines = [
  'Your PDFs never leave this device. Nothing is uploaded, nothing is saved on our servers.',
  "Your library lives in this browser. Clear site data and it's gone, so download anything you want to keep.",
  "Asking is the only time anything leaves: the pages you ask about go to the AI for that question and aren't kept afterward.",
];

export default function PrivacyLines() {
  return <section className="privacy-lines" aria-label="Privacy">
    <ShieldCheck size={18} aria-hidden="true" />
    <ul>{privacyLines.map((line) => <li key={line}>{line}</li>)}</ul>
  </section>;
}
