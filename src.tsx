/// <reference types="vite/client" />
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import {
  type Book,
  type Session,
  create,
  empty,
  open,
  seal,
  validate,
  enroll,
  device,
} from "./vault";
import { questions } from "./questions";
import {
  appendSpeech,
  draftLimit,
  keyboardHint,
  useDictation,
} from "./dictation";
const key = "shaojuhua.v1",
  binding = key + ".device";
const tabs = [
  "今天聊什么",
  "上次聊到哪里",
  "重新认识爸妈",
  "一起去做的事",
  "回忆册",
];
const available = () =>
  !!(
    window.isSecureContext &&
    window.PublicKeyCredential &&
    navigator.credentials
  );
const download = (name: string, text: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text], { type: "application/octet-stream" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
};
function read() {
  try {
    return {
      raw: localStorage.getItem(key),
      link: localStorage.getItem(binding),
    };
  } catch {
    return null;
  }
}
function memory(book: Book) {
  return (
    "# 捎句话 · 回忆册\n\n" +
    book.notes
      .map(
        (n) =>
          "## " +
          new Date(n.id).toLocaleDateString("zh-CN") +
          " · " +
          n.person.replace(/[<>\[\]]/g, "") +
          " · " +
          tabs[n.section] +
          (n.done ? "（已完成）" : "") +
          "\n\n" +
          n.text
            .split("\n")
            .map((line) => "    " + line)
            .join("\n"),
      )
      .join("\n\n")
  );
}
function App() {
  const [snapshot, sync] = useState(read),
    [book, set] = useState<Book | null>(null),
    [msg, say] = useState(""),
    [busy, wait] = useState(false);
  const session = useRef<Session | null>(null),
    pending = useRef<AbortController | null>(null);
  const raw = snapshot?.raw,
    legacy = raw?.trimStart().startsWith("["),
    locked = raw != null && !legacy;
  function lock() {
    pending.current?.abort();
    pending.current = null;
    session.current = null;
    flushSync(() => {
      wait(false);
      set(null);
      sync(read());
      say("");
    });
    document
      .querySelectorAll<HTMLInputElement>("input")
      .forEach((i) => (i.value = ""));
  }
  useEffect(() => {
    let timer: number;
    const reset = () => {
      clearTimeout(timer);
      if (book && session.current) timer = window.setTimeout(lock, 120000);
    };
    const hide = () => {
      if (document.hidden && (session.current || !book || pending.current))
        lock();
    };
    const changed = (e: StorageEvent) => {
      if (!e.key || [key, binding].includes(e.key)) {
        lock();
        say("其他窗口改动了本子，请重新打开。");
      }
    };
    const keyboard = (e: KeyboardEvent) => {
      if (e.key === "Escape") lock();
      else reset();
    };
    reset();
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", lock);
    window.addEventListener("storage", changed);
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", keyboard);
    window.addEventListener("input", reset);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", lock);
      window.removeEventListener("storage", changed);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", keyboard);
      window.removeEventListener("input", reset);
    };
  }, [book]);
  function check(signal: AbortSignal) {
    signal.throwIfAborted();
    const now = read();
    if (
      document.hidden ||
      !now ||
      now.raw !== raw ||
      now.link !== snapshot?.link
    )
      throw Error();
  }
  async function run(
    task: (signal: AbortSignal) => Promise<void>,
    err: string,
  ) {
    if (pending.current) return;
    const op = new AbortController();
    pending.current = op;
    wait(true);
    say("");
    try {
      await task(op.signal);
    } catch {
      if (!op.signal.aborted) say(err);
    } finally {
      if (pending.current === op) {
        pending.current = null;
        wait(false);
      }
    }
  }
  function enter(secret: string, repeat: string, useDevice = false) {
    if (!useDevice && !secret) return;
    if (!locked && (secret.trim().length < 12 || secret !== repeat)) {
      say("请两次输入相同的长口令，至少 12 个字符。");
      return;
    }
    run(
      async (signal) => {
        check(signal);
        const salt = locked ? JSON.parse(raw!).salt : undefined;
        const s = useDevice
          ? await device(snapshot!.link!, salt, signal)
          : await create(secret, salt);
        const data = locked
          ? await open(raw!, s)
          : legacy
            ? validate({ ...empty(), notes: JSON.parse(raw!) })
            : empty();
        if (!locked) {
          const text = await seal(data, s);
          check(signal);
          localStorage.setItem(key, text);
          sync(read());
        } else check(signal);
        session.current = s;
        set(data);
      },
      locked
        ? "未能解锁。请检查口令，或改用本机口令。"
        : "未能创建，原记录未改动。请检查浏览器存储权限和原数据。",
    );
  }
  async function update(b: Book, signal: AbortSignal, after: () => void) {
    if (session.current) {
      const text = await seal(b, session.current);
      check(signal);
      localStorage.setItem(key, text);
      sync(read());
    }
    signal.throwIfAborted();
    set(b);
    after();
  }
  const status = <p role="status">{busy ? "处理中…" : msg}</p>;
  return (
    <>
      <header>
        <div>
          <strong>捎句话</strong>
          <small>趁现在，重新认识爸妈。</small>
        </div>
        {book && (
          <button onClick={lock}>
            {session.current ? "锁定" : "退出试用"}
          </button>
        )}
      </header>
      {!book ? (
        <>
          <article>
            <small>一通电话 · 一个故事</small>
            <blockquote>你像我这么大的时候，最想过什么样的生活？</blockquote>
            <p>有些故事，只有你问了，他们才会说。</p>
          </article>
          <p>
            在线演示只用虚构信息。同域网页共享存储，请勿输入真实家事或常用密码。
          </p>
          {snapshot && window.isSecureContext ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget,
                  d = new FormData(f);
                f.reset();
                enter(String(d.get("secret")), String(d.get("repeat")));
              }}
            >
              <h2>
                {locked
                  ? "打开我的本子"
                  : legacy
                    ? "加密旧记录"
                    : "创建本机加密本"}
              </h2>
              {locked && snapshot.link && available() && (
                <button
                  disabled={busy}
                  type="button"
                  onClick={() => enter("", "", true)}
                >
                  指纹或设备解锁
                </button>
              )}
              {!locked && (
                <small>
                  {legacy
                    ? "将在本机把原明文记录替换为加密记录。请先备份。"
                    : ""}
                  只存此浏览器。口令无法找回，清除网站数据会丢失记录。
                </small>
              )}
              <label>
                本机口令{!locked ? "（至少 12 个字符）" : ""}
                <input
                  required
                  type="password"
                  name="secret"
                  id="secret"
                  autoComplete="off"
                />
              </label>
              {!locked && (
                <label>
                  确认口令
                  <input
                    required
                    type="password"
                    name="repeat"
                    id="repeat"
                    autoComplete="off"
                  />
                </label>
              )}
              <button className="primary" disabled={busy}>
                {locked ? "解锁" : legacy ? "加密原记录" : "创建加密本"}
              </button>
            </form>
          ) : (
            <p>无法使用安全存储，请在支持 HTTPS 的浏览器打开。</p>
          )}
          {status}
          <button
            disabled={busy}
            onClick={() => {
              say("");
              set(empty());
            }}
          >
            先试用，不保存
          </button>
        </>
      ) : (
        <>
          <Notebook
            {...{ book, update, busy, run, say, status, snapshot, check, sync }}
            demo={!session.current}
          />
        </>
      )}
      <footer>不发消息，不做打卡。爸妈无需安装。</footer>
    </>
  );
}
type Props = {
  book: Book;
  demo: boolean;
  busy: boolean;
  say: (s: string) => void;
  status: React.ReactNode;
  snapshot: ReturnType<typeof read>;
  sync: (s: ReturnType<typeof read>) => void;
  check: (s: AbortSignal) => void;
  run: (t: (s: AbortSignal) => Promise<void>, e: string) => void;
  update: (b: Book, s: AbortSignal, after: () => void) => Promise<void>;
};
function Notebook({
  book,
  demo,
  busy,
  say,
  status,
  snapshot,
  sync,
  check,
  run,
  update,
}: Props) {
  const [person, who] = useState(book.people[0]),
    [tab, go] = useState(0),
    [q, next] = useState(0),
    [draft, edit] = useState(book.drafts);
  const section = tab || 1,
    slot = JSON.stringify([person, section]),
    value = draft[slot] ?? "",
    dirty = Object.keys({ ...draft, ...book.drafts }).some(
      (k) => (draft[k] || "") !== (book.drafts[k] || ""),
    );
  const notes = book.notes.filter(
    (n) => n.person === person && (tab === 4 || n.section === section),
  );
  const voice = useDictation(JSON.stringify([person, tab]), (text) =>
    edit((current) => ({
      ...current,
      [slot]: appendSpeech(current[slot] ?? "", text),
    })),
  );
  const listening = voice.phase !== "idle";
  useEffect(() => {
    if (!dirty || demo) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, demo]);
  const save = (b: Book, after = () => say("已更新")) =>
    run(
      (s) => update(b, s, after),
      "未能保存，请先复制文字，再检查存储空间或其他标签页。",
    );
  const take = (id: string) => {
    const i = document.getElementById(id) as HTMLInputElement;
    const v = i.value;
    i.value = "";
    return v;
  };
  function transfer(load: boolean) {
    if (load) voice.cancel();
    const secret = take("backup");
    if (secret.trim().length < 12)
      return say("请填写至少 12 个字符的备份口令。");
    run(
      async (signal) => {
        if (load) {
          const input = document.getElementById("file") as HTMLInputElement;
          const file = input.files?.[0];
          if (!file || file.size > 16000000) throw Error();
          const text = await file.text(),
            restored = await open(
              text,
              await create(secret, JSON.parse(text).salt),
              "backup",
            );
          check(signal);
          if (
            !confirm(
              "将用备份中的 " +
                restored.notes.length +
                " 条记录替换全部记录和草稿，无法撤销。继续吗？",
            )
          )
            return;
          await update(restored, signal, () => {
            edit(restored.drafts);
            who(restored.people[0]);
            go(0);
            next(0);
            input.value = "";
            say("备份已恢复");
          });
        } else {
          const data = await seal(book, await create(secret), "backup");
          check(signal);
          if (data.length > 16000000) throw Error();
          download("shaojuhua.sjh", data);
          say("已生成加密备份，仅含已保存内容。");
        }
      },
      load
        ? "恢复失败，请检查备份文件与口令，原记录未变。"
        : "无法导出，请检查数据大小或浏览器。",
    );
  }
  return (
    <>
      {demo ? (
        <p>临时试用 · 退出或刷新后清空</p>
      ) : (
        <small>切到后台或闲置两分钟将锁定。未保存的文字会丢失。</small>
      )}
      <fieldset disabled={busy}>
        <div className="people">
          {book.people.map((p) => (
            <button
              key={p}
              aria-pressed={person === p}
              onClick={() => {
                who(p);
                next(0);
                say("");
              }}
            >
              {p}
            </button>
          ))}
        </div>
        <nav>
          {tabs.map((t, i) => (
            <button
              key={t}
              aria-pressed={tab === i}
              onClick={() => {
                go(i);
                next(0);
                say("");
              }}
            >
              {t}
            </button>
          ))}
        </nav>
        {tab !== 4 && (
          <>
            <article>
              <small>
                和{person}聊聊 · {["日常", "牵挂", "过去与现在", "小愿望"][tab]}
              </small>
              <blockquote>{questions[tab][q]}</blockquote>
              <button onClick={() => next((q + 1) % questions[tab].length)}>
                换个话题
              </button>
            </article>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (listening || !value.trim()) return;
                const current = { ...draft, [slot]: "" };
                save(
                  {
                    ...book,
                    notes: [
                      {
                        person,
                        section,
                        text: value.trim(),
                        id: Date.now(),
                        done: false,
                      },
                      ...book.notes,
                    ],
                    drafts: { ...book.drafts, [slot]: "" },
                  },
                  () => {
                    edit(current);
                    say(demo ? "已记在试用本" : "已加密保存");
                  },
                );
              }}
            >
              <label>
                {tabs[section]}
                <textarea
                  aria-label="记录"
                  maxLength={draftLimit}
                  placeholder={
                    [
                      "",
                      "记一件下次想问的小事…",
                      "写下今天听到的故事…",
                      "写下想一起做的事和时间…",
                    ][section]
                  }
                  value={value}
                  onChange={(e) => {
                    const text = e.target.value;
                    edit((current) => ({ ...current, [slot]: text }));
                  }}
                />
              </label>
              <div className="dictation">
                {voice.supported ? (
                  <>
                    <button
                      type="button"
                      onClick={voice.toggle}
                      aria-describedby="voice-hint"
                      aria-disabled={voice.phase === "ending"}
                      disabled={!listening && value.length >= draftLimit - 1}
                    >
                      {voice.phase === "idle"
                        ? "点击说话"
                        : voice.phase === "starting"
                          ? "取消语音输入"
                          : voice.phase === "listening"
                            ? "结束说话"
                            : "正在转换…"}
                    </button>
                    <small id="voice-hint">
                      捎句话不保存录音，但浏览器可能将语音发送给识别服务。私密内容建议手打。
                    </small>
                    <div role="status" className="voice-status">
                      {value.length >= draftLimit - 1 && !listening
                        ? "文字快满了，可先保存后再继续。"
                        : voice.message}
                    </div>
                  </>
                ) : (
                  <small>此浏览器不支持网页听写。{keyboardHint}</small>
                )}
              </div>
              <div className="line">
                <button
                  className="primary"
                  disabled={listening || !value.trim()}
                >
                  记下来
                </button>
                {!demo && (
                  <button
                    type="button"
                    disabled={listening || !dirty}
                    onClick={() =>
                      save({ ...book, drafts: draft }, () =>
                        say("草稿已加密保存"),
                      )
                    }
                  >
                    保存草稿
                  </button>
                )}
              </div>
            </form>
          </>
        )}
        {dirty && !demo && (
          <small>有未保存文字。保存草稿会保存所有称呼下的草稿。</small>
        )}
        {status}
        <h2>
          {person} · {tab === 4 ? "回忆册" : tabs[section]}
        </h2>
        {!notes.length && <p>还没有记录。慢慢来，听完再写也好。</p>}
        {notes.map((n, i) => (
          <section key={i}>
            <small>
              {new Date(n.id).toLocaleDateString("zh-CN")} · {tabs[n.section]}
              {n.done ? " · 已完成" : ""}
            </small>
            <p>{n.text}</p>
            {n.section === 3 && (
              <button
                onClick={() =>
                  save({
                    ...book,
                    notes: book.notes.map((x) =>
                      x === n ? { ...x, done: !x.done } : x,
                    ),
                  })
                }
              >
                {n.done ? "重新计划" : "已一起完成"}
              </button>
            )}
            <button
              onClick={() =>
                confirm("删除这条记录？") &&
                save({ ...book, notes: book.notes.filter((x) => x !== n) })
              }
            >
              删除
            </button>
          </section>
        ))}
        <details>
          <summary>家人、本机保护与备份</summary>
          <label>
            自定义称呼
            <input id="person" maxLength={24} placeholder="例如：外婆" />
          </label>
          <button
            onClick={() => {
              const p = take("person").trim();
              if (!p || book.people.includes(p))
                return say("请输入不同的称呼。");
              save({ ...book, people: [...book.people, p] }, () => {
                who(p);
                go(0);
                next(0);
                say("已添加");
              });
            }}
          >
            添加称呼
          </button>
          {!demo && (
            <>
              <h2>设备解锁</h2>
              <p>
                设备可能使用指纹、人脸或
                PIN。通行密钥可能同步，请保留口令，勿在共享设备启用。
              </p>
              {snapshot?.link ? (
                <button
                  onClick={() => {
                    if (
                      confirm(
                        "仅移除此浏览器的绑定，系统通行密钥需另行删除。继续吗？",
                      )
                    )
                      run(async (s) => {
                        check(s);
                        localStorage.removeItem(binding);
                        sync(read());
                        say("已关闭设备解锁");
                      }, "关闭失败");
                  }}
                >
                  关闭设备解锁
                </button>
              ) : available() ? (
                <>
                  <label>
                    验证本机口令
                    <input type="password" autoComplete="off" id="auth" />
                  </label>
                  <button
                    onClick={() => {
                      const secret = take("auth");
                      run(async (s) => {
                        const link = await enroll(snapshot!.raw!, secret, s);
                        check(s);
                        localStorage.setItem(binding, link);
                        sync(read());
                        say("已开启设备解锁");
                      }, "未能开启，请核对口令及通行密钥 PRF 支持。");
                    }}
                  >
                    开启设备解锁
                  </button>
                </>
              ) : (
                <small>此浏览器不支持，请使用本机口令。</small>
              )}
              <h2>加密备份与恢复</h2>
              <p>
                请另设长口令，遗忘无法找回。恢复将覆盖本机全部记录和草稿。选择文件可能使页面进入后台并锁定。
              </p>
              <label>
                备份口令（至少 12 个字符）
                <input type="password" id="backup" autoComplete="off" />
              </label>
              <button onClick={() => transfer(false)}>导出加密备份</button>
              <label>
                选择备份
                <input id="file" type="file" />
              </label>
              <button onClick={() => transfer(true)}>恢复备份</button>
              <h2>收藏回忆</h2>
              <button
                onClick={() => {
                  if (confirm("将导出所有人的记录，文件未加密，请妥善保存。"))
                    download("memory.md", memory(book));
                }}
              >
                导出明文回忆册（Markdown）
              </button>
            </>
          )}
        </details>
      </fieldset>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker
    .register("./sw.js")
    .catch(() => console.warn("未能启用离线访问"));
