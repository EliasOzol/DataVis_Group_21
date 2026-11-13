/**
 * Pop-up in the top-right corner of a chart while it is zoomed: what is shown and
 * the "go back" button (4.6.10). Slides in so the change is easy to notice.
 * A click on the chart no longer zooms out.
 */
export interface ZoomProps {
  /** set when this chart is zoomed: the selected range as text */
  zoomLabel?: string;
  onZoomOut?: () => void;
  /** set only while zoomed */
  onBack?: () => void;
  /** click on one period: zoom in on it (4.6.7) */
  onClickPeriod?: (d: Date) => void;
}

export function ZoomBar({ zoomLabel, onZoomOut }: ZoomProps) {
  if (!zoomLabel) return null;
  return (
    // key = label: a new zoom range replays the slide-in
    <div className="zoombar" key={zoomLabel} role="status">
      <div className="zoombar-text">
        <strong>Zoomed: {zoomLabel}</strong>
        <span>drag or click to zoom further</span>
      </div>
      <button className="backbtn" onClick={onZoomOut} title="Go back to the full window">← Back</button>
    </div>
  );
}
