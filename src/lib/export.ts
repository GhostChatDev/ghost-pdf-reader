// Builds the notes export files in the browser. Nothing is uploaded.

export function safeName(name: string) {
  return name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-').slice(0, 80) || 'document';
}

function pdfText(value: string) {
  return value.replace(/[^\x20-\x7E\n]/g, '?').replace(/([\\()])/g, '\\$1');
}

// One-page, basic-Latin PDF text (up to 54 wrapped lines). Returned as a string so it can be tested.
export function pdfSource(title: string, body: string) {
  const lines = body.split('\n').flatMap((line) => {
    const words = line.split(' ');
    const rows: string[] = [];
    let row = '';
    for (const word of words) {
      if (`${row} ${word}`.trim().length > 88) { rows.push(row); row = word; }
      else row = `${row} ${word}`.trim();
    }
    rows.push(row);
    return rows;
  }).slice(0, 54);
  const stream = `BT /F1 16 Tf 50 790 Td (${pdfText(title)}) Tj /F1 10 Tf 0 -30 Td ${lines.map((line) => `(${pdfText(line)}) Tj 0 -13 Td`).join(' ')} ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return pdf;
}

export function makePdf(title: string, body: string) {
  return new Blob([pdfSource(title, body)], { type: 'application/pdf' });
}
