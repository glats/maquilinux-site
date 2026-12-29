(() => {
  const root = document.getElementById("try-demo");
  const button = document.getElementById("try-control");
  const status = document.getElementById("try-status");
  const progress = document.getElementById("try-progress");
  const terminal = document.getElementById("try-terminal");
  const copy = { ...button.dataset, ...status.dataset };
  const assets = new URL(root.dataset.assets, location.origin).href;
  const guest = new URL("guest/", assets).href;
  const version = document.getElementById("try-version");
  const ISO_CHUNK_SIZE = 256 * 1024;
  const bootSteps = { kernel: 0, initramfs: 1, image: 2, services: 3, shell: 4 };
  const bootCopy = { kernel: "phaseKernel", initramfs: "phaseInitramfs", image: "phaseImage", services: "phaseServices", shell: "phaseShell" };
  let engine;
  let emulator;
  let stopping = Promise.resolve();
  let phase = "idle";
  let bootStep = "kernel";
  let serialLine = "";
  let tabHidden = document.hidden;
  let run = 0;
  let bootStarted = 0;
  let readBytes = 0;
  let timer;
  let prompt = "";

  function loadScript(name) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL(name, assets).href;
      script.onload = resolve;
      script.onerror = () => reject(new Error("load failed"));
      document.head.append(script);
    });
  }

  function loadStyles() {
    if (document.getElementById("try-xterm-css")) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const style = document.createElement("link");
      style.id = "try-xterm-css";
      style.rel = "stylesheet";
      style.href = new URL("xterm.css", assets).href;
      style.onload = resolve;
      style.onerror = () => {
        style.remove();
        reject(new Error("load failed"));
      };
      document.head.append(style);
    });
  }

  function loadEngine() {
    if (window.Terminal && window.V86) return Promise.resolve();
    if (!engine) {
      engine = loadStyles()
        .then(() => window.Terminal ? undefined : loadScript("xterm.js"))
        .then(() => window.V86 ? undefined : loadScript("libv86.js"))
        .catch((error) => {
          engine = undefined;
          throw error;
        });
    }
    return engine;
  }

  async function loadRelease() {
    const response = await fetch(new URL("manifest.json", guest), { cache: "no-store" });
    if (!response.ok) throw new Error("load failed");
    const manifest = await response.json();
    const file = (path) => {
      const url = typeof path === "string" && path ? new URL(path, guest).href : "";
      if (!url.startsWith(guest)) throw new Error("bad manifest");
      return url;
    };
    const size = manifest?.iso?.size;
    const name = (value) => typeof value === "string" && /^[\w.-]+$/.test(value);
    if (!name(manifest?.version) || !name(manifest.label) || !Number.isSafeInteger(size) || size <= 0) {
      throw new Error("bad manifest");
    }
    return {
      version: manifest.version,
      label: manifest.label,
      iso: { url: file(manifest.iso.path), size },
      kernel: file(manifest.kernel),
      initramfs: file(manifest.initramfs),
    };
  }

  function setStatus(message, value) {
    status.textContent = message;
    progress.hidden = value === undefined;
    if (value === undefined) return;
    if (value === null) progress.removeAttribute("value");
    else progress.value = value;
  }

  function resetTimer() {
    clearInterval(timer);
    timer = undefined;
  }

  function cancel() {
    run++;
    phase = "idle";
    resetTimer();
    const machine = emulator;
    emulator = undefined;
    if (machine) stopping = machine.destroy();
    button.textContent = copy.start;
    setStatus(copy.cancelled);
  }

  function fail(id) {
    if (id !== run) return;
    phase = "failed";
    resetTimer();
    const machine = emulator;
    emulator = undefined;
    if (machine) stopping = machine.destroy();
    button.textContent = copy.restart;
    setStatus(copy.failed);
  }

  function updateBootStatus() {
    if (tabHidden && copy.hidden) {
      setStatus(copy.hidden, null);
      return;
    }
    const elapsed = Math.floor((performance.now() - bootStarted) / 1000);
    const mib = readBytes / (1024 * 1024);
    const read = mib < 10 ? mib.toFixed(1) : String(Math.floor(mib));
    setStatus(`${copy[bootCopy[bootStep]]} · ${elapsed}s · ${read} MB ${copy.reading}`, null);
  }

  function setBootStep(step) {
    if (bootSteps[step] <= bootSteps[bootStep]) return;
    bootStep = step;
    updateBootStatus();
  }

  function inspectSerialLine(line) {
    const plain = line.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "");
    if (/Unpacking initramfs|Run \/init as init process/.test(plain)) setBootStep("initramfs");
    if (/OpenRC init version|Starting sysinit runlevel/.test(plain)) setBootStep("services");
    if (/maquilinux login:|Maqui Linux live\./.test(plain)) setBootStep("shell");
  }

  async function start() {
    const id = ++run;
    resetTimer();
    const previous = emulator;
    emulator = undefined;
    if (previous) stopping = previous.destroy();
    phase = "loading";
    bootStep = "kernel";
    serialLine = "";
    readBytes = 0;
    prompt = "";
    terminal.replaceChildren();
    version.hidden = true;
    button.textContent = copy.cancel;
    setStatus(copy.loading, null);

    try {
      await stopping;
      if (id !== run) return;
      stopping = Promise.resolve();
      const release = await loadRelease();
      if (id !== run) return;
      version.textContent = `Maqui Linux ${release.version}`;
      version.hidden = false;
      await loadEngine();
      if (id !== run) return;
      const machine = new V86({
        wasm_path: new URL("v86.wasm", assets).href,
        memory_size: 1024 * 1024 * 1024,
        vga_memory_size: 8 * 1024 * 1024,
        bios: { url: new URL("seabios.bin", assets).href },
        vga_bios: { url: new URL("vgabios.bin", assets).href },
        cdrom: { url: release.iso.url, async: true, size: release.iso.size, fixed_chunk_size: ISO_CHUNK_SIZE },
        fdc: { fda: { drive_type: 0 }, fdb: { drive_type: 0 } },
        acpi: true,
        net_device: { type: "none" },
        disable_keyboard: true,
        disable_mouse: true,
        disable_speaker: true,
        serial_container_xtermjs: terminal,
        bzimage: { url: release.kernel },
        initrd: { url: release.initramfs },
        cmdline: `root=live:CDLABEL=${release.label} rd.live.image rd.retry=600 console=ttyS0,115200`,
        autostart: false,
      });
      machine.add_listener("download-progress", (event) => {
        if (id !== run) return;
        const name = event.file_name.split("?", 1)[0].split("/").at(-1);
        const value = event.lengthComputable && event.total
          ? Math.min(100, Math.floor(event.loaded / event.total * 100))
          : null;
        setStatus(`${copy.downloading} ${name}${value === null ? "" : ` ${value}%`}`, value);
      });
      machine.add_listener("download-error", () => fail(id));
      machine.add_listener("emulator-loaded", async () => {
        if (id !== run || phase !== "loading") {
          await machine.destroy();
          return;
        }
        emulator = machine;
        phase = "booting";
        bootStarted = performance.now();
        updateBootStatus();
        timer = setInterval(updateBootStatus, 1000);
        try {
          await machine.run();
        } catch {
          fail(id);
        }
      });
      machine.add_listener("ide-read-end", (event) => {
        if (id !== run || phase !== "booting") return;
        readBytes += event[1];
        setBootStep("image");
        updateBootStatus();
      });
      machine.add_listener("serial0-output-byte", (byte) => {
        if (id !== run || phase !== "booting") return;
        const ch = String.fromCharCode(byte);
        prompt = (prompt + ch).slice(-128);
        if (ch === "\n" || ch === "\r") {
          if (serialLine) inspectSerialLine(serialLine);
          serialLine = "";
        } else if (serialLine.length < 256) {
          serialLine += ch;
        }
        const plain = prompt.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/\r/g, "");
        if (/bash-\d+(\.\d+)*# $/.test(plain)) {
          phase = "ready";
          resetTimer();
          button.textContent = copy.restart;
          setStatus(copy.ready);
        }
      });
    } catch {
      fail(id);
    }
  }

  document.addEventListener("visibilitychange", () => {
    tabHidden = document.hidden;
    if (phase === "booting") updateBootStatus();
  });

  button.addEventListener("click", () => {
    if (phase === "loading" || phase === "booting") cancel();
    else start();
  });
})();
