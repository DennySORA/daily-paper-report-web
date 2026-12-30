/** Keep prose as text. Empty lines separate paragraphs without multiplying the gap. */
export function Paragraphs({ text }: { text: string | undefined }) {
  if (text === undefined) return null;
  const paragraphs = [];
  for (const line of text.matchAll(/[^\r\n\u2028\u2029]+/gu)) {
    if (line[0].trim() !== "") paragraphs.push(<p key={line.index}>{line[0]}</p>);
  }
  return paragraphs.length === 0 ? null : <div data-prose="">{paragraphs}</div>;
}
