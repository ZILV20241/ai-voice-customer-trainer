import { useEffect, useRef, useState } from "react";
import { ExternalLink, Film, Image, Send } from "lucide-react";

type Post = { kind: string; title: string; url: string; summary: string };
export type Line = {
  id: number;
  role: "employee" | "customer";
  text: string;
  created_at: string;
  post?: Post;
};

export function sentences(text: string) {
  return text
    .replace(/([。！？!?；;…]+[”’」』]*|\.(?=\s|$))\s*/gu, "$1\n")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function Material({ post }: { post: Post }) {
  const isSearch =
    /^https:\/\/www\.xiaohongshu\.com\/search_result\/?\?/.test(post.url);
  if (
    !isSearch &&
    !/^https:\/\/www\.xiaohongshu\.com\/(discovery\/item|explore)\/[a-f0-9]{24}(\?|$)/.test(
      post.url,
    )
  )
    return null;
  return (
    <article className="post-card">
      <b>
        {post.kind === "视频" ? <Film size={17} /> : <Image size={17} />}{" "}
        小红书相关参考 · {post.kind}
      </b>
      <strong>{post.title}</strong>
      <p>{post.summary}</p>
      <a
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        href={post.url}
      >
        {isSearch ? "在小红书搜索相关内容" : "打开小红书原帖"}{" "}
        <ExternalLink size={15} />
      </a>
      <small>
        {isSearch
          ? "将打开真实搜索结果；如提示扫码登录，请按小红书页面提示完成。"
          : "系统内摘要可直接用于问诊；打开原帖后如出现扫码，请按小红书提示登录。"}
      </small>
    </article>
  );
}

export default function CallLog({
  lines,
  name,
  ask,
  live = false,
}: {
  lines: Line[];
  name: string;
  ask?: () => Promise<void>;
  live?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const attached = lines.some((l) => l.post);
  useEffect(() => {
    if (live && box.current && (follow.current || (attached && pending)))
      box.current.scrollTop = box.current.scrollHeight;
    if (attached) setPending(false);
  }, [lines.length, live, attached, pending]);
  return (
    <>
      {live && (
        <div className="log-head">
          <strong>实时对话</strong>
          {ask && !attached && (
            <button
              disabled={!lines.length || pending}
              onClick={async () => {
                setPending(true);
                setError("");
                try {
                  await ask();
                } catch {
                  setError("暂时无法索取，请在接通后重试");
                  setPending(false);
                }
              }}
            >
              <Send size={14} /> {pending ? "正在索取…" : "索取图文或视频"}
            </button>
          )}
          {attached && (
            <button
              onClick={() =>
                box.current
                  ?.querySelector(".post-card")
                  ?.scrollIntoView({ block: "center" })
              }
            >
              定位资料
            </button>
          )}
        </div>
      )}
      {error && <small role="alert">{error}</small>}
      <div
        ref={box}
        className="call-log"
        role="log"
        aria-live={live ? "polite" : "off"}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
      >
        {!lines.length && (
          <div className="log-empty">
            接通后在这里逐句显示对话
            {ask && "。可直接说「方便发张照片或视频吗？」"}
          </div>
        )}
        {lines.map((l) => (
          <div key={l.id}>
            <section className={"line-" + l.role}>
              <small>
                {l.role === "employee" ? (live ? "你 · 工程师" : "工程师") : name}　
                {new Date(l.created_at).toLocaleTimeString("zh-CN", {
                  hour12: false,
                })}
              </small>
              {sentences(l.text).map((piece, i) => (
                <div className="utterance" key={i}>
                  {piece}
                </div>
              ))}
            </section>
            {l.post && (
              <section className="line-customer">
                <small>{name} · 发来资料</small>
                <Material post={l.post} />
              </section>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
