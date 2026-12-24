import { useEffect, useEffectEvent, useRef, useState } from "react";
import { t, locale } from "../i18n";
import { FILE_LIMIT, type useAttachments } from "./useAttachments";

// lib.dom types the results but not the browser's recognition constructor.
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onerror: () => void; onend: () => void;
  start(): void; stop(): void; abort(): void;
};
declare global {
  interface Window {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  }
}

export function useVoiceInput(files: ReturnType<typeof useAttachments>, includeAudio: boolean,
  commit: (text: string) => void, disabled: boolean) {
  const [phase, setPhase] = useState<"idle" | "requesting" | "recording" | "finishing">("idle");
  const [seconds, setSeconds] = useState(0);
  const [transcript, setTranscript] = useState({ final: "", interim: "" });
  const wave = useRef<HTMLDivElement>(null);
  const session = useRef<{ held: boolean; stop: (cancel?: boolean) => void } | null>(null);
  const [local, setLocal] = useState<boolean | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/dictation", { signal: controller.signal }).then(res => res.json())
      .then(options => setLocal(options.local === true))
      .catch(() => { if (!controller.signal.aborted) setLocal(false); });
    return () => controller.abort();
  }, []);
  const keepAudio = useRef(includeAudio);
  useEffect(() => { keepAudio.current = includeAudio; }, [includeAudio]);

  async function start(held: boolean) {
    if (disabled || session.current || local === null) return;
    const language = locale();
    const controller = new AbortController();
    if (keepAudio.current && files.items.length >= FILE_LIMIT) { files.setNotice(t("最多添加 10 个附件")); return; }
    files.setNotice("");
    setPhase("requesting");
    setSeconds(0);
    let stream: MediaStream | undefined;
    let recorder: MediaRecorder | undefined;
    let recognition: Recognition | undefined;
    let context: AudioContext | undefined;
    let meter = 0, timer = 0, timeout = 0;
    let started = 0, duration = 0, limit = 0;
    let final = "", failed = false, ended = false, recorded = false, finishing = false;
    const chunks: Blob[] = [];
    const current = { held, stop };
    session.current = current;

    function release() {
      window.clearTimeout(limit);
      window.clearInterval(timer);
      window.clearInterval(meter);
      stream?.getTracks().forEach(track => track.stop());
      if (context && context.state !== "closed") void context.close().catch(() => {});
    }

    function reset() {
      session.current = null;
      window.clearTimeout(timeout);
      setTranscript({ final: "", interim: "" });
      setPhase("idle");
    }

    // Speech can deliver its last final result after MediaRecorder's stop event.
    let completing = false;
    async function complete() {
      if (session.current !== current || !finishing || !recorded || !ended || completing) return;
      completing = true;
      const type = (recorder?.mimeType || chunks[0]?.type || "audio/webm").split(";")[0];
      const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
      const file = new File(chunks, t("录音") + "-" + Date.now() + "." + ext, { type });
      if (local && file.size) {
        try {
          const res = await fetch("/api/dictation?lang=" + language, {
            method: "POST", body: file, signal: controller.signal
          });
          if (res.ok) final = (await res.json()).text || "";
        } catch { /* Keep the draft editable if local transcription fails. */ }
        if (session.current !== current) return;
      }
      if (final.trim()) commit(final);
      const fallback = failed || !final.trim();
      if (fallback || keepAudio.current) {
        if (!file.size) files.setNotice(t("未录到音频，请重试"));
        else if (!keepAudio.current) files.setNotice(t("转写失败，请重试"));
        else files.add([file], duration, fallback ? t("转写失败，已附原音频") : "");
      }
      reset();
    }

    function stop(cancel = false) {
      if (session.current !== current) return;
      if (cancel || !recorder) {
        controller.abort();
        reset();
        try { recognition?.abort(); } catch { /* Already ended. */ }
        if (recorder && recorder.state !== "inactive") recorder.stop();
        release();
        return;
      }
      if (finishing) return;
      finishing = true;
      duration = (performance.now() - started) / 1000;
      setPhase("finishing");
      if (!ended) {
        timeout = window.setTimeout(() => {
          if (session.current !== current || ended) return;
          ended = true;
          try { recognition?.abort(); } catch { /* Nothing left to stop. */ }
          complete();
        }, 1800);
        try { recognition?.stop(); } catch { ended = true; }
      }
      if (recorder.state !== "inactive") recorder.stop();
      release();
      complete();
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (session.current !== current) { release(); return; }
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        recorded = true;
        if (!finishing) stop();
        complete();
      };
      recorder.onerror = () => stop();
      recorder.start();
      limit = window.setTimeout(() => stop(), 180000);
      started = performance.now();
      setPhase("recording");
      timer = window.setInterval(() => setSeconds(Math.floor((performance.now() - started) / 1000)), 250);
    } catch {
      if (session.current === current) {
        stop(true);
        files.setNotice(t("无法使用麦克风，请检查设备和权限"));
      }
      return;
    }

    try {
      context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const levels = Array<number>(24).fill(0);
      meter = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
        levels.shift();
        levels.push(Math.min(1, rms * 6));
        Array.from(wave.current?.children ?? []).forEach((bar, i) => {
          (bar as HTMLElement).style.height = (3 + levels[i] * 21) + "px";
        });
      }, 50);
    } catch { /* A missing meter must not interrupt the recording. */ }

    if (local) { ended = true; return; }
    const Speech = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Speech) { ended = true; return; }
    try {
      recognition = new Speech();
      recognition.lang = language === "en" ? "en-US" : language;
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.onresult = event => {
        if (session.current !== current) return;
        // The event contains all final results and a replaceable interim suffix.
        const results = Array.from(event.results);
        final = results.filter(r => r.isFinal).map(r => r[0].transcript).join("");
        const interim = results.filter(r => !r.isFinal).map(r => r[0].transcript).join("");
        setTranscript({ final, interim });
      };
      recognition.onerror = () => { failed = true; ended = true; complete(); };
      recognition.onend = () => { ended = true; complete(); };
      recognition.start();
    } catch { failed = true; ended = true; }
  }

  const press = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape" && session.current) {
      event.preventDefault();
      session.current.stop(true);
    } else if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.code === "Space" && !event.isComposing &&
      !document.querySelector("dialog[open]") && !disabled) {
      event.preventDefault();
      if (!event.repeat) void start(true);
    }
  });
  useEffect(() => {
    const down = (event: KeyboardEvent) => press(event);
    const release = () => { if (session.current?.held) session.current.stop(); };
    const up = (event: KeyboardEvent) => {
      if (event.code === "Space" || event.key === "Meta" || event.key === "Shift") release();
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
      session.current?.stop(true);
    };
  }, []);
  return { phase, seconds, transcript, wave, local, cancel: () => session.current?.stop(true), toggle: () => session.current ? session.current.stop() : void start(false) };
}
