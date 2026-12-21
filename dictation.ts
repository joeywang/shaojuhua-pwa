import { useLayoutEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onnomatch: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
  start(): void;
  stop(): void;
  abort(): void;
}

const speech = window as Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export const draftLimit = 10000;
export const keyboardHint = "也可以点文字框，用手机键盘上的麦克风听写。";

export function appendSpeech(text: string, transcript: string) {
  const separator = text && !/\s$/.test(text) ? "\n" : "";
  const room = draftLimit - text.length - separator.length;
  const addition = transcript
    .slice(0, Math.max(0, room))
    .replace(/[\uD800-\uDBFF]$/, "");
  return addition ? text + separator + addition : text;
}

export function useDictation(scope: string, append: (text: string) => void) {
  const Engine = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
  const [phase, setPhase] = useState<
    "idle" | "starting" | "listening" | "ending"
  >("idle");
  const [message, setMessage] = useState("");
  const active = useRef<{
    engine: Recognition;
    timer: number;
    stopping: boolean;
  } | null>(null);

  function release(abort: boolean) {
    const current = active.current;
    if (!current) return;
    active.current = null;
    clearTimeout(current.timer);
    const { engine } = current;
    engine.onstart =
      engine.onend =
      engine.onnomatch =
      engine.onerror =
      engine.onresult =
        null;
    if (abort) {
      try {
        engine.abort();
      } catch {
        /* It may already have ended. */
      }
    }
  }

  function cancel() {
    release(true);
    setPhase("idle");
    setMessage("");
  }

  useLayoutEffect(() => {
    cancel();
    const hide = () => {
      if (document.hidden) cancel();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      release(true);
    };
  }, [scope]);

  function toggle() {
    const current = active.current;
    if (current) {
      if (current.stopping) return;
      if (phase === "starting") return cancel();
      current.stopping = true;
      setPhase("ending");
      setMessage("正在转换成文字…");
      try {
        current.engine.stop();
      } catch {
        release(true);
        setPhase("idle");
        setMessage("未能完成听写。" + keyboardHint);
      }
      return;
    }
    if (!Engine || document.hidden) return;
    let engine: Recognition;
    try {
      engine = new Engine();
    } catch {
      setMessage("无法开启语音输入。" + keyboardHint);
      return;
    }
    let transcript = "";
    const isActive = () => active.current?.engine === engine;
    const finish = (notice: string, abort = false) => {
      if (!isActive()) return;
      const visible = !document.hidden;
      const text = transcript.trim();
      release(abort);
      setPhase("idle");
      if (visible && text) append(text);
      setMessage(
        visible ? (text ? "已填入文字，请检查后再保存。" : notice) : "",
      );
    };
    active.current = {
      engine,
      stopping: false,
      timer: window.setTimeout(
        () => finish("听写超时了，请再试一次。" + keyboardHint, true),
        60000,
      ),
    };
    engine.lang = "zh-CN";
    engine.continuous = false;
    engine.interimResults = false;
    engine.onstart = () => {
      if (!isActive() || active.current?.stopping) return;
      setPhase("listening");
      setMessage("正在听，请说普通话。说完点「结束说话」。");
    };
    engine.onresult = ({ resultIndex, results }) => {
      if (!isActive() || document.hidden) return;
      for (let i = resultIndex; i < results.length; i++) {
        if (results[i].isFinal) transcript += results[i][0].transcript;
      }
      transcript = transcript.trimStart().slice(0, draftLimit);
    };
    const noSpeech = "没听清，请再说一次。";
    engine.onnomatch = () => finish(noSpeech, true);
    engine.onend = () => finish(noSpeech);
    engine.onerror = ({ error }) =>
      finish(
        (error === "not-allowed" || error === "service-not-allowed"
          ? "无法使用麦克风，请检查浏览器权限。"
          : error === "no-speech"
            ? noSpeech
            : "语音输入暂不可用，请检查网络或麦克风。") + keyboardHint,
        true,
      );
    setPhase("starting");
    setMessage("正在打开麦克风…");
    try {
      engine.start();
    } catch {
      finish("无法开启语音输入。" + keyboardHint, true);
    }
  }

  return {
    supported: !!Engine && window.isSecureContext,
    phase,
    message,
    toggle,
    cancel,
  };
}
