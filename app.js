/* Kazide · interações (vanilla, sem build) */

/* ===== Configuração: edite só aqui ===== */
// Comando copiado pelos botões. Sintaxe documentada do MTA: "connect IP PORTA" (com espaço).
// O dono do servidor ainda precisa confirmar.
const CONNECT = "connect 185.115.161.171 22003";
// true quando estiver em live: o botão do TikTok no hero vira o aviso "Ao vivo agora".
const AO_VIVO = false;
// Link da CJ Store (comunidade no Discord). O botão "Entrar na CJ Store" usa este endereço.
const LOJA_URL = "https://discord.gg/3efXXY32Xk";
// Comando do servidor da CJ Store (ex.: "connect 1.2.3.4 22003"). Vazio = o botão fica escondido.
const IP_CJ = "";
// Servidor CJ Táticos: um link (https://... ou mtasa://...) ou um comando "connect IP PORTA".
// Vazio = o botão fica escondido.
const CJ_TATICOS = "";
/* ====================================== */

(function () {
  "use strict";
  window.__kz = true; // avisa o <head> que o script carregou (senão ele mostra tudo aos 3 s)

  const doc = document.documentElement;
  // matchMedia pode faltar em webviews antigos: sem ele, nada de JS funcionaria
  const mm = (q) => (window.matchMedia ? window.matchMedia(q) : { matches: false });
  const reduz = mm("(prefers-reduced-motion: reduce)");
  const temIO = "IntersectionObserver" in window;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const EASE = "cubic-bezier(.22, .9, .24, 1)"; // a mesma curva para todas as entradas
  const mover = doc.classList.contains("anim") && !reduz.matches;

  /* ---------- movimento: ajudantes independentes da taxa de quadros ---------- */
  // segundos desde o quadro anterior (limitado: aba que volta do fundo não dá salto)
  const delta = (t, antes) => (antes ? Math.min(0.05, Math.max(0.001, (t - antes) / 1000)) : 1 / 60);
  const parcela = (taxa, dt) => 1 - Math.exp(-taxa * dt);
  // mola { x, v } até o alvo, em passos curtos para ficar estável
  const mola = (o, alvo, k, c, dt) => {
    const n = Math.ceil(dt / 0.006), h = dt / n;
    for (let i = 0; i < n; i++) { o.v += ((alvo - o.x) * k - o.v * c) * h; o.x += o.v * h; }
  };
  // curva em S com partida e chegada sem arranque
  const curvaS = (v) => v * v * v * (v * (v * 6 - 15) + 10);
  // curva do túnel: já anda no primeiro gesto (sem zona morta) e freia macio no fim
  const curvaViva = (v) => 0.4 * v * (2 - v) + 0.6 * v * v * (3 - 2 * v);

  /* ---------- dados a partir das constantes ---------- */
  const [, host, porta] = CONNECT.trim().split(/\s+/);
  // textos copiados por chave (data-copiar="academy" | "cj" | "taticos")
  const taticosLink = /^(https?:|mtasa:)/i.test(CJ_TATICOS.trim());
  const COMANDOS = {
    academy: CONNECT.trim(),
    cj: IP_CJ.trim(),
    taticos: taticosLink ? "" : CJ_TATICOS.trim(),
  };
  $$("[data-cmd]").forEach((el) => { el.textContent = COMANDOS[el.dataset.cmd] || ""; });
  // botões opcionais: só aparecem com o valor preenchido
  $$('[data-so-com="cj"]').forEach((el) => { el.hidden = !COMANDOS.cj; });
  $$('[data-so-com="taticos"]').forEach((el) => { el.hidden = !CJ_TATICOS.trim(); });
  if (CJ_TATICOS.trim()) {
    const l = $("[data-taticos-link]");
    const c = $("[data-taticos-copiar]");
    if (taticosLink && l) { l.href = CJ_TATICOS.trim(); l.hidden = false; }
    else if (c) c.hidden = false;
  }
  if (host && porta) $$("[data-mtasa]").forEach((el) => { el.href = `mtasa://${host}:${porta}`; });
  $$("[data-ano]").forEach((el) => { el.textContent = String(new Date().getFullYear()); });

  if (AO_VIVO) {
    $$("[data-ao-vivo]").forEach((el) => { el.hidden = false; });
    const tk = $("[data-tiktok]");
    if (tk) {
      const r = $(".btn-rotulo", tk);
      if (r) r.textContent = "Ao vivo agora no TikTok";
    }
  }

  if (LOJA_URL) $$("[data-loja]").forEach((a) => { a.href = LOJA_URL; });

  /* ---------- toast (uma região role=status, um anúncio por cópia) ---------- */
  const toast = $("#toast");
  let toastTimer = 0;
  let toastEntra = 0;
  function avisar(msg, ms = 3600) {
    if (!toast) return;
    clearTimeout(toastTimer);
    clearTimeout(toastEntra); // dois cliques rápidos não podem gerar dois anúncios nem fechar cedo
    toast.classList.remove("mostra");
    toast.textContent = "";
    // pequeno intervalo para o leitor de tela anunciar de novo mesmo com o mesmo texto
    toastEntra = setTimeout(() => {
      toast.textContent = msg;
      requestAnimationFrame(() => toast.classList.add("mostra"));
      toastTimer = setTimeout(() => {
        toast.classList.remove("mostra");
        setTimeout(() => { if (!toast.classList.contains("mostra")) toast.textContent = ""; }, 500);
      }, ms);
    }, 60);
  }

  /* ---------- copiar ---------- */
  async function copiarTexto(texto) {
    if (navigator.clipboard && window.isSecureContext) {
      try { await navigator.clipboard.writeText(texto); return true; } catch (e) { /* tenta o fallback */ }
    }
    const antes = document.activeElement;
    try {
      const ta = document.createElement("textarea");
      ta.value = texto;
      ta.setAttribute("readonly", "");
      ta.setAttribute("aria-hidden", "true");
      ta.tabIndex = -1;
      // 16px evita o zoom automático do iOS ao focar o campo
      ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, texto.length);
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) {
      return false;
    } finally {
      // devolve o foco ao botão (teclado e leitor de tela não se perdem no body)
      if (antes && antes.focus && document.activeElement !== antes) {
        try { antes.focus({ preventScroll: true }); } catch (e) { /* ignora */ }
      }
    }
  }

  function selecionarManual(botao, chave) {
    const code = $("[data-cmd]", botao) || $(`#console [data-cmd="${chave}"]`) || $("#console [data-cmd]");
    if (!code) return;
    code.scrollIntoView({ block: "center", behavior: reduz.matches ? "auto" : "smooth" });
    const sel = getSelection();
    const r = document.createRange();
    r.selectNodeContents(code);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  $$("[data-copiar]").forEach((botao) => {
    const rotulo = $(".btn-rotulo", botao);
    const original = rotulo ? rotulo.textContent : "";
    let volta = 0;
    const chave = botao.dataset.copiar || "academy";
    botao.addEventListener("click", async () => {
      const texto = COMANDOS[chave] || COMANDOS.academy;
      const ok = await copiarTexto(texto);
      if (ok) {
        clearTimeout(volta);
        botao.classList.add("copiado");
        if (window.KZCena) KZCena.apertar(); // a tecla F8 afunda e a onda atravessa a escultura
        if (rotulo) rotulo.textContent = "Copiado";
        volta = setTimeout(() => {
          botao.classList.remove("copiado");
          if (rotulo) rotulo.textContent = original;
        }, 2200);
        avisar("Comando copiado. No MTA, aperte F8, cole e dê Enter.");
      } else {
        selecionarManual(botao, chave);
        avisar("Não deu para copiar automático. O comando ficou selecionado: segure em cima dele e copie.", 6000);
      }
    });
  });

  /* ---------- topo: fundo depois de rolar ---------- */
  const topo = $(".topo");
  if (topo) {
    let pedido = 0;
    const marcar = () => { pedido = 0; topo.classList.toggle("rolado", scrollY > 24); };
    addEventListener("scroll", () => { if (!pedido) pedido = requestAnimationFrame(marcar); }, { passive: true });
    marcar();
  }

  /* ---------- decodificação: só no comando do console, uma vez ----------
     O texto final fica num span só para leitor de tela; o embaralhado é aria-hidden. */
  const GLIFOS = "ABCDEFGHKMNRSTUXZ0123456789#/*+";
  function embaralhar(el, atraso) {
    const final = el.textContent;
    if (!final.trim()) return;
    const sr = document.createElement("span");
    sr.className = "sr-only";
    sr.textContent = final;
    const vivo = document.createElement("span");
    vivo.setAttribute("aria-hidden", "true");
    el.textContent = "";
    el.append(sr, vivo);
    const dur = 700 + final.length * 20;
    let t0 = 0;
    const tique = (t) => {
      if (!t0) t0 = t + atraso;
      const p = Math.max(0, (t - t0) / dur);
      const fixos = Math.floor(p * final.length);
      let s = "";
      for (let i = 0; i < final.length; i++) {
        const c = final[i];
        s += i < fixos || c === " " || c === "." ? c : GLIFOS[(Math.random() * GLIFOS.length) | 0];
      }
      vivo.textContent = s;
      if (p < 1) requestAnimationFrame(tique);
      else el.textContent = final;
    };
    requestAnimationFrame(tique);
  }

  /* ---------- cenas: entrada em ordem de leitura ----------
     rótulo -> título (linha a linha, sobe de dentro da máscara) -> texto -> ações -> arte
     (clip-path abre de baixo para cima e a imagem assenta de 1.05 para 1).
     Os estados ocultos só existem com html.rv; ao revelar, a cena ganha .in e cada
     elemento anima com WAAPI, fill "backwards": terminada a animação nada fica preso. */
  const KF = {
    sobe: [{ opacity: 0, transform: "translate3d(0, 16px, 0)" }, { opacity: 1, transform: "none" }],
    linha: [{ transform: "translate3d(0, 110%, 0)" }, { transform: "none" }],
    // cartões chegam do fundo (eixo Z) enquanto a máscara abre de baixo para cima
    arte: [
      { opacity: 1, clipPath: "inset(100% 0% 0% 0%)", transform: "perspective(1200px) translateZ(-110px) rotateX(9deg)" },
      { opacity: 1, clipPath: "inset(0% 0% 0% 0%)", transform: "none" },
    ],
    // links: viram e sobem em 3D, um depois do outro
    vira: [
      { opacity: 0, transform: "translate3d(0, 14px, -40px) rotateX(-16deg)" },
      { opacity: 1, transform: "none" },
    ],
    arteImg: [{ transform: "scale(1.05)" }, { transform: "none" }],
  };
  const podeAnimar = mover && doc.classList.contains("rv") && temIO && "animate" in Element.prototype;

  function revelar(cena, base) {
    const rotulos = $$(".rotulo.rv, .cena-meta.rv, .rv-cedo", cena);
    const linhas = $$(".ln > *", cena);
    const corpo = $$(".rv", cena).filter((el) => !rotulos.includes(el) && !el.hidden);
    const artes = $$(".arte", cena).filter((el) => !el.closest(".rv")); // capas dentro de .rv entram com o item
    cena.classList.add("in");
    let t = base;
    const inicio = cena.classList.contains("hero"); // os links do início entram logo
    rotulos.forEach((el, i) => el.animate(KF.sobe, { duration: 850, delay: t + i * 60, easing: EASE, fill: "backwards" }));
    if (rotulos.length) t += 140;
    linhas.forEach((el, i) => el.animate(KF.linha, { duration: 900, delay: t + i * 70, easing: EASE, fill: "backwards" }));
    if (linhas.length) t += 120 + linhas.length * 40;
    corpo.forEach((el, i) => {
      const d = t + i * (el.classList.contains("rv-3d") ? (inicio ? 45 : 65) : 70);
      if (el.classList.contains("rv-3d")) {
        el.style.transformOrigin = "50% 0";
        el.animate(KF.vira, { duration: inicio ? 800 : 900, delay: d, easing: EASE, fill: "backwards" });
      } else {
        el.animate(KF.sobe, { duration: 850, delay: d, easing: EASE, fill: "backwards" });
      }
      $$("[data-scramble]", el).forEach((s) => embaralhar(s, d + 200));
    });
    if (corpo.length) t += 80 + Math.min(corpo.length, 4) * 30;
    artes.forEach((el, i) => {
      const d = t + i * 120;
      el.animate(KF.arte, { duration: 900, delay: d, easing: EASE, fill: "backwards" });
      const img = $("img", el);
      if (img) img.animate(KF.arteImg, { duration: 1000, delay: d, easing: EASE, fill: "backwards" });
    });
  }

  if (podeAnimar) {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      revelar(e.target, e.target.classList.contains("hero") ? 0 : 60);
    }), { rootMargin: "0px 0px -14% 0px" });
    $$("[data-cena]").forEach((c) => io.observe(c));
  } else {
    // sem movimento: o comando aparece direto, sem embaralhar
    doc.classList.remove("rv");
  }

  /* ---------- desktop com mouse: ponto de cursor + botões magnéticos (nunca no toque) ---------- */
  if (mover && mm("(hover: hover) and (pointer: fine)").matches) {
    const cursor = document.createElement("div");
    cursor.className = "cursor";
    cursor.setAttribute("aria-hidden", "true");
    cursor.appendChild(document.createElement("i"));
    document.body.appendChild(cursor);
    // posição e tamanho são molas; a velocidade estica a bolinha na direção do movimento
    const mx = { x: 0, v: 0 }, my = { x: 0, v: 0 }, tam = { x: 0.18, v: 0 };
    let cx = 0, cy = 0, sobre = false, aperta = false, estica = 0, ang = 0, rq = 0, antes = 0;
    const anda = (t) => {
      const dt = delta(t, antes);
      antes = t;
      mola(mx, cx, 850, 54, dt);
      mola(my, cy, 850, 54, dt);
      const alvoT = (sobre ? 1 : 0.18) * (aperta ? 0.72 : 1);
      mola(tam, alvoT, 210, 25, dt);
      const vel = Math.hypot(mx.v, my.v);
      if (vel > 40) ang = Math.atan2(my.v, mx.v);
      // grande sobre um link ela estica menos
      const alvoE = Math.min(vel / 3800, 0.42) * (sobre ? 0.35 : 1);
      estica += (alvoE - estica) * parcela(14, dt);
      const s = Math.max(0.05, tam.x);
      cursor.style.transform = `translate3d(${mx.x.toFixed(2)}px, ${my.x.toFixed(2)}px, 0) rotate(${ang.toFixed(3)}rad) scale(${(s * (1 + estica)).toFixed(4)}, ${(s / (1 + estica * 0.8)).toFixed(4)})`;
      const quieto = Math.abs(cx - mx.x) + Math.abs(cy - my.x) < 0.05 && vel < 2 && estica < 0.002
        && Math.abs(alvoT - tam.x) < 0.001 && Math.abs(tam.v) < 0.01;
      if (quieto) antes = 0;
      rq = quieto ? 0 : requestAnimationFrame(anda);
    };
    const pedirC = () => { if (!rq) rq = requestAnimationFrame(anda); };
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || reduz.matches) return;
      cx = e.clientX;
      cy = e.clientY;
      if (!doc.classList.contains("com-cursor")) {
        mx.x = cx; my.x = cy; mx.v = my.v = estica = 0;
        doc.classList.add("com-cursor");
      }
      sobre = !!(e.target.closest && e.target.closest("a, button"));
      pedirC();
    }, { passive: true });
    addEventListener("pointerdown", () => { aperta = true; pedirC(); }, { passive: true });
    ["pointerup", "pointercancel"].forEach((n) => addEventListener(n, () => { aperta = false; pedirC(); }, { passive: true }));
    document.addEventListener("mouseleave", () => doc.classList.remove("com-cursor"));

    // botões magnéticos: cada um é puxado por uma mola e volta com um balanço curto
    $$("[data-magnetico], .console-btn").forEach((b) => {
      const forca = b.classList.contains("console-btn") ? 3 : 9;
      const x = { x: 0, v: 0 }, y = { x: 0, v: 0 };
      let ax = 0, ay = 0, rb = 0, tb = 0;
      const puxa = (t) => {
        const dt = delta(t, tb);
        tb = t;
        mola(x, ax, 150, 17, dt);
        mola(y, ay, 150, 17, dt);
        const fim = Math.abs(ax - x.x) + Math.abs(ay - y.x) < 0.03 && Math.abs(x.v) + Math.abs(y.v) < 0.5;
        b.style.translate = fim && !ax && !ay ? "" : `${x.x.toFixed(2)}px ${y.x.toFixed(2)}px`;
        if (fim) tb = 0;
        rb = fim ? 0 : requestAnimationFrame(puxa);
      };
      const pedirB = () => { if (!rb) rb = requestAnimationFrame(puxa); };
      b.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse" || reduz.matches) return;
        const r = b.getBoundingClientRect();
        // desconta o próprio deslocamento: sem isso o botão persegue a si mesmo e treme
        ax = ((e.clientX - r.left + x.x) / r.width - 0.5) * 2 * forca;
        ay = ((e.clientY - r.top + y.x) / r.height - 0.5) * 2 * forca * 0.7;
        pedirB();
      });
      b.addEventListener("pointerleave", () => { ax = ay = 0; pedirB(); });
    });
  }

  /* ---------- 3D: inclinação pelo ponteiro (desktop) ----------
     Cada [data-tilt] recebe --rx/--ry (graus) suavizados. No celular, quem inclina é a cena 3D. */
  if (mover) {
    const fino = mm("(hover: hover) and (pointer: fine)").matches;
    const alvos = [];
    const novo = (el, max) => {
      const o = { el, max, ax: 0, ay: 0, x: 0, y: 0 };
      alvos.push(o);
      return o;
    };
    let rq = 0, antes = 0;
    const passo = (t) => {
      rq = 0;
      const f = parcela(5, delta(t, antes));
      antes = t;
      let mexe = false;
      alvos.forEach((o) => {
        o.x += (o.ax - o.x) * f;
        o.y += (o.ay - o.y) * f;
        if (Math.abs(o.ax - o.x) > 0.01 || Math.abs(o.ay - o.y) > 0.01) mexe = true;
        o.el.style.setProperty("--rx", `${(-o.y * o.max).toFixed(2)}deg`);
        o.el.style.setProperty("--ry", `${(o.x * o.max).toFixed(2)}deg`);
      });
      if (mexe) rq = requestAnimationFrame(passo);
      else antes = 0;
    };
    const pedirTilt = () => { if (!rq) rq = requestAnimationFrame(passo); };

    if (fino) {
      $$("[data-tilt]").forEach((el) => {
        const o = novo(el, 6);
        const zona = el.parentElement || el;
        zona.addEventListener("pointermove", (e) => {
          if (e.pointerType !== "mouse") return;
          const r = zona.getBoundingClientRect();
          o.ax = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
          o.ay = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
          pedirTilt();
        }, { passive: true });
        zona.addEventListener("pointerleave", () => { o.ax = 0; o.ay = 0; pedirTilt(); });
      });
    }
  }


  /* ---------- túnel do início ----------
     .hero é mais alto que a tela e .hero-pin fica preso; o progresso p (0..1) da rolagem
     move cada botão para o fundo em Z (o último sai primeiro) enquanto as letras de KAZIDE
     abrem e passam pela câmera. O mascote decola e se desfaz no mesmo intervalo (cena.js).
     Só transform e opacity. Se o início não couber na tela, o túnel fica desligado. */
  const heroT = $(".hero");
  const colT = $(".hero-col");
  if (mover && heroT && colT) {
    const letras = $$(".letras > i", colT);
    const reserva = $(".reserva", colT);
    const extras = [$(".hero-handle", colT), $(".pilula", colT), $(".hero-role", colT)].filter(Boolean);
    const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
    let lis = [], atual = -1, rq = 0, antes = 0, ligado = false;

    const limpar = (el) => { el.style.transform = el.style.opacity = el.style.willChange = ""; };
    const montar = () => {
      lis = $$(".links > li", colT).filter((li) => !li.hidden);
      doc.classList.remove("tunel");
      ligado = colT.offsetHeight + $(".topo").offsetHeight * 0.5 <= innerHeight;
      doc.classList.toggle("tunel", ligado);
      [...lis, ...letras, ...extras].forEach(limpar);
      atual = -1;
      pedirT();
    };
    const aplicar = (p) => {
      const n = lis.length;
      lis.forEach((el, i) => {
        const q = cl((p - (n - 1 - i) * 0.03) / 0.62);
        if (!q) return limpar(el);
        // o recuo começa no primeiro gesto, mas devagar: com pouca rolagem os botões seguem separados e tocáveis
        const e = curvaViva(q) * (0.35 + 0.65 * q), lado = i % 2 ? 1 : -1;
        el.style.willChange = "transform, opacity";
        el.style.transform = `translate3d(${(lado * 60 * e).toFixed(1)}px, ${(-90 * e * e).toFixed(1)}px, ${(-760 * e).toFixed(1)}px) rotateX(${(26 * e).toFixed(2)}deg) rotateY(${(lado * 12 * e).toFixed(2)}deg)`;
        el.style.opacity = (1 - curvaS(cl((q - 0.28) / 0.5))).toFixed(3);
      });
      letras.forEach((el, i) => {
        const q = cl((p - (Math.abs(i - 2.5) - 0.5) * 0.02) / 0.6);
        if (!q) return limpar(el);
        const e = curvaViva(q), k = i - 2.5;
        el.style.willChange = "transform, opacity";
        el.style.transform = `translate3d(${(k * 34 * e).toFixed(1)}px, ${(-70 * e).toFixed(1)}px, ${(620 * e).toFixed(1)}px) rotateY(${(k * -16 * e).toFixed(2)}deg) rotateZ(${(k * 3 * e).toFixed(2)}deg)`;
        el.style.opacity = (1 - curvaS(cl((q - 0.45) / 0.45))).toFixed(3);
      });
      extras.forEach((el) => {
        const q = cl(p / 0.22);
        if (!q) return limpar(el);
        el.style.opacity = (1 - q).toFixed(3);
      });
      // sem WebGL não há escultura para se desfazer: o logo some antes de a próxima seção chegar
      if (reserva && doc.classList.contains("sem-gl")) {
        const q = cl((p - 0.3) / 0.25);
        reserva.style.opacity = q ? (1 - curvaS(q)).toFixed(3) : "";
      }
      colT.classList.toggle("longe", p > 0.45);
    };
    const quadro = (t) => {
      rq = 0;
      if (!ligado) return;
      const dt = delta(t, antes);
      antes = t;
      const r = heroT.getBoundingClientRect();
      const alvo = cl(-r.top / Math.max(1, r.height - innerHeight));
      atual = atual < 0 ? alvo : atual + (alvo - atual) * parcela(14, dt);
      if (Math.abs(alvo - atual) < 0.0005) atual = alvo;
      aplicar(atual);
      if (atual !== alvo) rq = requestAnimationFrame(quadro);
      else antes = 0;
    };
    const pedirT = () => { if (!rq) rq = requestAnimationFrame(quadro); };
    let larg = innerWidth, alt = innerHeight;
    addEventListener("scroll", pedirT, { passive: true });
    addEventListener("resize", () => {
      // a barra do navegador do celular muda só um pouco a altura: não remonta nesse caso
      if (innerWidth === larg && Math.abs(innerHeight - alt) < 120) return pedirT();
      larg = innerWidth; alt = innerHeight;
      montar();
    }, { passive: true });
    // foco por teclado num botão recuado: volta ao topo do início para ele ficar legível
    colT.addEventListener("focusin", () => {
      if (!ligado || atual <= 0.02) return;
      scrollTo({ top: heroT.offsetTop, behavior: "instant" });
      atual = 0;
      aplicar(0);
      pedirT();
    });
    montar();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(montar);
  }

  /* ---------- rolagem com inércia (roda e trackpad) e viagem até as âncoras ----------
     A roda só move um alvo; a página vai até ele por uma mola criticamente amortecida, com
     velocidade máxima. Toque, teclado, barra de rolagem e busca seguem nativos: se a página
     mudar por fora, o laço larga o controle. Movimento reduzido: tudo nativo e imediato. */
  if (mover) {
    doc.classList.add("rola"); // desliga o scroll-behavior: smooth do CSS
    const GANHO = 0.85;        // fração do passo da roda que vira rolagem
    const RIGIDEZ = 11;        // maior = responde mais rápido
    const passoMax = 130;      // px por evento
    const velMax = () => Math.max(900, innerHeight * 1.4); // px por segundo
    const teto = () => Math.max(0, doc.scrollHeight - innerHeight);
    let pos = 0, alvo = 0, v = 0, rq = 0, antes = 0, posto = -1, viagem = null;

    const parar = () => {
      cancelAnimationFrame(rq);
      rq = 0; antes = 0; v = 0; viagem = null;
    };
    const por = (y) => {
      scrollTo({ top: y, left: scrollX, behavior: "instant" });
      posto = scrollY; // o navegador arredonda: guarda o valor real
    };
    const laco = (t) => {
      rq = 0;
      // alguém rolou por fora (barra, teclado, busca, scrollTo): solta o controle
      if (Math.abs(scrollY - posto) > 2) return parar();
      const dt = delta(t, antes);
      antes = t;
      if (viagem) {
        viagem.t += dt;
        const q = Math.min(1, viagem.t / viagem.dur);
        por(viagem.de + (viagem.ate - viagem.de) * curvaS(q));
        if (q < 1) { rq = requestAnimationFrame(laco); return; }
        const fim = viagem.fim;
        parar();
        fim();
        return;
      }
      alvo = Math.max(0, Math.min(teto(), alvo));
      // mola criticamente amortecida, solução exata: igual em 60, 100 ou 144 Hz
      const x = pos - alvo, k = (v + RIGIDEZ * x) * dt, e = Math.exp(-RIGIDEZ * dt);
      let nova = alvo + (x + k) * e;
      v = (v - RIGIDEZ * k) * e;
      const lim = velMax();
      if (Math.abs(nova - pos) > lim * dt) {
        v = Math.sign(nova - pos) * lim;
        nova = pos + v * dt;
      }
      pos = nova;
      if (Math.abs(alvo - pos) < 0.4 && Math.abs(v) < 6) { por(alvo); parar(); return; }
      por(pos);
      rq = requestAnimationFrame(laco);
    };

    // a roda pertence a outro elemento? (caixa com rolagem própria ou diálogo aberto)
    const deOutro = (alvoEv, dy) => {
      if (document.querySelector("dialog[open], [aria-modal='true']")) return true;
      for (let el = alvoEv; el && el.nodeType === 1 && el !== document.body; el = el.parentElement) {
        if (el.scrollHeight <= el.clientHeight + 1) continue;
        if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
        if (dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
      }
      return false;
    };
    addEventListener("wheel", (e) => {
      if (e.defaultPrevented || !e.cancelable || e.ctrlKey || e.metaKey || e.shiftKey || reduz.matches) return;
      if (!e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY) || deOutro(e.target, e.deltaY)) return;
      e.preventDefault();
      const unidade = e.deltaMode === 1 ? 34 : e.deltaMode === 2 ? innerHeight * 0.85 : 1;
      const d = Math.max(-passoMax, Math.min(passoMax, e.deltaY * unidade * GANHO));
      if (viagem) parar();
      if (!rq) { pos = alvo = posto = scrollY; v = 0; }
      if (d * (alvo - pos) < 0) alvo = pos; // inverteu o sentido: responde na hora
      const folga = innerHeight * 0.75;     // girar sem parar não acumula uma fila de rolagem
      alvo = Math.max(pos - folga, Math.min(pos + folga, alvo + d));
      alvo = Math.max(0, Math.min(teto(), alvo));
      if (!rq) rq = requestAnimationFrame(laco);
    }, { passive: false });

    ["touchstart", "pointerdown", "keydown"].forEach((n) => addEventListener(n, () => { if (rq) parar(); }, { passive: true, capture: true }));

    const destinoDe = (el) => {
      const m = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
      return Math.max(0, Math.min(teto(), el.getBoundingClientRect().top + scrollY - m));
    };
    $$('a[href^="#"]:not(.pular)').forEach((a) => a.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || reduz.matches) return;
      const id = a.getAttribute("href").slice(1);
      const el = id && document.getElementById(id);
      if (!el) return;
      e.preventDefault();
      parar();
      if (location.hash !== `#${id}`) history.pushState(null, "", `#${id}`);
      // o foco vai já para a seção: Tab continua dali mesmo se a viagem for interrompida
      if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
      const de = scrollY, ate = destinoDe(el), dist = Math.abs(ate - de);
      if (dist < 2) return;
      viagem = {
        de, ate, t: 0,
        dur: Math.min(2.4, 1 + (dist / innerHeight) * 0.28),
        // a altura pode ter mudado no caminho (imagem, fonte): acerta o resto
        fim: () => { const y = destinoDe(el); if (Math.abs(y - scrollY) > 1) por(y); },
      };
      posto = scrollY;
      rq = requestAnimationFrame(laco);
    }));
  }

  /* ---------- navegação: marca a seção que está na tela ---------- */
  if (temIO) {
    const itens = new Map($$(".topo-nav a").map((a) => [a.getAttribute("href").slice(1), a]));
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      const a = itens.get(e.target.id);
      if (!a) return;
      if (e.isIntersecting) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }), { rootMargin: "-50% 0px -50% 0px" });
    itens.forEach((a, id) => { const s = document.getElementById(id); if (s) io.observe(s); });
  }

  /* ---------- barra fixa (celular): aparece quando o início termina, some no rodapé ---------- */
  const barra = $("#barra");
  const col = $(".hero-col");
  const links = $(".links");
  const rodape = $(".rodape");
  if (barra && col && links && temIO) {
    barra.hidden = false;
    barra.inert = true;
    let noRodape = false;
    let pedido = 0;
    const atualizar = () => {
      pedido = 0;
      // com o túnel, só depois que o início preso termina; sem ele, quando os links saem da tela
      const passou = doc.classList.contains("tunel")
        ? heroT.getBoundingClientRect().bottom <= innerHeight + 2
        : links.getBoundingClientRect().bottom < 0;
      const mostrar = passou && !noRodape;
      if (mostrar === barra.classList.contains("visivel")) return;
      barra.classList.toggle("visivel", mostrar);
      barra.inert = !mostrar;
    };
    const pedir = () => { if (!pedido) pedido = requestAnimationFrame(atualizar); };
    if (rodape) {
      new IntersectionObserver(([e]) => { noRodape = e.isIntersecting; pedir(); }).observe(rodape);
    }
    addEventListener("scroll", pedir, { passive: true });
    addEventListener("resize", pedir, { passive: true });
    atualizar();
  }
})();
