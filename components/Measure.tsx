/**
 * A figure as text ("39.2 m", "2 h 14 min", "1 234 L") with the numbers large and the units small:
 * the units are wrapped in `.unit`. Text without a digit ("–") is shown as it is.
 */
export function Measure({ text }: { text: string }) {
  // Digits, with the separators a number can hold (point, comma, a no-break or thin space).
  const parts = text.split(/(\d(?:[\d.,  ]*\d)?)/);
  return (
    <span className="measure">
      {parts.map((part, i) =>
        !part ? null : i % 2 ? (
          part
        ) : (
          <span key={i} className="unit">
            {part}
          </span>
        ),
      )}
    </span>
  );
}
