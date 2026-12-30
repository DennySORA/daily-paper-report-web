import { type Paper, type Signal, number, score } from "../data/types";
import { Badge } from "../ui/controls";
import { cn } from "../ui/look";

function Evidence({ line }: { line: string }) {
  if (!/^https?:\/\/\S+$/iu.test(line)) return line;
  return (
    <a href={line} target="_blank" rel="noopener noreferrer" className="text-brand-cyan hover:underline">
      {line}
    </a>
  );
}

export function Weights({ items }: { items: Signal[] }) {
  const row = "grid grid-cols-[minmax(0,1fr)_3.3rem_2.5rem_4rem] gap-x-1 items-baseline text-right";
  return (
    <section aria-label="加權分解" className="grid min-w-0 text-data">
      <div className={cn(row, "pb-1 text-caption text-fg-tertiary")}>
        <strong className="text-left text-data text-fg">加權分解</strong>
        <span>原分</span>
        <span>權重</span>
        <span>計入</span>
      </div>
      {items.map((item) => (
        <div key={item.key} className={cn(row, "border-t border-line-subtle py-2")}>
          <span className="text-left font-medium wrap-anywhere">{item.label}</span>
          <span className="machine text-fg-secondary">{score(item.score)}</span>
          <span className="machine text-fg-tertiary">{score(item.weight)}%</span>
          <strong title={String(item.points)} className="machine text-brand-cyan">
            {item.points}
          </strong>
          <div className="col-span-full mt-1 grid gap-1 text-left wrap-anywhere text-fg-secondary">
            {item.evidence.length > 0 ? (
              item.evidence.map((line) => (
                <div key={line}>
                  <Evidence line={line} />
                </div>
              ))
            ) : (
              <span className="text-caption text-fg-tertiary">
                {item.key === "model" ? "依八項模型評分加權" : "未找到相關證據"}
              </span>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}

export function Byline({
  paper: p,
}: {
  paper: Pick<Paper, "authors" | "affiliations" | "categories" | "affiliation_reason">;
}) {
  return (
    <>
      <section className="grid gap-2">
        <h3 className="m-0 text-data font-semibold">研究領域</h3>
        <div className="flex flex-wrap gap-1">
          {p.categories.map((c) => (
            <Badge key={c} tone="entity">
              {c}
            </Badge>
          ))}
        </div>
      </section>
      <section className="grid gap-1">
        <h3 className="m-0 text-data font-semibold">機構與學校</h3>
        <div className="text-body wrap-anywhere text-fg-secondary">
          {p.affiliations && p.affiliations.length > 0
            ? p.affiliations.join(" · ")
            : (p.affiliation_reason ?? "尚無可確認的機構")}
        </div>
      </section>
      <section className="grid gap-1">
        <h3 className="m-0 text-data font-semibold">
          作者 <span className="machine text-fg-tertiary">{number(p.authors.length)}</span>
        </h3>
        <div className="text-body wrap-anywhere text-fg-secondary">{p.authors.join(" · ")}</div>
      </section>
    </>
  );
}
