/** "Close", in the corner of a dialog. */
export function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className="btn btn-quiet -mt-1 -mr-2 text-small" onClick={onClose}>
      Close
    </button>
  );
}
