import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const targetUrl = option("--url", "https://pump.fun");
const backUrl = option("--back-url", "https://pokstaa.github.io/pokobot/");
const outputDir = path.resolve(option("--output", "recordings"));
const durationPerTab = Math.max(2, Number(option("--tab-seconds", "5")));
const port = 9222 + Math.floor(Math.random() * 1000);
const profileDir = path.join(tmpdir(), "pump-screen-record-" + process.pid);
await mkdir(outputDir, { recursive: true });
await rm(profileDir, { recursive: true, force: true });

const chrome = spawn("google-chrome", [
  "--headless=new",
  "--no-sandbox",
  "--disable-gpu",
  "--disable-dev-shm-usage",
  "--remote-debugging-port=" + port,
  "--user-data-dir=" + profileDir,
  "--window-size=1440,900",
  "about:blank"
], { stdio: ["ignore", "ignore", "ignore"] });

async function waitForDebugger() {
  for (let i = 0; i < 50; i++) {
    try {
      const response = await fetch("http://127.0.0.1:" + port + "/json/list");
      if (response.ok) {
        const pages = await response.json();
        const page = pages.find(item => item.type === "page");
        if (page?.webSocketDebuggerUrl) return page;
      }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error("Chrome debugging endpoint did not start");
}

async function sleep(ms) {
  await new Promise(resolve => setTimeout(resolve, ms));
}

function cdpClient(webSocketUrl) {
  const socket = new WebSocket(webSocketUrl);
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener("message", event => {
    const message = JSON.parse(String(event.data));
    if (!message.id) return;
    const job = pending.get(message.id);
    if (!job) return;
    pending.delete(message.id);
    if (message.error) job.reject(new Error(message.error.message));
    else job.resolve(message.result);
  });
  return {
    socket,
    ready() {
      return new Promise((resolve, reject) => {
        socket.addEventListener("open", resolve, { once: true });
        socket.addEventListener("error", reject, { once: true });
      });
    },
    send(method, params = {}) {
      const id = ++nextId;
      socket.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    },
    close() {
      socket.close();
    }
  };
}

async function captureFrame(cdp, frameIndex) {
  const shot = await cdp.send("Page.captureScreenshot", {
    format: "jpeg",
    quality: 82,
    fromSurface: true,
    captureBeyondViewport: false
  });
  await writeFile(path.join(outputDir, "frame-" + String(frameIndex).padStart(4, "0") + ".jpg"), Buffer.from(shot.data, "base64"));
  return frameIndex + 1;
}

async function runTab(cdp, tabName, frameStart) {
  if (tabName) {
    await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const wanted = ${JSON.stringify(tabName)}.toLowerCase();
        const candidates = [...document.querySelectorAll("button,a,[role='tab']")];
        const match = candidates.find(el => (el.textContent || "").trim().toLowerCase().includes(wanted));
        if (match) { match.click(); return true; }
        return false;
      })()`
    });
  }
  await sleep(1800);
  let frame = frameStart;
  const start = Date.now();
  while (Date.now() - start < durationPerTab * 1000) {
    frame = await captureFrame(cdp, frame);
    await sleep(750);
  }
  return frame;
}

let cdp;
try {
  const page = await waitForDebugger();
  cdp = cdpClient(page.webSocketDebuggerUrl);
  await cdp.ready();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await cdp.send("Page.navigate", { url: targetUrl });
  await sleep(8000);

  let frame = 0;
  frame = await runTab(cdp, "", frame);
  for (const tab of ["new", "live", "trending", "graduat", "migrat"]) {
    frame = await runTab(cdp, tab, frame);
  }
  await cdp.send("Page.navigate", { url: backUrl });
  await sleep(8000);
  frame = await runTab(cdp, "", frame);

  cdp.close();
  chrome.kill("SIGTERM");
  await rm(profileDir, { recursive: true, force: true });

  const videoPath = path.join(outputDir, "pump-screens.mp4");
  const ffmpeg = spawn("ffmpeg", [
    "-y",
    "-loglevel", "error",
    "-framerate", "2",
    "-i", path.join(outputDir, "frame-%04d.jpg"),
    "-c:v", "libx264",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    videoPath
  ], { stdio: "inherit" });

  await new Promise((resolve, reject) => {
    ffmpeg.on("exit", code => code === 0 ? resolve() : reject(new Error("FFmpeg exited with code " + code)));
  });
  console.log(JSON.stringify({ ok: true, url: targetUrl, video: videoPath, frames: frame }));
} finally {
  try { cdp?.close(); } catch {}
  if (chrome.exitCode === null) chrome.kill("SIGTERM");
  await rm(profileDir, { recursive: true, force: true }).catch(() => {});
}
