import { format } from 'date-fns';
import { Reorder } from 'framer-motion';

/**
 * Fixture that must trigger every one of the 21 catalogued signatures.
 * Each rule reports at most once per file, so this file yields 21 findings.
 */
export function Violations({ date, amount }) {
  return (
    <div className="flex flex-col">
      <input type="number" value={amount} />
      <input type="email" />
      <kbd>Ctrl</kbd>
      <button className="h-8 w-8 rounded-lg">
        <TrashIcon />
      </button>
      <div className="flex items-center justify-between">
        <span>{format(date, "MMMM yyyy")}</span>
      </div>
      <div className="pb-16" />
      <div className="fixed bottom-0" />
      <span className="text-[13px]">tight</span>
      <div className="cursor-pointer" onClick={() => {}} />
      <div onScroll={() => { localStorage.setItem('scrollY', '1'); }}>
        <Reorder.Group />
      </div>
      <b>{(amount).toLocaleString()}</b>
      <span>Release — Notes</span>
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
      <button onClick={() => window.confirm('Delete?')}>Delete</button>
      <Modal>
        <div className="backdrop-blur bg-white/95">Translucent modal</div>
      </Modal>
      <div className="fixed inset-0 z-50 bg-black/50">Unportaled overlay</div>
      <div className="sticky bottom-0 z-20 border-t p-4">Page sticky bar</div>
      <ResponsiveSheet>
        <div className="overflow-y-auto">
          <div className="sticky bottom-0 border-t p-4">Sheet sticky footer</div>
        </div>
      </ResponsiveSheet>
    </div>
  );
}

export function IdleTimerViolation() {
  const resetTimer = () => {
    setTimeout(() => {}, 30000);
  };
  window.addEventListener('pointerdown', resetTimer);
  return null;
}