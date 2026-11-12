/** Shown above a chart that is zoomed into a dragged range: what is shown + the way back. */
export interface ZoomProps {
  /** set when this chart is zoomed: the selected range as text */
  zoomLabel?: string;
  onZoomOut?: () => void;
}

export function ZoomBar({ zoomLabel, onZoomOut }: ZoomProps) {
  if (!zoomLabel) return null;
  return (
    <div className="zoombar">
      <span>🔍 Zoomed: {zoomLabel} · drag again to zoom further</span>
      <button className="linkbtn" onClick={onZoomOut}>Show full window</button>
    </div>
  );
}
