(() => {
    "use strict";

    const $ = (selector, scope = document) => scope.querySelector(selector);
    const $$ = (selector, scope = document) => scope.querySelectorAll(selector);
    const store = {
        get(key, fallback) {
            try {
                const raw = localStorage.getItem(`afizh.${key}`);
                return raw === null ? fallback : JSON.parse(raw);
            } catch {
                return fallback;
            }
        },
        set(key, value) {
            try {
                localStorage.setItem(`afizh.${key}`, JSON.stringify(value));
            } catch {}
        },
    };

    /* Repeated markup: cuboid faces and blind slats are generated once. */
    const faceTemplate = document.createElement("template");
    faceTemplate.innerHTML = '<div class="cuboid__side"></div>'.repeat(6);
    for (const cuboid of $$(".cuboid")) {
        if (!cuboid.firstElementChild) cuboid.append(faceTemplate.content.cloneNode(true));
    }

    const blinds = $(".blinds");
    if (blinds) {
        const fragment = document.createDocumentFragment();
        for (let i = 0; i < 11; i++) {
            const blind = document.createElement("div");
            blind.className = "blind";
            blind.style.setProperty("--index", i);
            fragment.append(blind);
        }
        blinds.append(fragment);
    }

    /* RGB keyboard deck: [key units, legend] per row (5 x 15u compact layout). */
    const kbKeys = $(".keyboard__keys > div:nth-of-type(5)");
    if (kbKeys) {
        const rows = [
            [
                [1, "Esc"],
                [1, "1"],
                [1, "2"],
                [1, "3"],
                [1, "4"],
                [1, "5"],
                [1, "6"],
                [1, "7"],
                [1, "8"],
                [1, "9"],
                [1, "0"],
                [1, "-"],
                [1, "="],
                [2, "Bksp"],
            ],
            [
                [1.5, "Tab"],
                [1, "Q"],
                [1, "W"],
                [1, "E"],
                [1, "R"],
                [1, "T"],
                [1, "Y"],
                [1, "U"],
                [1, "I"],
                [1, "O"],
                [1, "P"],
                [1, "["],
                [1, "]"],
                [1.5, "\\"],
            ],
            [
                [1.75, "Caps"],
                [1, "A"],
                [1, "S"],
                [1, "D"],
                [1, "F"],
                [1, "G"],
                [1, "H"],
                [1, "J"],
                [1, "K"],
                [1, "L"],
                [1, ";"],
                [1, "'"],
                [2.25, "Enter"],
            ],
            [
                [2.25, "Shift"],
                [1, "Z"],
                [1, "X"],
                [1, "C"],
                [1, "V"],
                [1, "B"],
                [1, "N"],
                [1, "M"],
                [1, ","],
                [1, "."],
                [1, "/"],
                [2.75, "Shift"],
            ],
            [
                [1.25, "Ctrl"],
                [1.25, "Win"],
                [1.25, "Alt"],
                [5.25, ""],
                [1, "Alt"],
                [1, "Fn"],
                [1, "Ctrl"],
                [1, "←"],
                [1, "↓"],
                [1, "→"],
            ],
        ];
        const deck = document.createElement("div");
        deck.className = "kb-deck";
        deck.setAttribute("aria-hidden", "true");
        rows.forEach((row, rowIndex) => {
            const rowEl = document.createElement("div");
            rowEl.className = "kb-row";
            const total = row.reduce((sum, [unit]) => sum + unit, 0);
            let position = 0;
            for (const [unit, label] of row) {
                const key = document.createElement("span");
                key.className = "kb-key";
                key.style.setProperty("--u", unit);
                key.style.setProperty(
                    "--hue",
                    Math.round(((position + unit / 2) / total) * 300 + rowIndex * 14) % 360,
                );
                if (label) key.textContent = label;
                position += unit;
                rowEl.append(key);
            }
            deck.append(rowEl);
        });
        kbKeys.append(deck);
    }

    /* Scene toggles */
    const playToggle = $("#play");
    const playLabel = $('label[for="play"]');
    const monitorH = $("#monitor-h");
    const monitorV = $("#monitor-v");

    const setPlay = (on) => {
        playToggle.checked = on;
        playLabel.title = on ? "Matikan monitor" : "PC lemot dilarang klik!";
        monitorH.src = on ? "../fancy/rider" : "./img/desktop1-kali.gif";
        monitorV.src = on ? location.origin : "./img/desktop1-bsod.png";
    };
    playToggle.addEventListener("change", () => setPlay(playToggle.checked));

    const darkToggle = $("#dark");
    const cmdToggle = $("#cmd");
    const cmdLabel = $('label[for="cmd"]');
    const savedDark = store.get("dark", false);
    if (typeof savedDark === "boolean") darkToggle.checked = savedDark;
    darkToggle.addEventListener("change", () => store.set("dark", darkToggle.checked));

    /* Pointer mode: unchecked cube follows pointer, checked drag-move only while dragging. */
    const plane = $(".plane");
    const sceneWrapper = $(".scene__wrapper");
    const moveToggle = $("#move");
    const moveLabel = $('label[for="move"]');
    const savedDragMode = store.get("dragMode", false);
    if (typeof savedDragMode === "boolean") moveToggle.checked = savedDragMode;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let viewportWidth = window.innerWidth;
    let viewportHeight = window.innerHeight;
    let targetX = -24;
    let targetY = -24;
    let currentX = -24;
    let currentY = -24;
    let rafId = 0;
    let dragMode = moveToggle.checked;
    let dragging = false;
    let dragPointer = null;
    let lastDragX = 0;
    let lastDragY = 0;
    let hasPointer = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let press = null;
    let peripheralZoom = false;

    const syncMoveLabel = () => {
        const title = dragMode
            ? "Mode drag: klik dan geser scene"
            : "Kamera mengikuti gerak mouse";
        moveLabel.title = title;
        moveToggle.setAttribute("aria-label", title);
    };

    const applyRotation = () => {
        plane.style.setProperty("--rotate-x", Math.round(currentX * 100) / 100);
        plane.style.setProperty("--rotate-y", Math.round(currentY * 100) / 100);
    };

    const tick = () => {
        rafId = 0;
        currentX += (targetX - currentX) * 0.05;
        currentY += (targetY - currentY) * 0.05;
        if (Math.abs(targetX - currentX) < 0.005 && Math.abs(targetY - currentY) < 0.005) {
            currentX = targetX;
            currentY = targetY;
        }
        applyRotation();
        if (currentX !== targetX || currentY !== targetY) {
            rafId = requestAnimationFrame(tick);
        }
    };

    const aimAt = (clientX, clientY) => {
        const x = (clientX / viewportWidth - 0.5) * 1.5;
        const y = (clientY / viewportHeight - 0.5) * -1.5;
        targetY = x * 45;
        targetX = -y * -24;
        if (!reduceMotion.matches && !rafId) {
            rafId = requestAnimationFrame(tick);
        }
    };

    const stopCamera = () => {
        targetX = currentX;
        targetY = currentY;
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        }
    };

    const dragScene = (clientX, clientY) => {
        const dx = clientX - lastDragX;
        const dy = clientY - lastDragY;
        lastDragX = clientX;
        lastDragY = clientY;
        targetY = Math.max(-67.5, Math.min(67.5, targetY + dx * 0.22));
        targetX = Math.max(-35, Math.min(35, targetX - dy * 0.22));
        if (!reduceMotion.matches && !rafId) {
            rafId = requestAnimationFrame(tick);
        }
    };

    const fitPeripheralZoom = () => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let left = Infinity;
        let top = Infinity;
        let right = -Infinity;
        let bottom = -Infinity;
        for (const selector of [".mousemat", ".keyboard", ".mouse"]) {
            const el = $(selector);
            if (!el) continue;
            const rect = el.getBoundingClientRect();
            if (!rect.width && !rect.height) continue;
            left = Math.min(left, rect.left);
            top = Math.min(top, rect.top);
            right = Math.max(right, rect.right);
            bottom = Math.max(bottom, rect.bottom);
        }
        if (!Number.isFinite(left)) return;
        const focusWidth = Math.max(right - left, 1);
        const focusHeight = Math.max(bottom - top, 1);
        const scale = Math.max(
            1.8,
            Math.min(6.5, (vw * 0.86) / focusWidth, (vh * 0.72) / focusHeight),
        );
        const focusX = (left + right) / 2;
        const focusY = (top + bottom) / 2;
        sceneWrapper.style.setProperty("--zoom-scale", Math.round(scale * 100) / 100);
        sceneWrapper.style.setProperty("--zoom-x", `${Math.round(vw / 2 - focusX)}px`);
        sceneWrapper.style.setProperty("--zoom-y", `${Math.round(vh / 2 - focusY)}px`);
    };

    const refreshPeripheralZoom = () => {
        if (!peripheralZoom) return;
        const previousTransition = sceneWrapper.style.transition;
        sceneWrapper.style.transition = "none";
        sceneWrapper.style.setProperty("--zoom-scale", 1);
        sceneWrapper.style.setProperty("--zoom-x", "0px");
        sceneWrapper.style.setProperty("--zoom-y", "0px");
        fitPeripheralZoom();
        void sceneWrapper.offsetWidth;
        sceneWrapper.style.transition = previousTransition;
    };

    const setPeripheralZoom = (on) => {
        if (peripheralZoom === on) return;
        peripheralZoom = on;
        if (on) {
            dragging = false;
            dragPointer = null;
            sceneWrapper.classList.remove("is-dragging");
            stopCamera();
            currentX = targetX = -24;
            currentY = targetY = -24;
            applyRotation();
            fitPeripheralZoom();
            sceneWrapper.classList.add("is-peripheral-zoom");
            return;
        }
        sceneWrapper.classList.remove("is-peripheral-zoom");
        sceneWrapper.style.removeProperty("--zoom-scale");
        sceneWrapper.style.removeProperty("--zoom-x");
        sceneWrapper.style.removeProperty("--zoom-y");
        if (!dragMode && !reduceMotion.matches && hasPointer) {
            aimAt(lastPointerX, lastPointerY);
        }
    };

    moveToggle.addEventListener("change", () => {
        dragMode = moveToggle.checked;
        dragging = false;
        dragPointer = null;
        sceneWrapper.classList.remove("is-dragging");
        syncMoveLabel();
        store.set("dragMode", dragMode);
        stopCamera();
        if (!dragMode && !reduceMotion.matches && hasPointer && !peripheralZoom) {
            aimAt(lastPointerX, lastPointerY);
        }
    });
    syncMoveLabel();

    const runSceneCommand = (name) => {
        setTerminal(true);
        choose(name);
    };

    const activateScene = (target) => {
        if (peripheralZoom) {
            setPeripheralZoom(false);
            return;
        }
        if (!(target instanceof Element)) return;
        if (target.closest(".keyboard__base") && sceneWrapper.contains(target)) {
            setPeripheralZoom(true);
            return;
        }
        const hit = target.closest(".monitor, .desk, .shelf");
        if (!hit || !sceneWrapper.contains(hit)) return;
        if (hit.classList.contains("monitor")) {
            runSceneCommand("play");
        } else if (hit.classList.contains("desk")) {
            runSceneCommand("projects");
        } else if (hit.classList.contains("shelf")) {
            runSceneCommand("skills");
        }
    };

    sceneWrapper.addEventListener("pointerdown", (event) => {
        if (event.button > 0) return;
        press = {
            target: event.target,
            pointerId: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            moved: false,
        };
        if (!dragMode || reduceMotion.matches || peripheralZoom) return;
        dragging = true;
        dragPointer = event.pointerId;
        lastDragX = event.clientX;
        lastDragY = event.clientY;
        sceneWrapper.classList.add("is-dragging");
        try {
            sceneWrapper.setPointerCapture(event.pointerId);
        } catch {}
        event.preventDefault();
    });

    const endDrag = (event) => {
        if (!dragging || event.pointerId !== dragPointer) return;
        dragging = false;
        dragPointer = null;
        sceneWrapper.classList.remove("is-dragging");
        try {
            if (sceneWrapper.hasPointerCapture(event.pointerId)) {
                sceneWrapper.releasePointerCapture(event.pointerId);
            }
        } catch {}
        stopCamera();
    };

    window.addEventListener("pointerup", (event) => {
        if (press && event.pointerId === press.pointerId) {
            const action = press.moved ? null : press.target;
            press = null;
            if (action) activateScene(action);
        }
        endDrag(event);
    });
    window.addEventListener("pointercancel", (event) => {
        if (press && event.pointerId === press.pointerId) press = null;
        endDrag(event);
    });

    window.addEventListener(
        "pointermove",
        (event) => {
            hasPointer = true;
            lastPointerX = event.clientX;
            lastPointerY = event.clientY;
            if (
                press &&
                event.pointerId === press.pointerId &&
                Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8
            ) {
                press.moved = true;
            }
            if (reduceMotion.matches || peripheralZoom) return;
            if (dragMode) {
                if (dragging && event.pointerId === dragPointer) {
                    dragScene(event.clientX, event.clientY);
                }
                return;
            }
            aimAt(event.clientX, event.clientY);
        },
        { passive: true },
    );

    window.addEventListener(
        "resize",
        () => {
            viewportWidth = window.innerWidth;
            viewportHeight = window.innerHeight;
            if (peripheralZoom) refreshPeripheralZoom();
        },
        { passive: true },
    );

    reduceMotion.addEventListener("change", () => {
        if (reduceMotion.matches) {
            stopCamera();
        } else if (!dragMode && hasPointer && !peripheralZoom) {
            aimAt(lastPointerX, lastPointerY);
        }
    });

    /* Terminal */
    const termWindow = $("#terminal");
    const bashContainer = $(".bash-container", termWindow);
    const terminal = $(".terminal", termWindow);
    const output = $(".terminal-output", termWindow);
    const input = $(".cmd", termWindow);
    const cmdMenu = $(".cmd-menu", termWindow);
    const outputLimit = 200;
    const menuLimit = 6;

    let history = store.get("history", []);
    if (!Array.isArray(history)) history = [];
    history = history.filter((item) => typeof item === "string" && item).slice(-100);
    let historyIndex = history.length;
    let draft = "";
    let menuItems = [];
    let menuMore;
    let setTerminal;
    let completionBase = "";
    let completionMatches = [];
    let completionIndex = 0;

    const scrollOutput = () => {
        output.scrollTop = output.scrollHeight;
    };

    const trimOutput = () => {
        while (output.childElementCount > outputLimit) {
            output.firstElementChild.remove();
        }
    };

    const print = (text = "", className = "") => {
        const line = document.createElement("div");
        line.className = className ? `line ${className}` : "line";
        line.textContent = text || "\u00a0";
        output.append(line);
        trimOutput();
        scrollOutput();
    };

    const printLine = (parts, className = "") => {
        const line = document.createElement("div");
        line.className = className ? `line ${className}` : "line";
        for (const part of parts) {
            line.append(part instanceof Node ? part : String(part));
        }
        output.append(line);
        trimOutput();
        scrollOutput();
    };

    const span = (text, className = "") => {
        const el = document.createElement("span");
        if (className) el.className = className;
        el.textContent = text;
        return el;
    };

    const link = (url, label = url) => {
        const anchor = document.createElement("a");
        anchor.className = "term-link";
        anchor.href = url;
        anchor.textContent = label;
        if (/^https?:/i.test(url)) {
            anchor.target = "_blank";
            anchor.rel = "noopener noreferrer";
        }
        return anchor;
    };

    const openUrl = (url) => {
        const anchor = link(url);
        if (!anchor.target) anchor.removeAttribute("target");
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
    };

    const URLS = {
        github: "https://github.com/seimpairiyun",
        email: "mailto:m.afizha96@gmail.com",
        instagram: "https://instagram.com/seimpairiyun",
        twitter: "https://twitter.com/seimpairiyun",
        site: "https://seimpairiyun.github.io/",
    };

    const OPEN_TARGETS = {
        github: URLS.github,
        email: URLS.email,
        mail: URLS.email,
        instagram: URLS.instagram,
        ig: URLS.instagram,
        twitter: URLS.twitter,
        x: URLS.twitter,
        site: URLS.site,
        portfolio: URLS.site,
    };

    const resolveOpenUrl = (input) => {
        const value = input.trim();
        if (!value) return null;
        const alias = OPEN_TARGETS[value.toLowerCase()];
        if (alias) return alias;
        let candidate = value;
        if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
            if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(candidate)) {
                candidate = `http://${candidate}`;
            } else if (/^[^\s/]+\.[^\s/]+/.test(candidate)) {
                candidate = `https://${candidate}`;
            } else {
                return null;
            }
        }
        try {
            const url = new URL(candidate);
            if (url.protocol !== "http:" && url.protocol !== "https:") return null;
            return url.href;
        } catch {
            return null;
        }
    };

    const PROJECTS = [
        {
            name: "portfolio",
            desc: "this 3D CSS room + terminal portfolio",
            url: "https://github.com/seimpairiyun/seimpairiyun.github.io",
        },
        {
            name: "github",
            desc: "code, experiments, and security notes",
            url: URLS.github,
        },
    ];

    const WELCOME = 'Welcome to afizh@root — type "help" to list commands.';
    const ABOUT = `Hello, I'm Afizha.
I like staring at a laptop screen, programming, and learning about web security.
My first language was Visual Basic, then PHP, JavaScript, SQL, and Python.
I work at a tax office and spend my spare time hunting bugs.`;
    const BOOT_TIME = Date.now();

    const parseToggle = (args, current) => {
        const arg = (args[0] || "").toLowerCase();
        if (!arg) return { ok: true, value: !current };
        if (arg === "on" || arg === "1" || arg === "true") return { ok: true, value: true };
        if (arg === "off" || arg === "0" || arg === "false") return { ok: true, value: false };
        return { ok: false };
    };

    const makePrompt = () => {
        const wrapper = document.createElement("span");
        wrapper.className = "prompt-prefix";
        const host = document.createElement("span");
        host.className = "prompt";
        host.textContent = "afizh@root";
        const path = document.createElement("span");
        path.className = "path";
        path.textContent = "~";
        const percent = document.createElement("span");
        percent.className = "prompt";
        percent.textContent = "%";
        wrapper.append(host, ":", path, percent);
        return wrapper;
    };

    const resetCompletion = () => {
        completionBase = "";
        completionMatches = [];
        completionIndex = 0;
    };

    const clearScreen = () => {
        output.replaceChildren();
        resetCompletion();
        updateMenu();
    };

    const help = () => {
        const fragment = document.createDocumentFragment();
        const heading = document.createElement("div");
        heading.className = "line";
        heading.textContent = "Supported commands:";
        fragment.append(heading);

        for (const [name, command] of Object.entries(commands)) {
            const row = document.createElement("div");
            row.className = "line";
            const button = document.createElement("button");
            button.type = "button";
            button.className = "cmd-link";
            button.dataset.cmd = name;
            button.textContent = name;
            row.append(button, ` — ${command.desc}`);
            fragment.append(row);
        }

        output.append(fragment);
        trimOutput();
        scrollOutput();
    };

    const commands = {
        help: {
            desc: "show the command menu",
            run: help,
        },
        about: {
            desc: "a short bio",
            run: () => print(ABOUT),
        },
        echo: {
            desc: "echo <text> — print text",
            needsArg: true,
            run: (args) => print(args.join(" ")),
        },
        dark: {
            desc: "dark [on|off] — toggle dark mode",
            run: (args) => {
                const parsed = parseToggle(args, darkToggle.checked);
                if (!parsed.ok) return print("usage: dark [on|off]", "line-error");
                darkToggle.checked = parsed.value;
                darkToggle.dispatchEvent(new Event("change"));
                print(`Dark mode ${parsed.value ? "on" : "off"}`);
            },
        },
        play: {
            desc: "play [on|off] — toggle the monitors",
            run: (args) => {
                const parsed = parseToggle(args, playToggle.checked);
                if (!parsed.ok) return print("usage: play [on|off]", "line-error");
                setPlay(parsed.value);
                print(`Screens ${parsed.value ? "on" : "off"}`);
            },
        },
        projects: {
            desc: "list selected projects",
            run: () => {
                print("Selected projects:");
                for (const project of PROJECTS) {
                    printLine(["  - ", link(project.url, project.name), ` — ${project.desc}`]);
                }
            },
        },
        skills: {
            desc: "languages and stack",
            run: () => {
                print(`Languages : PHP, JavaScript, SQL, Python, Go, Rust, Qt
Stack     : HTML, CSS, JavaScript, Linux, Git
Focus     : web security & bug hunting`);
            },
        },
        contact: {
            desc: "email and social links",
            run: () => {
                print("Contact:");
                printLine(["  email     ", link(URLS.email, "m.afizha96@gmail.com")]);
                printLine(["  github    ", link(URLS.github, "github.com/seimpairiyun")]);
                printLine(["  instagram ", link(URLS.instagram, "instagram.com/seimpairiyun")]);
                printLine(["  twitter   ", link(URLS.twitter, "twitter.com/seimpairiyun")]);
            },
        },
        whoami: {
            desc: "print the current user",
            run: () => print("root"),
        },
        neofetch: {
            desc: "system and profile info",
            run: () => {
                const seconds = Math.max(0, Math.floor((Date.now() - BOOT_TIME) / 1000));
                const hours = Math.floor(seconds / 3600);
                const minutes = Math.floor((seconds % 3600) / 60);
                const uptime = hours
                    ? `${hours}h ${minutes}m`
                    : minutes
                      ? `${minutes}m ${seconds % 60}s`
                      : `${seconds}s`;
                const rows = [
                    ["OS", "Web (vanilla JS)"],
                    ["Host", location.hostname || "local"],
                    ["Kernel", "Browser engine"],
                    ["Uptime", uptime],
                    ["Shell", "zsh (browser)"],
                    ["Resolution", `${window.innerWidth}x${window.innerHeight}`],
                    ["DE", "CSS 3D Room"],
                    ["Terminal", "afizh-term"],
                    ["Theme", darkToggle.checked ? "Dark" : "Light"],
                    [
                        "CPU",
                        navigator.hardwareConcurrency
                            ? `JavaScript (${navigator.hardwareConcurrency} threads)`
                            : "JavaScript",
                    ],
                ];
                const logo = [
                    "    /\\      ",
                    "   /  \\     ",
                    "  /\\   \\    ",
                    " /      \\   ",
                    "/   ,,   \\  ",
                    "   |  |  -\\ ",
                    "_-''    ''-_\\",
                ];
                const total = Math.max(logo.length, rows.length + 2);
                for (let i = 0; i < total; i++) {
                    const art = (logo[i] || "").padEnd(14, " ");
                    if (i === 0) {
                        printLine([span(art, "term-ascii"), span("afizh@root", "term-accent")]);
                    } else if (i === 1) {
                        printLine([span(art, "term-ascii"), span("-----------", "term-muted")]);
                    } else if (rows[i - 2]) {
                        const [key, value] = rows[i - 2];
                        printLine([
                            span(art, "term-ascii"),
                            span(key.padEnd(11), "term-key"),
                            ": ",
                            value,
                        ]);
                    } else {
                        printLine([span(art, "term-ascii")]);
                    }
                }
            },
        },
        open: {
            desc: "open <url> [h|v] — load a live site on a monitor",
            needsArg: true,
            run: (args) => {
                const target = (args[0] || "").trim();
                if (!target) return print("usage: open <url> [h|v]", "line-error");
                const resolved = resolveOpenUrl(target);
                if (!resolved) return print("usage: open <url> [h|v]", "line-error");
                if (resolved.startsWith("mailto:")) {
                    openUrl(resolved);
                    print(`Opening ${resolved}...`);
                    return;
                }
                const slot = (args[1] || "h").toLowerCase();
                const vertical = ["v", "vert", "vertical", "portrait"].includes(slot);
                const horizontal = ["h", "hor", "horizontal", "landscape"].includes(slot);
                if (!vertical && !horizontal) return print("usage: open <url> [h|v]", "line-error");
                const frame = vertical ? monitorV : monitorH;
                frame.src = resolved;
                print(`Loading ${resolved} on ${vertical ? "vertical" : "horizontal"} monitor...`);
            },
        },
        clear: {
            desc: "clear the terminal",
            run: clearScreen,
        },
        exit: {
            desc: "close the terminal",
            run: () => setTerminal(false),
        },
    };

    const appendEcho = (raw) => {
        const row = document.createElement("div");
        row.className = "line";
        row.append(makePrompt(), " ", raw);
        output.append(row);
        trimOutput();
        scrollOutput();
    };

    const runInput = () => {
        const raw = input.value.trim();
        if (raw) {
            appendEcho(raw);
            if (history[history.length - 1] !== raw) {
                history.push(raw);
                if (history.length > 100) history.shift();
                store.set("history", history);
            }
            historyIndex = history.length;
            draft = "";
            resetCompletion();

            const parts = raw.split(/\s+/);
            const rawName = parts.shift().toLowerCase();
            if (rawName === "rm") {
                print("rm: permission denied — this portfolio is read-only", "line-error");
            } else {
                const name = rawName === "ls" ? "projects" : rawName === "cls" ? "clear" : rawName;
                const command = commands[name];
                if (command) {
                    command.run(parts);
                } else {
                    print(`command "${name}" not recognized`, "line-error");
                }
            }
        }

        input.value = "";
        scrollOutput();
        updateMenu();
        if (!termWindow.classList.contains("hide")) {
            input.focus({ preventScroll: true });
        }
    };

    const choose = (name) => {
        const command = commands[name];
        if (!command) return;
        if (command.needsArg) {
            input.value = `${name} `;
            resetCompletion();
            input.focus({ preventScroll: true });
            updateMenu();
            return;
        }
        input.value = name;
        runInput();
    };

    const navigateHistory = (direction) => {
        if (!history.length) return;
        resetCompletion();
        if (historyIndex === history.length) draft = input.value;
        const next = Math.min(history.length, Math.max(0, historyIndex + direction));
        historyIndex = next;
        input.value = historyIndex === history.length ? draft : history[historyIndex];
        updateMenu();
    };

    const completeInput = () => {
        const value = input.value;
        if (!value || /\s/.test(value)) return;
        const query = value.toLowerCase();

        if (
            completionBase &&
            completionMatches.length > 1 &&
            query.startsWith(completionBase) &&
            completionMatches.includes(value)
        ) {
            completionIndex = (completionIndex + 1) % completionMatches.length;
            input.value = completionMatches[completionIndex];
            updateMenu();
            return;
        }

        const matches = Object.keys(commands).filter((name) => name.startsWith(query));
        if (!matches.length) return;

        if (matches.length === 1) {
            input.value = matches[0];
            resetCompletion();
            updateMenu();
            return;
        }

        let common = matches[0];
        for (const name of matches.slice(1)) {
            let i = 0;
            while (i < common.length && common[i] === name[i]) i++;
            common = common.slice(0, i);
        }

        if (common.length > query.length) {
            input.value = common;
            resetCompletion();
        } else {
            completionBase = query;
            completionMatches = matches;
            completionIndex = 0;
            input.value = matches[0];
        }
        updateMenu();
    };

    const updateMenu = () => {
        const active = document.activeElement;
        const query = input.value.toLowerCase();
        const show = (active === input || cmdMenu.contains(active)) && query.length > 0 && !/\s/.test(query);
        let matchCount = 0;
        let visibleCount = 0;

        for (const item of menuItems) {
            const match = show && item.name.startsWith(query);
            if (match) matchCount++;
            const visible = match && matchCount <= menuLimit;
            item.el.hidden = !visible;
            if (visible) visibleCount++;
        }

        const hasMore = show && matchCount > menuLimit;
        if (menuMore) {
            menuMore.hidden = !hasMore;
            if (hasMore) menuMore.textContent = `+${matchCount - menuLimit} more…`;
        }

        const isOpen = show && visibleCount > 0;
        cmdMenu.classList.toggle("show", isOpen);
        input.setAttribute("aria-expanded", String(isOpen));
    };

    setTerminal = (open) => {
        cmdToggle.checked = open;
        cmdLabel.title = open ? "Tutup Terminal" : "Buka Terminal";
        cmdToggle.setAttribute("aria-label", open ? "Tutup terminal" : "Buka terminal");
        termWindow.classList.toggle("hide", !open);
        if (open) {
            termWindow.classList.remove("minimized");
            requestAnimationFrame(() => {
                if (termWindow.classList.contains("hide")) return;
                input.focus({ preventScroll: true });
                updateMenu();
                scrollOutput();
            });
        } else {
            termWindow.classList.remove("minimized", "maximized");
            cmdMenu.classList.remove("show");
            input.setAttribute("aria-expanded", "false");
            input.blur();
        }
    };

    const setMinimized = (minimized) => {
        if (minimized) {
            const rect = bashContainer.getBoundingClientRect();
            const target = cmdLabel.getBoundingClientRect();
            const dx = Math.round(
                target.left + target.width / 2 - (rect.left + rect.width / 2),
            );
            const dy = Math.round(target.top + target.height / 2 - (rect.top + rect.height / 2));
            termWindow.style.setProperty("--min-x", `${dx}px`);
            termWindow.style.setProperty("--min-y", `${dy}px`);
            termWindow.style.setProperty("--min-scale", String(Math.min(0.12, target.width / rect.width)));
            termWindow.classList.add("minimized");
            cmdMenu.classList.remove("show");
            input.setAttribute("aria-expanded", "false");
            input.blur();
            cmdLabel.title = "Pulihkan Terminal";
            cmdToggle.setAttribute("aria-label", "Pulihkan terminal");
        } else {
            termWindow.classList.remove("minimized");
            cmdLabel.title = "Tutup Terminal";
            cmdToggle.setAttribute("aria-label", "Tutup terminal");
            input.focus({ preventScroll: true });
        }
    };

    cmdToggle.addEventListener("change", () => {
        if (termWindow.classList.contains("minimized")) {
            if (!cmdToggle.checked) {
                cmdToggle.checked = true;
                setMinimized(false);
            }
            return;
        }
        setTerminal(cmdToggle.checked);
    });

    $(".close", termWindow).addEventListener("click", () => setTerminal(false));
    $(".minimize", termWindow).addEventListener("click", () => {
        setMinimized(!termWindow.classList.contains("minimized"));
    });
    $(".maximize", termWindow).addEventListener("click", () => {
        termWindow.classList.toggle("maximized");
        input.focus({ preventScroll: true });
    });

    terminal.addEventListener("click", (event) => {
        if (!event.target.closest("button, a")) input.focus({ preventScroll: true });
    });

    output.addEventListener("click", (event) => {
        const button = event.target.closest(".cmd-link");
        if (button && button.dataset.cmd) choose(button.dataset.cmd);
    });

    cmdMenu.addEventListener("mousedown", (event) => event.preventDefault());
    cmdMenu.addEventListener("click", (event) => {
        const button = event.target.closest(".cmd-menu-item");
        if (button && button.dataset.cmd) choose(button.dataset.cmd);
    });

    for (const [name, command] of Object.entries(commands)) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "cmd-menu-item";
        button.dataset.cmd = name;
        button.tabIndex = -1;
        const title = document.createElement("strong");
        title.textContent = name;
        const description = document.createElement("span");
        description.textContent = command.desc;
        button.append(title, description);
        cmdMenu.append(button);
        menuItems.push({ name, el: button });
    }

    menuMore = document.createElement("div");
    menuMore.className = "cmd-menu-more";
    menuMore.hidden = true;
    cmdMenu.append(menuMore);

    input.addEventListener("input", () => {
        resetCompletion();
        updateMenu();
    });
    input.addEventListener("focus", updateMenu);
    input.addEventListener("focusout", (event) => {
        if (event.relatedTarget && cmdMenu.contains(event.relatedTarget)) return;
        requestAnimationFrame(updateMenu);
    });

    input.addEventListener("keydown", (event) => {
        if (event.ctrlKey && !event.altKey && !event.metaKey && event.key.toLowerCase() === "l") {
            event.preventDefault();
            input.value = "";
            clearScreen();
            return;
        }
        if (event.ctrlKey && !event.altKey && !event.metaKey && event.key.toLowerCase() === "c") {
            const selected = input.value.slice(input.selectionStart, input.selectionEnd);
            if (selected) return;
            event.preventDefault();
            if (input.value) appendEcho(input.value);
            print("^C");
            input.value = "";
            resetCompletion();
            updateMenu();
            scrollOutput();
            return;
        }
        if (event.key === "Enter") {
            event.preventDefault();
            runInput();
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            navigateHistory(-1);
        } else if (event.key === "ArrowDown") {
            event.preventDefault();
            navigateHistory(1);
        } else if (event.key === "Tab") {
            event.preventDefault();
            completeInput();
        }
    });

    window.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            if (!termWindow.classList.contains("hide")) {
                setTerminal(false);
            } else if (peripheralZoom) {
                setPeripheralZoom(false);
            }
        } else if (event.ctrlKey && event.code === "Backquote") {
            event.preventDefault();
            setTerminal(termWindow.classList.contains("hide"));
        }
    });

    print(`Last login: ${new Date().toLocaleString()} on ttys001`, "line-muted");
    print(WELCOME, "line-muted");
})();
