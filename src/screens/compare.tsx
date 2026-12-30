import { useMemo } from "react";
import type { Shelves } from "../data/shelves";
import { type Day, type Story, label, linkTo, score } from "../data/types";
import { Button, Link } from "../ui/controls";
import { Page, Panel } from "../ui/layout";
import { buttonLook, cn } from "../ui/look";
import { EmptyState, SkeletonRows } from "../ui/states";
import { Scores, Tools } from "./reader";

import { Weights } from "./weights";

export interface ListProps {
  stories: Story[];
  shelves: Shelves;
  pending: number;
  failed: Day[];
  retry: () => void;
}
export function LoadState({ failed, pending, retry }: Pick<ListProps, "failed" | "pending" | "retry">) {
  return (
    <>
      {pending > 0 && (
        <div className="px-4 py-2 text-data text-fg-secondary" role="status">
          還有 {pending} 天正在讀取
        </div>
      )}
      {failed.length > 0 && (
        <div className="flex items-center gap-2 px-4 py-2 text-data text-warning" role="alert">
          <span>{failed.map((d) => d.date).join("、")} 讀取失敗</span>
          <Button variant="quiet" size="sm" onClick={retry}>
            重試
          </Button>
        </div>
      )}
    </>
  );
}
export function Compare({ stories, shelves, pending, failed, retry }: ListProps) {
  const chosen = useMemo(() => {
    const byKey = new Map(stories.map((s) => [s.key, s]));
    return shelves.compare.flatMap((id) => {
      const entry = byKey.get(id);
      return entry?.paper ? [entry] : [];
    });
  }, [stories, shelves.compare]);
  const axes = [...new Set(chosen.flatMap((s) => s.paper?.axes?.map((a) => a.label) ?? []))];
  const sections: [string, (s: Story) => string | undefined][] = [
    ["未評原因", (s) => s.paper?.unrated_reason ?? undefined],
    ["新摘要", (s) => s.summary],
    ["心得", (s) => s.paper?.insight],
    ["概論", (s) => s.paper?.overview],
    ["細論", (s) => s.paper?.details],
  ];
  for (const name of axes) sections.push([name, (s) => s.paper?.axes?.find((a) => a.label === name)?.comment]);
  sections.push(
    ["原文摘要", (s) => s.paper?.abstract],
    ["作者", (s) => s.paper?.authors.join(", ")],
    ["機構與學校", (s) => s.paper?.affiliations?.join(" · ")],
  );
  return (
    <Page
      title="並排比較"
      note={String(chosen.length) + " 篇"}
      actions={
        <Link href="/" className={cn(buttonLook("secondary", "sm"), "no-underline")}>
          再選論文
        </Link>
      }
    >
      <Panel raised scroll={false}>
        <LoadState failed={failed} pending={pending} retry={retry} />
        {chosen.length === 0 ? (
          pending > 0 ? (
            <SkeletonRows label="讀取論文" />
          ) : (
            <EmptyState title="還沒選論文" body="到論文日報選擇「比較」，就能跨日並排閱讀。">
              <Link href="/" className={cn(buttonLook("primary"), "no-underline")}>
                查看論文日報
              </Link>
            </EmptyState>
          )
        ) : (
          <div className="min-h-0 flex-1 overflow-auto">
            <table
              className="w-full table-fixed border-separate border-spacing-0 text-left"
              style={{ minWidth: chosen.length * 440 + 126 }}
            >
              <thead>
                <tr>
                  <th className="sticky top-0 left-0 z-20 w-30 border-b border-line bg-surface px-4 text-data">
                    對照項目
                  </th>
                  {chosen.map((s) => (
                    <th
                      key={s.key}
                      className="sticky top-0 z-10 border-b border-l border-line bg-surface px-5 py-3 align-top"
                    >
                      <div className="mb-1 flex items-center gap-2 text-data font-normal text-fg-tertiary">
                        {s.date} ·{" "}
                        {s.paper?.score == null ? (s.paper?.unrated_reason != null ? "未評" : "待評") : label[s.mode]}
                        {s.paper?.score != null && (
                          <span className="machine ml-auto text-brand-cyan">
                            #{s.paper.rank} · {score(s.paper.score)} 分
                          </span>
                        )}
                      </div>
                      <Link
                        href={linkTo(s)}
                        className="line-clamp-2 text-section wrap-anywhere text-fg no-underline hover:text-brand-cyan"
                        title={s.title}
                      >
                        {s.title}
                      </Link>
                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        <Tools story={s} shelves={shelves} />
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {chosen.some((s) => (s.paper?.breakdown?.length ?? 0) > 0) && (
                  <tr>
                    <th className="sticky left-0 border-b border-line bg-surface p-4 align-top text-body">加權依據</th>
                    {chosen.map((s) => (
                      <td key={s.key} className="border-b border-l border-line p-5 align-top">
                        {s.paper?.breakdown && s.paper.breakdown.length > 0 ? (
                          <Weights items={s.paper.breakdown} />
                        ) : (
                          "—"
                        )}
                      </td>
                    ))}
                  </tr>
                )}
                {axes.length > 0 && (
                  <tr>
                    <th className="sticky left-0 border-b border-line bg-surface p-4 align-top text-body">各項評分</th>
                    {chosen.map((s) => (
                      <td key={s.key} className="border-b border-l border-line p-5 align-top">
                        {s.paper && <Scores paper={s.paper} />}
                      </td>
                    ))}
                  </tr>
                )}
                {sections
                  .filter(([, value]) => chosen.some((s) => (value(s) ?? "") !== ""))
                  .map(([name, value]) => (
                    <tr key={name}>
                      <th className="sticky left-0 border-b border-line bg-surface p-4 align-top text-body wrap-anywhere">
                        {name}
                      </th>
                      {chosen.map((s) => (
                        <td
                          key={s.key}
                          className="border-b border-l border-line p-5 align-top text-reading wrap-anywhere whitespace-pre-wrap"
                        >
                          {(value(s) ?? "") || "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </Page>
  );
}
