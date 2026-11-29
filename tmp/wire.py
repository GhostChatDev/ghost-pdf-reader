p='src/components/PdfViewer.tsx'; s=open(p).read()
def rep(s, a, b):
    assert a in s, a[:60]
    return s.replace(a, b, 1)
s=rep(s,"import type { DrawingTool, Stroke } from './DrawingTools';","""import type { DrawingTool, Stroke } from './DrawingTools';
import { AnnotationLayer } from './AnnotationLayer';
import { rectsFromRange } from '../lib/annotations';
import type { Annotation, Rect } from '../lib/annotations';

export type AnnProps = {
  items: Annotation[]; noteMode: boolean; openId: string;
  onOpen: (id: string) => void; onAddNote: (page: number, x: number, y: number) => void;
  onChangeNote: (id: string, note: string) => void; onRemove: (id: string) => void;
  onSelection: (info: { page: number; rects: Rect[]; text: string } | null) => void;
};""")
s=rep(s,"  overlay?: React.ReactNode; onFitZoom?: (zoom: number) => void; fitToken?: number;\n};","  overlay?: React.ReactNode; onFitZoom?: (zoom: number) => void; fitToken?: number; ann?: AnnProps;\n};")
s=rep(s,"strokes, onStrokes, overlay, onFitZoom, fitToken }: PageProps) {","strokes, onStrokes, overlay, onFitZoom, fitToken, ann }: PageProps) {\n  const stageRef = useRef<HTMLDivElement>(null);")
s=rep(s,"""    if (value) onSelect(value);
  }""","""    if (value) {
      onSelect(value);
      const selection = window.getSelection();
      if (ann && stageRef.current && selection && selection.rangeCount) {
        const box = stageRef.current.getBoundingClientRect();
        const rects = rectsFromRange(selection.getRangeAt(0), box);
        if (rects.length) ann.onSelection({ page, rects, text: value.slice(0, 300) });
      }
    }
  }""")
s=rep(s,"<div className={`pdf-stage ${tool === 'select' ? 'selecting' : ''}`} onMouseUp","<div ref={stageRef} data-pdf-page={page} className={`pdf-stage ${tool === 'select' ? 'selecting' : ''}`} onMouseUp")
s=rep(s,"        {overlay}\n      </div>","""        {ann && <AnnotationLayer page={page} items={ann.items} noteMode={ann.noteMode} openId={ann.openId} onOpen={ann.onOpen} onAddNote={(x, y) => ann.onAddNote(page, x, y)} onChangeNote={ann.onChangeNote} onRemove={ann.onRemove} />}
        {overlay}
      </div>""")
open(p,'w').write(s)

p='src/App.tsx'; s=open(p).read()
s=rep(s,"import { DrawingToolbar }","""import { AnnotationBar } from './components/AnnotationLayer';
import { AnnotationPanel } from './components/AnnotationPanel';
import { useAnnotations } from './lib/annotations';
import type { Annotation, Rect } from './lib/annotations';
import { DrawingToolbar }""")
s=rep(s,"  const documentId = active ? documentKey(active) : '';\n","""  const documentId = active ? documentKey(active) : '';
  const ann = useAnnotations(documentId);
  const [noteMode, setNoteMode] = useState(false);
  const [openNoteId, setOpenNoteId] = useState('');
  const [annPanelOpen, setAnnPanelOpen] = useState(false);
  const [selInfo, setSelInfo] = useState<{ page: number; rects: Rect[]; text: string } | null>(null);
  function markSelection(kind: 'highlight' | 'underline' | 'strike', color: string) {
    if (!selInfo) return;
    ann.add({ page: selInfo.page, kind, color, rects: selInfo.rects, text: selInfo.text, note: '', x: 0, y: 0 });
    window.getSelection()?.removeAllRanges(); setSelInfo(null); setSelected('');
  }
  function addNoteAt(notePage: number, x: number, y: number) {
    const id = ann.add({ page: notePage, kind: 'note', color: '#FFD84D', rects: [], text: '', note: '', x, y });
    setOpenNoteId(id); setNoteMode(false);
  }
  function jumpTo(a: Annotation) {
    goToPage(a.page);
    if (a.kind === 'note') setOpenNoteId(a.id);
    window.setTimeout(() => globalThis.document.getElementById(`pdf-page-${a.page}`)?.scrollIntoView?.({ block: 'start' }), 0);
    if (window.innerWidth < 760) setAnnPanelOpen(false);
  }
""")
s=rep(s,"strokes={strokes} /></>}","""strokes={strokes} /><div className="annotation-row"><AnnotationBar hasSelection={!!selected && !!selInfo} noteMode={noteMode} onMark={markSelection} onNoteMode={setNoteMode} /><button type="button" className="button quiet" aria-pressed={annPanelOpen} onClick={() => setAnnPanelOpen(!annPanelOpen)}>Notes list ({ann.list.length})</button></div></>}""")
s=rep(s,"{outlineOpen && active.pdf && <OutlinePanel","{annPanelOpen && <AnnotationPanel items={ann.list} current={page} onJump={jumpTo} onRemove={ann.remove} onClose={() => setAnnPanelOpen(false)} />}{outlineOpen && active.pdf && <OutlinePanel")
s=rep(s,"onPageSelect={goToPage} /></div>","onPageSelect={goToPage} ann={{ items: ann.list, noteMode, openId: openNoteId, onOpen: setOpenNoteId, onAddNote: addNoteAt, onChangeNote: (id, note) => ann.update(id, { note }), onRemove: ann.remove, onSelection: setSelInfo }} /></div>")
open(p,'w').write(s)
