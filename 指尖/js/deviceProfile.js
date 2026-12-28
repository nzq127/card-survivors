/* deviceProfile.js —— 批次一：设备分级 / FX_QUALITY / 自动降级 / 设置面板
 * 启动执行一次并打印 console；手动选择存 localStorage 优先级最高
 * 降级判定用"最近30帧中位帧时间"（不用平均，避免单次卡顿误判）；档位切换 0.5s 平滑过渡 */
window.SK = window.SK || {};
SK.Device = (function () {

  const TIERS = ['low', 'mid', 'high', 'ultra'];
  const STORE_KEY = 'sk_fx_tier';
  const FLASH_KEY = 'sk_flash_safe';
  const ULTRA_KEY = 'sk_force_ultra';

  const profile = {
    isMobile: false, isTablet: false, laptop: false,
    refreshRate: 60, highRefresh: false,
    gpuTier: 'integrated', gpuName: 'unknown',
    battery: null,
    tier: 'high',        // 当前 FX_QUALITY
    baseTier: 'high',    // 起跑档（电池降级前）
    manual: null,        // 手动覆盖（localStorage，优先级最高）
    flashSafe: true,     // §8 光敏安全硬红线开关
    forceUltra: false,   // 画质全开：跳过自动降级 + 粒子上限 600（默认关）
    particleCap: 600     // 桌面 600 / 移动 400（FORCE_ULTRA 时移动也 600）
  };

  // 数值画质 0..3（low..ultra），档位切换 0.5s 平滑过渡，禁止瞬切闪烁
  let quality = TIERS.indexOf(profile.tier);
  let qualityTarget = quality;

  function median(a) { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; }

  // ---- 设备探测 ----
  function detectDevice() {
    const nav = (typeof navigator !== 'undefined' && navigator) || {};
    const ua = nav.userAgent || '';
    const touch = typeof window !== 'undefined' && ('ontouchstart' in window);
    const scr = (typeof screen !== 'undefined' && screen) || { width: 1280, height: 720 };
    profile.isMobile = /Android|iPhone|iPod|Windows Phone|Mobile/i.test(ua);
    profile.isTablet = /iPad|Tablet|Kindle|Silk/i.test(ua) ||
      (touch && !profile.isMobile && Math.min(scr.width, scr.height) >= 600);
    profile.laptop = !profile.isMobile && !profile.isTablet &&
      /Macintosh|Windows|X11|Linux/i.test(ua) && !touch;
    profile.particleCap = (profile.isMobile || profile.isTablet) ? 400 : 600;
  }

  function detectGPU() {
    try {
      const cv = document.createElement('canvas');
      const gl = cv.getContext('webgl') || cv.getContext('experimental-webgl');
      if (!gl) throw new Error('no webgl');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
      profile.gpuName = name || 'unknown';
      // 独显白名单：NVIDIA/GeForce/RTX/GTX、AMD 独显（RX/Pro 系列）、Apple M 系
      // 其余 AMD/Radeon（含 610M 等 APU 核显）与 Intel/Mesa/软件渲染一律核显档
      profile.gpuTier = /NVIDIA|GeForce|RTX|GTX|Radeon\s*RX|Radeon\s*Pro|Apple M/i.test(profile.gpuName)
        ? 'discrete' : 'integrated';
    } catch (e) {
      // 取不到或抛异常 → 保守按核显档，不能崩
      profile.gpuTier = 'integrated';
      profile.gpuName = 'unavailable';
    }
  }

  // ---- 刷新率：rAF 采样 60 帧取中位 ----
  let samples = [], samplingDone = false;
  function startSampling() {
    let last = performance.now();
    const tick = (now) => {
      samples.push(now - last);
      last = now;
      if (samples.length < 60) requestAnimationFrame(tick);
      else {
        samplingDone = true;
        profile.refreshRate = Math.round(1000 / median(samples));
        profile.highRefresh = profile.refreshRate >= 90;
        recomputeTier();
        // 低刷新率 = 弱机：启动即预降档，不等帧时间监控慢慢试
        if (!profile.manual) {
          const i = TIERS.indexOf(profile.tier);
          if (profile.refreshRate < 30) setTier(TIERS[Math.max(0, i - 2)]);
          else if (profile.refreshRate < 45) setTier(TIERS[Math.max(0, i - 1)]);
        }
        print();
      }
    };
    requestAnimationFrame(tick);
  }

  // 断电源且 <30% 自动再降一档；接电恢复
  function batteryDrop(t) {
    if (profile.battery && !profile.battery.charging && profile.battery.level < 0.3) {
      return TIERS[Math.max(0, TIERS.indexOf(t) - 1)];
    }
    return t;
  }

  function recomputeTier() {
    if (profile.forceUltra) { // 画质全开：固定 ultra，跳过一切降级
      profile.baseTier = 'ultra';
      setTier('ultra');
      return;
    }
    if (profile.manual) { setTier(profile.manual); return; }
    let t;
    if (profile.isMobile || profile.isTablet) t = 'mid';
    else if (profile.gpuTier === 'discrete') t = profile.highRefresh ? 'high' : 'ultra';
    else if (profile.laptop) t = 'high';
    else t = 'high';
    profile.baseTier = t;
    setTier(batteryDrop(t));
  }

  function setTier(t) {
    if (TIERS.indexOf(t) < 0) return;
    if (profile.tier === t) return;
    profile.tier = t;
    qualityTarget = TIERS.indexOf(t);
    // 通知渲染层按新档位重设分辨率/裁剪（降档即时生效）
    for (let i = 0; i < tierCbs.length; i++) {
      try { tierCbs[i](t); } catch (e) { /* 回调自身异常不阻断 */ }
    }
  }
  const tierCbs = [];
  function onTierChange(cb) { tierCbs.push(cb); }

  function updateQuality(dt) {
    const d = qualityTarget - quality;
    if (Math.abs(d) < 0.001) { quality = qualityTarget; return; }
    const rate = 3 / 500; // 满差 3 档 / 0.5s
    quality += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
  }

  // ---- 自动降级 ----
  // 逐帧累计"连续慢帧"计数；最近30帧中位帧时间作为防误判门槛（单次卡顿不会触发）
  const ft = [];
  let hot1 = 0, hot2 = 0, cooldown = 0;
  function monitor(dt) {
    updateQuality(dt);
    ft.push(dt);
    if (ft.length > 30) ft.shift();
    if (dt > 28) { hot2++; hot1 = 0; }       // 极端卡顿帧：只计入两档通道
    else if (dt > 20) { hot1++; hot2 = 0; }
    else { hot1 = 0; hot2 = 0; }
    if (cooldown > 0) { cooldown -= dt; return; }
    if (ft.length < 30) return;
    const m = median(ft);
    if (m > 28 && hot2 >= 15) dropTier(2);       // >28ms 连续15帧 → 降两档
    else if (m > 20 && hot1 >= 30) dropTier(1);  // >20ms 连续30帧 → 降一档
  }
  function dropTier(n) {
    if (profile.forceUltra) return; // FORCE_ULTRA：跳过自动降级（性能安全红线仍由 FLASH_SAFE/闪光频率守）
    const i = TIERS.indexOf(profile.tier);
    if (i <= 0) return;
    profile.manual = null; // 性能安全优先于手动档
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
    setTier(TIERS[Math.max(0, i - n)]); // 下界钳制到 low
    hot1 = 0; hot2 = 0;
    cooldown = 5000;      // 降档后冷却 5 秒
    // 批次五：特效层降级钩子（先后处理 → 再粒子 → 最后 tier cap）
    if (window.SK.Effects && SK.Effects.onAutoDowngrade) SK.Effects.onAutoDowngrade(n);
    toast('性能自动降档 → ' + profile.tier);
  }

  function initBattery() {
    const nav = (typeof navigator !== 'undefined' && navigator) || {};
    if (!nav.getBattery) return;
    nav.getBattery().then(function (b) {
      const sync = function () {
        profile.battery = { charging: b.charging, level: b.level };
        recomputeTier();
        print();
      };
      sync();
      b.addEventListener('chargingchange', sync);
      b.addEventListener('levelchange', sync);
    }).catch(function () {});
  }

  // ---- 轻量提示（右上角一次，不打扰） ----
  function toast(msg) {
    const el = document.getElementById('fxToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.add('hidden'); }, 2500);
  }

  // ---- 设置面板：显示当前档位 + 手动覆盖 + FLASH_SAFE ----
  function wireUI() {
    const btn = document.getElementById('btnSettings');
    const panel = document.getElementById('fxPanel');
    if (btn && panel) {
      btn.addEventListener('click', function () { panel.classList.toggle('hidden'); });
    }
    const ov = document.getElementById('fxTierBtns');
    if (ov) {
      ov.innerHTML = '';
      TIERS.forEach(function (t) {
        const b = document.createElement('button');
        b.className = 'btn small';
        b.textContent = t;
        b.addEventListener('click', function () {
          profile.manual = t;
          try { localStorage.setItem(STORE_KEY, t); } catch (e) {}
          setTier(t);
          refreshInfo();
        });
        ov.appendChild(b);
      });
    }
    const fs = document.getElementById('fxFlashSafe');
    if (fs) {
      fs.checked = profile.flashSafe;
      fs.addEventListener('change', function () {
        profile.flashSafe = fs.checked;
        try { localStorage.setItem(FLASH_KEY, fs.checked ? '1' : '0'); } catch (e) {}
      });
    }
    const fu = document.getElementById('fxForceUltra');
    if (fu) {
      fu.checked = !!profile.forceUltra;
      fu.addEventListener('change', function () {
        profile.forceUltra = fu.checked;
        try { localStorage.setItem(ULTRA_KEY, fu.checked ? '1' : '0'); } catch (e) {}
        profile.particleCap = (profile.isMobile || profile.isTablet) ? (fu.checked ? 600 : 400) : 600;
        recomputeTier();
        refreshInfo();
      });
    }
    const dl = document.getElementById('fxDebugLine');
    if (dl && SK.CONFIG) {
      dl.checked = !!SK.CONFIG.DEBUG_JUDGE_LINE;
      dl.addEventListener('change', function () { SK.CONFIG.DEBUG_JUDGE_LINE = dl.checked; });
    }
    refreshInfo();
  }
  function refreshInfo() {
    const info = document.getElementById('fxInfo');
    if (!info) return;
    info.textContent = '档位=' + profile.tier + (profile.manual ? '(手动)' : '') +
      (profile.forceUltra ? '(全开)' : '') +
      ' · gpu=' + profile.gpuTier + ' · ' + profile.refreshRate + 'Hz' +
      (profile.highRefresh ? '(高刷)' : '') +
      (profile.battery ? ' · 电量' + Math.round(profile.battery.level * 100) + '%' +
        (profile.battery.charging ? '充电中' : '放电') : '');
  }

  function print() {
    console.log('[deviceProfile] tier=' + profile.tier +
      ' mobile=' + profile.isMobile + ' tablet=' + profile.isTablet + ' laptop=' + profile.laptop +
      ' refresh=' + profile.refreshRate + 'Hz high=' + profile.highRefresh +
      ' gpu=' + profile.gpuTier + '(' + profile.gpuName + ')' +
      ' battery=' + (profile.battery ? Math.round(profile.battery.level * 100) + '%' + (profile.battery.charging ? '+' : '-') : 'n/a') +
      ' manual=' + profile.manual + ' flashSafe=' + profile.flashSafe + ' forceUltra=' + profile.forceUltra +
      ' particleCap=' + profile.particleCap + ' sampled=' + samplingDone);
  }

  // ---- 启动执行一次 ----
  detectDevice();
  detectGPU();
  try {
    const m = localStorage.getItem(STORE_KEY);
    if (m && TIERS.indexOf(m) >= 0) profile.manual = m;
    const f = localStorage.getItem(FLASH_KEY);
    if (f !== null) profile.flashSafe = f === '1';
    const u = localStorage.getItem(ULTRA_KEY);
    if (u === '1') profile.forceUltra = true;
  } catch (e) {}
  // FORCE_ULTRA 粒子上限：必须在 particles.js 加载前定好（其 MAX 为模块常量，运行中改需刷新页面）
  if (profile.forceUltra) profile.particleCap = 600;
  recomputeTier();
  initBattery();
  wireUI();
  startSampling();
  print();

  return {
    profile: profile,
    TIERS: TIERS,
    tier: function () { return profile.tier; },
    quality: function () { return quality; },
    flashSafe: function () { return profile.flashSafe; },
    particleCap: function () { return profile.particleCap; },
    monitor: monitor,
    setTier: setTier,
    onTierChange: onTierChange
  };
})();