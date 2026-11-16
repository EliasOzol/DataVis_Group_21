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
  /** click on one period: marks it (TEAM, 2026-11-16: no longer zooms by itself) */
  onClickPeriod?: (d: Date) => void;
  /** buttons on the box of a marked range: zoom in on it / clear it */
  onZoomMarked?: () => void;
  onClearMarked?: () => void;
}

export function ZoomBar({ zoomLabel, onZoomOut }: ZoomProps) {
  if (!zoomLabel) return null;
  return (
    // key = label: a new zoom range replays the slide-in
    // only the way back [TEAM, 2026-11-13]; the zoomed range is in the hover title and the Numbers card
    <div className="zoombar" key={zoomLabel}>
      <button className="backbtn" onClick={onZoomOut} title={`Zoomed: ${zoomLabel}. Back to the full window`}>← Back</button>
    </div>
  );
}
