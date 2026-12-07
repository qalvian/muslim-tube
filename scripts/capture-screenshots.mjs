import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BROWSER_BIN = fs.existsSync(CHROME_PATH) ? CHROME_PATH : EDGE_PATH;

const SCREENSHOT_DIR = path.join(process.cwd(), 'docs', 'screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForHttp(url, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await wait(300);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    return res?.result?.value;
  }

  async screenshot(filePath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }

  close() {
    this.ws.close();
  }
}

async function navigateAndWait(cdp, url, width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: width >= 1024 ? 1 : 2,
    mobile: width < 1024,
  });
  await cdp.send('Page.navigate', { url });
  await wait(1600);
}

const mobilePort = 4178;
const adminPort = 4179;
const cdpPort = 9229;
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-cdp-'));

const procs = [];

function startVite(workspace, port) {
  const proc = spawn(
    'cmd.exe',
    ['/c', 'npx', 'vite', '--port', String(port), '--strictPort'],
    {
      cwd: path.join(process.cwd(), 'apps', workspace),
      env: {
        ...process.env,
        VITE_DEV_PREVIEW: 'true',
      },
      stdio: 'ignore',
    },
  );
  procs.push(proc);
  return proc;
}

try {
  startVite('mobile', mobilePort);
  startVite('admin', adminPort);

  await Promise.all([
    waitForHttp(`http://localhost:${mobilePort}`),
    waitForHttp(`http://localhost:${adminPort}`),
  ]);

  const chromeProc = spawn(
    BROWSER_BIN,
    [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  procs.push(chromeProc);

  await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`, 15_000);
  const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  const metrics = { viewports: [], perfTiers: {} };

  // 1. Mobile viewports + splash skip + check horizontal overflow
  await navigateAndWait(cdp, `http://localhost:${mobilePort}`, 390, 844);
  await cdp.evalJs(`sessionStorage.setItem('mt_splash_shown', '1');`);
  for (const [w, h] of [
    [320, 568],
    [360, 800],
    [390, 844],
    [412, 915],
  ]) {
    await navigateAndWait(cdp, `http://localhost:${mobilePort}`, w, h);
    const overflow = await cdp.evalJs(
      `({ scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth, perf: document.documentElement.dataset.perf })`,
    );
    metrics.viewports.push({ app: 'mobile', width: w, height: h, ...overflow });
    await cdp.screenshot(path.join(SCREENSHOT_DIR, `mobile-feed-${w}x${h}.png`));
  }

  // 2. Performance tiers comparison + 6x CPU throttling scroll smoothness
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  for (const mode of ['fancy', 'auto', 'smooth']) {
    await cdp.evalJs(
      `localStorage.setItem('mt_app_settings_v2', JSON.stringify({ doubleTapToLike: true, showCaptions: true, hapticFeedback: true, performanceMode: '${mode}' }));`,
    );
    await navigateAndWait(cdp, `http://localhost:${mobilePort}`, 360, 800);
    const tierInfo = await cdp.evalJs(`({
      perf: document.documentElement.dataset.perf,
      motion: document.documentElement.dataset.motion,
      blur: document.documentElement.dataset.blur,
      lowEnd: document.documentElement.classList.contains('low-end')
    })`);
    const frameStats = await cdp.evalJs(`(function(){
      return new Promise(function(resolve){
        var dts = [], last = performance.now(), start = last;
        function tick(now){
          dts.push(now - last);
          last = now;
          window.scrollBy(0, 12);
          if (now - start < 700) requestAnimationFrame(tick);
          else {
            var avg = dts.slice(1).reduce(function(a,b){return a+b;},0)/Math.max(1,dts.length-1);
            var dropped = dts.slice(1).filter(function(d){return d>34;}).length;
            resolve({ frames: dts.length, avgFrameMs: Number(avg.toFixed(1)), droppedFrames: dropped });
          }
        }
        requestAnimationFrame(tick);
      });
    })()`);
    metrics.perfTiers[mode] = { ...tierInfo, ...frameStats };
    await cdp.screenshot(path.join(SCREENSHOT_DIR, `mobile-tier-${tierInfo.perf}-${mode}.png`));
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  // 3. Admin redesigned 2FA enrollment wizard (steps 1 -> 2 -> 3) & challenge screen & dashboard
  await navigateAndWait(cdp, `http://localhost:${adminPort}?view=enroll2fa`, 320, 568);
  await cdp.screenshot(path.join(SCREENSHOT_DIR, 'admin-2fa-enroll-step1-320x568.png'));

  await navigateAndWait(cdp, `http://localhost:${adminPort}?view=enroll2fa`, 1440, 900);
  await cdp.screenshot(path.join(SCREENSHOT_DIR, 'admin-2fa-enroll-step1-1440x900.png'));
  await cdp.evalJs(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('I already have'))?.click()`);
  await wait(800);
  await cdp.screenshot(path.join(SCREENSHOT_DIR, 'admin-2fa-enroll-step2-qr-1440x900.png'));
  await cdp.evalJs(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Next: Enter 6-digit'))?.click()`);
  await wait(400);
  await cdp.screenshot(path.join(SCREENSHOT_DIR, 'admin-2fa-enroll-step3-otp-1440x900.png'));

  for (const [w, h] of [
    [360, 800],
    [1440, 900],
  ]) {
    await navigateAndWait(cdp, `http://localhost:${adminPort}?view=challenge2fa`, w, h);
    await cdp.evalJs(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Lost your device'))?.click()`);
    await wait(300);
    const overflow = await cdp.evalJs(
      `({ scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth })`,
    );
    metrics.viewports.push({ app: 'admin-challenge', width: w, height: h, ...overflow });
    await cdp.screenshot(path.join(SCREENSHOT_DIR, `admin-2fa-challenge-${w}x${h}.png`));

    await navigateAndWait(cdp, `http://localhost:${adminPort}`, w, h);
    const dashOverflow = await cdp.evalJs(
      `({ scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth })`,
    );
    metrics.viewports.push({ app: 'admin-dashboard', width: w, height: h, ...dashOverflow });
    await cdp.screenshot(path.join(SCREENSHOT_DIR, `admin-dashboard-${w}x${h}.png`));
  }

  fs.writeFileSync(path.join(SCREENSHOT_DIR, 'metrics.json'), JSON.stringify(metrics, null, 2));
  console.log('[SCREENSHOTS_DONE]', JSON.stringify(metrics));
  cdp.close();
} finally {
  for (const p of procs) {
    try {
      if (p.pid) {
        spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
      }
    } catch {
      // ignore
    }
  }
  await wait(500);
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup lock
  }
}
