/* Kazide · cena 3D (WebGL2 puro, sem biblioteca)
   Uma única escultura de blocos acompanha a página inteira. Os mesmos blocos formam, em ordem:
   mascote (início) -> tecla F8 (servidor) -> lowrider (CJ Store) -> play (vídeos) -> KAZIDE (rodapé).
   Cada forma é presa a um elemento [data-forma] do HTML: 1 unidade do mundo = 1 px de CSS.
   Sem WebGL2 o <html> ganha .sem-gl e a página usa o logo e a nebulosa em CSS. */
(function () {
  "use strict";
  const doc = document.documentElement;
  const tela = document.querySelector(".cena");
  const desistir = () => { doc.classList.add("sem-gl"); window.__kzgl = true; };
  let gl = null;
  try {
    gl = tela && tela.getContext("webgl2", { alpha: false, antialias: true, depth: true, powerPreference: "high-performance" });
  } catch (e) { /* segue para o plano B */ }
  if (!gl || !window.KZ_MASCOTE) { desistir(); return; }

  const parado = !doc.classList.contains("anim"); // prefers-reduced-motion
  const fino = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const fraco = (navigator.deviceMemory && navigator.deviceMemory <= 3) || (navigator.hardwareConcurrency || 8) <= 4;
  const N = fraco ? 6200 : 9000;
  const { min, max, abs, sin, cos, PI, hypot, floor, round, exp, sqrt } = Math;
  const lim = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const mix = (a, b, t) => a + (b - a) * t;
  const suave = (a, b, v) => { const t = lim((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  // aleatório com semente: a cena é igual em toda visita
  let semente = 7;
  const rnd = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; };

  /* =====================================================================
     FORMAS: cada uma devolve { vox: [x, y, z, r, g, b, tipo], cel, fundo }
     tipo: 0 fixo, 1 móvel (hélice, tecla, carroceria), 2 fixo aceso, 3 móvel aceso, 4 poeira
     ===================================================================== */
  function rasterTexto(txt, w, h, fonte) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.font = fonte; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff";
    const m = x.measureText(txt);
    x.save();
    x.translate(w / 2, h / 2);
    const alt = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const larg = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    x.scale((w * 0.98) / larg, (h * 0.98) / alt);
    x.fillText(txt, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    x.restore();
    const d = x.getImageData(0, 0, w, h).data;
    return (u, v) => { // u, v em 0..1
      const i = floor(u * w), j = floor(v * h);
      return i >= 0 && j >= 0 && i < w && j < h && d[(j * w + i) * 4 + 3] > 127;
    };
  }

  // preenche uma caixa com blocos e guarda só a casca
  function voxelizar(cx, R, fn) {
    const c = 1 / R;
    const nx = Math.ceil((cx[1] - cx[0]) / c), ny = Math.ceil((cx[3] - cx[2]) / c), nz = Math.ceil((cx[5] - cx[4]) / c);
    const g = new Array(nx * ny * nz);
    const id = (i, j, k) => (i + nx * (j + ny * k));
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      g[id(i, j, k)] = fn(cx[0] + (i + 0.5) * c, cx[2] + (j + 0.5) * c, cx[4] + (k + 0.5) * c, c) || null;
    }
    const vazio = (i, j, k) => i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz || !g[id(i, j, k)];
    const vox = [];
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const q = g[id(i, j, k)];
      if (!q) continue;
      // face só para baixo não aparece: a câmera olha sempre de cima
      if (vazio(i - 1, j, k) || vazio(i + 1, j, k) || vazio(i, j + 1, k) || vazio(i, j, k - 1) || vazio(i, j, k + 1)) {
        vox.push([cx[0] + (i + 0.5) * c, cx[2] + (j + 0.5) * c, cx[4] + (k + 0.5) * c, q[0], q[1], q[2], q[3] || 0]);
      }
    }
    return { vox, cel: c, fundo: 1 };
  }
  // acha a maior resolução que cabe no número de blocos
  function encaixar(cx, fn, R0) {
    const alvo = N * 0.94;
    let R = R0, f = voxelizar(cx, R, fn);
    R = floor(R * sqrt(alvo / f.vox.length));
    f = voxelizar(cx, R, fn);
    while (f.vox.length > alvo) { R -= 2; f = voxelizar(cx, R, fn); }
    return f;
  }

  const HUB = [52 / 128 - 0.5, 0.5 - 9 / 128, 0.06]; // eixo da hélice, em unidades da forma
  function mascote(img) {
    const L = 128, R = min(L, floor(L * sqrt((N * 0.9) / 8327)));
    const c = document.createElement("canvas");
    c.width = R * 2; c.height = R;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingEnabled = R !== L;
    x.drawImage(img, 0, 0, L, L, 0, 0, R, R);
    x.drawImage(img, L, 0, L, L, R, 0, R, R);
    const d = x.getImageData(0, 0, R * 2, R).data;
    const vox = [];
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const o = (j * R * 2 + i) * 4;
      if (d[o + 3] < 128) continue;
      const u = (i + 0.5) / R * 128, v = (j + 0.5) / R * 128;
      const dh = v - (20 - (u - 30) * 0.44);
      if (u < 74 && dh > -9 && dh < (u < 44 ? 8 : 4.4)) continue; // a hélice é refeita em 3D abaixo
      const rel = d[(j * R * 2 + R + i) * 4] / 255;
      let z = rel * 0.2 - 0.1;
      // cabeça mais à frente que os ombros
      z += 0.09 * exp(-(((u - 66) / 22) ** 2) - ((v - 38) / 24) ** 2);
      vox.push([u / 128 - 0.5, 0.5 - v / 128, z, d[o], d[o + 1], d[o + 2], 0]);
    }
    // hélice: duas pás no plano horizontal, com torção
    const p = 1 / R;
    for (let a = -23; a <= 23; a++) for (let b = -5; b <= 5; b++) {
      const t = abs(a) / 23, larg = 5.2 * sqrt(max(0, sin(PI * min(1, t * 0.86 + 0.14)))) * (0.45 + t * 0.75);
      if (abs(b) > larg || abs(a) < 2) continue;
      const borda = abs(b) > larg - 1 || t > 0.97;
      vox.push([HUB[0] + a * p, HUB[1] + (a > 0 ? b : -b) * p * 0.55, HUB[2] + b * p, borda ? 120 : 236, borda ? 12 : 38, borda ? 14 : 26, 1]);
    }
    for (let h = -5; h <= 2; h++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      vox.push([HUB[0] + a * p, HUB[1] + h * p, HUB[2] + b * p, 255, 205, 20, 1]);
    }
    return { vox, cel: p, fundo: 3.2 };
  }

  function tecla() {
    const leg = rasterTexto("F8", 96, 72, '600 60px "Geist", system-ui, sans-serif');
    const fn = (x, y, z, c) => {
      const canto = (h) => { const a = abs(x) / h, b = abs(z) / h; return a * a * a * a * a + b * b * b * b * b < 1; };
      if (y < 0) { // base fixa, com um filete aceso
        if (!canto(0.6)) return null;
        return y > -c && !canto(0.6 - c * 1.5) ? [56, 189, 248, 2] : [17, 24, 66, 0];
      }
      if (y < 0.035) return canto(0.4) ? [8, 12, 40, 1] : null;
      const t = (y - 0.035) / 0.36;
      const meia = mix(0.5, 0.375, t * t * 0.4 + t * 0.6);
      const topo = 0.395 - 0.03 * max(0, 1 - (x * x + z * z) / 0.12);
      if (y > topo || !canto(meia)) return null;
      if (y + c > topo) {
        const u = (x + 0.25) / 0.5, v = (z + 0.18) / 0.36;
        if (u >= 0 && u < 1 && v >= 0 && v < 1 && leg(u, v)) return [235, 246, 255, 3];
        return [52, 112, 255, 1];
      }
      return [mix(18, 34, t), mix(58, 88, t), mix(190, 245, t), 1];
    };
    return encaixar([-0.62, 0.62, -0.1, 0.42, -0.62, 0.62], fn, 40);
  }

  function carro() {
    const CROMO = [205, 218, 240];
    const fn = (x, y, zz, c) => {
      const z = abs(zz), ax = abs(x);
      y += 0.14;
      const r = min(hypot(x - 0.3, y - 0.078), hypot(x + 0.3, y - 0.078));
      if (r < 0.078 && z > 0.12 && z < 0.185) {
        if (r > 0.06) return [16, 17, 26, 0];
        if (r > 0.046) return [240, 240, 235, 0];
        const raio = Math.atan2(y - 0.078, x < 0 ? x + 0.3 : x - 0.3);
        return r < 0.016 || sin(raio * 8) > -0.1 ? [255, 190, 60, 0] : [70, 44, 14, 0];
      }
      if (r < 0.094 && z > 0.112 && y < 0.165) return null;
      const topo = 0.172 - 0.05 * max(0, ax - 0.36) * 1.6 + (x < -0.4 ? 0.012 : 0);
      const hw = 0.186 - 0.16 * max(0, ax - 0.4) - max(0, y - 0.14) * 0.4;
      const t = lim(x + 0.5);
      const tinta = [mix(150, 64, t), mix(48, 84, t), 255, 1];
      if (y > 0.045 && y <= topo && ax < 0.5 && z < hw) {
        if (ax > 0.478) {
          if (x > 0) {
            if (z > 0.1 && z < 0.158 && y > 0.1 && y < 0.146) return [255, 240, 190, 3];
            if (z < 0.092 && y > 0.088 && y < 0.14) return floor(z / c) % 2 ? [...CROMO, 1] : [30, 36, 70, 1];
          } else if (z > 0.05 && y > 0.108 && y < 0.146) return [255, 30, 50, 3];
        }
        if (y < 0.08) return ax > 0.46 || y > 0.066 ? [...CROMO, 1] : [22, 24, 52, 1];
        if (y > 0.122 && y < 0.122 + c && z > hw - 0.03) return [255, 122, 20, 1]; // friso laranja do hibisco
        return tinta;
      }
      const f = (y - 0.165) / 0.112;
      if (f > 0 && f < 1) {
        const xt = -0.27 + 0.1 * f, xf = 0.13 - 0.15 * f, meia = 0.158 - 0.03 * f;
        if (x < xt || x > xf || z > meia) return null;
        if (f > 0.84) return [238, 232, 255, 1];
        if (z > meia - 0.026 && (x < xt + 0.055 || x > xf - 0.022 || abs(x + 0.075) < 0.009)) return tinta;
        return [18, mix(54, 100, f), mix(110, 170, f), 1];
      }
      return null;
    };
    return encaixar([-0.51, 0.51, -0.15, 0.16, -0.2, 0.2], fn, 70);
  }

  function play() {
    const fn = (x, y, z) => {
      const a = abs(x) / 0.5, b = abs(y) / 0.35;
      const s = a ** 4.5 + b ** 4.5;
      if (s >= 1) return null;
      const esp = 0.035 + 0.075 * sqrt(1 - s);
      // triângulo: sai para os dois lados da placa
      const tri = x > -0.115 && abs(y) < (0.17 - x) * 0.6;
      if (abs(z) < (tri ? 0.155 : esp)) return tri && abs(z) > esp - 0.02 ? [255, 250, 250, 2] : [mix(255, 190, a * a), mix(22, 0, b), mix(60, 40, b), 0];
      return null;
    };
    return encaixar([-0.5, 0.5, -0.36, 0.36, -0.16, 0.16], fn, 50);
  }

  function nome() {
    const txt = rasterTexto("KAZIDE", 480, 112, '800 120px "Geist", system-ui, sans-serif');
    const CORES = [[236, 38, 32], [255, 200, 12], [26, 176, 52], [44, 110, 255], [255, 120, 20], [56, 189, 248]]; // gomos do boné
    const fn = (x, y, z) => {
      const u = x + 0.5, v = 0.5 - y / 0.24;
      if (v < 0 || v >= 1 || !txt(u, v)) return null;
      const i = u < 0.185 ? 0 : u < 0.4 ? 1 : u < 0.565 ? 2 : u < 0.625 ? 3 : u < 0.82 ? 4 : 5;
      const c = CORES[i];
      return z > 0.02 ? [...c, 0] : [c[0] * 0.4, c[1] * 0.4, c[2] * 0.5, 0];
    };
    return encaixar([-0.5, 0.5, -0.12, 0.12, -0.04, 0.04], fn, 90);
  }

  // larg/alt: caixa usada para caber no [data-forma]; pitch/yaw: pose de descanso
  const FORMAS = [
    { nome: "mascote", larg: 0.96, alt: 1.0, pitch: 0.02, yaw: 0.12, cria: null },
    { nome: "tecla", larg: 1.5, alt: 1.22, pitch: 0.92, yaw: 0.42, cria: tecla },
    { nome: "carro", larg: 1.1, alt: 0.6, pitch: 0.3, yaw: -0.62, cria: carro },
    { nome: "play", larg: 1.12, alt: 0.86, pitch: 0.08, yaw: -0.38, cria: play },
    { nome: "nome", larg: 1.04, alt: 0.3, pitch: -0.08, yaw: 0, cria: nome },
  ];
  // cores da cena por forma: nebulosa A, nebulosa B, contraluz
  const LUZ = [
    [[0.07, 0.25, 0.95], [0.36, 0.2, 0.95], [0.3, 0.72, 1.0]],
    [[0.03, 0.3, 0.95], [0.05, 0.55, 0.85], [0.25, 0.85, 1.0]],
    [[0.38, 0.14, 0.95], [0.85, 0.2, 0.7], [1.0, 0.42, 0.85]],
    [[0.3, 0.1, 0.75], [0.85, 0.07, 0.25], [1.0, 0.35, 0.42]],
    [[0.06, 0.24, 0.95], [0.3, 0.2, 0.95], [0.35, 0.75, 1.0]],
  ];

  /* =====================================================================
     SHADERS
     ===================================================================== */
  const COMUM = `#version 300 es
precision highp float;
`;
  const VS_BLOCO = COMUM + `
layout(location=0) in vec3 aV;      // canto do cubo (só 3 faces: as viradas para a câmera)
layout(location=1) in vec3 aN;
layout(location=2) in vec2 aUv;
layout(location=3) in vec4 iA;      // posição + escala na forma atual
layout(location=4) in vec4 iCA;     // cor + tipo
layout(location=5) in vec4 iB;      // idem, próxima forma
layout(location=6) in vec4 iCB;
layout(location=7) in vec4 iH;      // sorteio fixo do bloco
uniform float uT, uN, uTempo, uMonta, uD, uBrilho;
uniform int uFA, uFB;
uniform mat3 uRA, uRB;
uniform vec4 uGira;                // giro de A até B: eixo e ângulo (contínuo entre quadros)
uniform float uVida;                // 1 = blocos vivos em repouso, 0 = movimento reduzido
uniform float uRespiro;             // recuo da câmera no meio da transição
uniform vec3 uPA, uPB;
uniform vec4 uSA, uSB;              // tamanho da forma, célula, profundidade do bloco, meia altura
uniform vec4 uMA, uMB;              // movimento próprio da forma
uniform vec3 uVoo;                  // raio, altura, recuo do voo
uniform vec2 uTela;
uniform vec4 uPont;                 // ponteiro: x, y, força, raio
uniform vec2 uPulso[2];             // ondas: raio, força
uniform vec3 uPulsoCor[2], uContra, uHub;
out vec3 vCor;
out vec2 vUv;

mat3 eixo(vec3 a, float g){
  float s=sin(g), c=cos(g), t=1.-c;
  return mat3(t*a.x*a.x+c, t*a.x*a.y+s*a.z, t*a.x*a.z-s*a.y,
              t*a.x*a.y-s*a.z, t*a.y*a.y+c, t*a.y*a.z+s*a.x,
              t*a.x*a.z+s*a.y, t*a.y*a.z-s*a.x, t*a.z*a.z+c);
}
vec3 mover(vec3 p, float movel, int f, vec4 m){
  if (movel < .5) return p;
  if (f == 0) { vec2 q = p.xz - uHub.xz; float s=sin(m.x), c=cos(m.x); p.xz = uHub.xz + vec2(c*q.x+s*q.y, -s*q.x+c*q.y); p.y += m.y; }
  else if (f == 1) p.y -= m.x;
  else if (f == 2) p.y += m.x + m.y*p.x + m.z*p.z;
  return p;
}
// a poeira flutua devagar, sempre com o mesmo desenho nas duas formas
vec3 flutua(vec3 p, float tipo){
  return tipo < 3.5 ? p : p + .03*sin(uTempo*(.22+.3*iH.xyz) + iH.yzw*6.2832);
}
void main(){
  // cada bloco parte e chega com velocidade zero; a partida varre a escultura de cima para baixo.
  // Em uT = 0 todos estão em A e em uT = 1 todos estão em B, então a troca de par é invisível.
  float ordem = float(gl_InstanceID)/uN;
  float atraso = ordem*.64 + iH.x*.16;
  float v0 = clamp(uT*1.8 - atraso, 0., 1.);
  float u = v0*v0*v0*(v0*(v0*6.-15.)+10.);
  float tA = floor(iCA.a*255.+.5), tB = floor(iCB.a*255.+.5);
  vec3 a = uPA + uRA*(mover(flutua(iA.xyz,tA), mod(tA,2.), uFA, uMA)*uSA.x);
  vec3 b = uPB + uRB*(mover(flutua(iB.xyz,tB), mod(tB,2.), uFB, uMB)*uSB.x);

  // voo: duas fitas em hélice em volta da coluna de conteúdo; alguns blocos escapam delas
  float arco = sin(3.14159*u);
  float solto = step(.86, iH.y);
  float ang = ordem*11. + step(.5, iH.x)*3.1416 + (iH.y-.43)*mix(.75, 5., solto) + u*2.6 + uTempo*.16;
  float raio = uVoo.x*mix(.82 + .16*iH.z, .4 + .8*iH.z, solto);
  vec3 p = mix(a, b, u) + arco*vec3(cos(ang)*raio, (.5-ordem + (iH.w-.5)*.12)*uVoo.y, sin(ang)*raio*.9 - uVoo.z);
  // assentamento: passa um fio da posição e volta, já quase parado
  float c0 = smoothstep(.7, 1., v0);
  p += normalize(b - uPB + vec3(.01))*sin(c0*6.2832)*(1.-c0)*uSB.x*.016;
  // repouso: a casca respira e alguns blocos se soltam, giram e voltam ao lugar
  vec3 rc = p - mix(uPA, uPB, u);
  float esc = mix(uSA.x, uSB.x, u);
  vec3 fora = rc/(length(rc) + esc*.08);
  float solta = step(.955, iH.w)*pow(max(sin(uTempo*(.45+.35*iH.z) + iH.x*6.2832), 0.), 4.)*uVida;
  p += fora*sin(uTempo*1.1 - length(rc)/esc*7.)*esc*.0035*uVida + (fora*.6 + vec3(0.,.25,.8))*solta*esc*.055;
  p.z -= uRespiro;

  vec3 tam = mix(vec3(uSA.yy, uSA.y*uSA.z)*iA.w*uSA.x, vec3(uSB.yy, uSB.y*uSB.z)*iB.w*uSB.x, u)*.95;
  tam *= 1. + arco*(iH.z*iH.z*1.3 - .1);

  // montagem da abertura: os blocos chegam de longe
  float m = clamp(uMonta*1.7 - ((1.-ordem)*.4 + iH.x*.3), 0., 1.);
  m = 1. - pow(1.-m, 4.);
  float sobra = 1. - m;
  p += sobra*vec3(cos(ang)*uVoo.x*1.5, (iH.w-.3)*uVoo.y*1.2, 420.*iH.z - 160.);
  tam *= smoothstep(0., .25, m);

  // ponteiro e toque: os blocos abrem caminho
  vec2 dp = p.xy - uPont.xy;
  float f = exp(-dot(dp,dp)/(uPont.w*uPont.w))*uPont.z;
  p.xy += dp/(length(dp) + uPont.w*.3)*f*uPont.w*.46;
  p.z += f*uPont.w*(.2 + .7*iH.z);

  // onda de choque (copiar, tocar na escultura, passar nos links)
  vec3 dc = p - mix(uPA, uPB, smoothstep(0.,1.,uT));
  float dist = length(dc);
  vec2 ondas = vec2(exp(-pow((dist-uPulso[0].x)/38., 2.))*uPulso[0].y, exp(-pow((dist-uPulso[1].x)/38., 2.))*uPulso[1].y);
  float onda = ondas.x + ondas.y;
  p += dc/(dist+12.)*onda*20.;

  float giro = arco*(2.+4.5*iH.z) + sobra*(4.+6.*iH.y) + f*1.6 + onda*.8 + solta*2.2;
  mat3 R = eixo(uGira.xyz, uGira.w*u)*uRA;           // da pose de A à de B, sem salto
  if (tA == 1. && uFA == 0) R = R*eixo(vec3(0.,1.,0.), uMA.x*(1.-u));
  if (giro > .001) R = eixo(normalize(iH.xyz-.5+vec3(.001)), giro)*R;

  vec3 cam = vec3(0.,0.,uD);
  vec3 n = R*aN, v = normalize(cam - p);
  vec3 canto = aV;
  if (dot(n,v) < 0.) { n = -n; canto -= 2.*dot(aV,aN)*aN; }
  vec3 w = p + R*(canto*tam);

  // luz: principal quente de cima, contraluz colorida da seção, ponteiro como lanterna
  vec3 cor = mix(iCA.rgb, iCB.rgb, smoothstep(.25,.75,u));
  cor *= cor;
  float aceso = mix(step(1.5,tA)*step(tA,3.5), step(1.5,tB)*step(tB,3.5), u);
  vec3 L = normalize(vec3(-.45,.75,.65));
  float dif = max(dot(n,L), 0.);
  float esp = pow(max(dot(reflect(-L,n), v), 0.), 18.);
  float borda = pow(1.-max(dot(n,v),0.), 2.2);
  float lado = max(dot(n, normalize(vec3(.8,.15,-.25))), 0.);
  vec3 luz = vec3(.3,.31,.46) + vec3(1.4,1.3,1.16)*dif;
  vec3 o = cor*luz + uContra*uContra*(lado*.75 + borda*.35) + esp*vec3(.35);
  vec3 lp = vec3(uPont.xy, 130.) - w;
  o += (cor + .06)*uContra*uPont.z*1.3*max(dot(n, normalize(lp)),0.)*exp(-dot(lp,lp)/90000.);
  o = mix(o, cor*1.35 + uContra*.05, aceso);
  o += (uPulsoCor[0]*ondas.x + uPulsoCor[1]*ondas.y)*.9;

  // névoa: o que está longe ou em voo afunda no azul
  float longe = clamp(-w.z/900., 0., .8);
  o = mix(o, vec3(.004,.008,.05), longe);
  o *= mix(1., uBrilho, arco);
  vCor = o;
  vUv = aUv;

  float wc = uD - w.z;
  const float N0 = 40., F0 = 6000.;
  gl_Position = vec4(w.xy*2.*uD/uTela, (F0+N0)/(F0-N0)*wc - 2.*F0*N0/(F0-N0), wc);
}`;
  const FS_BLOCO = COMUM + `
in vec3 vCor; in vec2 vUv; out vec4 cor;
void main(){
  vec2 q = abs(vUv);
  float b = smoothstep(.36, .5, max(q.x,q.y));       // chanfro: borda levemente mais escura
  cor = vec4(sqrt(max(vCor*(1.-b*.3), 0.)), 1.);
}`;

  const VS_TELA = COMUM + `
out vec2 vP;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vP = p; gl_Position = vec4(p*2.-1., .9999, 1.); }`;
  // nebulosa: desenhada em baixa resolução num FBO, depois ampliada
  const FS_NEBULOSA = COMUM + `
in vec2 vP; out vec4 cor;
uniform vec2 uTela; uniform float uTempo, uRola, uForca;
uniform vec3 uA, uB, uObj;
float h(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float r(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*r(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
void main(){
  vec2 p = (vP-.5)*uTela/min(uTela.x,uTela.y);
  vec2 q = p*1.15 + vec2(0., -uRola);
  float a = fbm(q + uTempo*.012);
  float b = fbm(q*1.3 + a*1.9 + vec2(5.2, uTempo*.016));
  float c = smoothstep(.34,.86,b), d = smoothstep(.4,.9,fbm(q*.8 - b*1.2 + 9.));
  vec3 o = vec3(.013,.02,.1);
  o += uA*c*.36 + uB*d*c*.5 + uA*d*.1;
  // luz da escultura derramando no gás
  vec2 g = (vP-.5)*uTela - uObj.xy;
  float l = exp(-dot(g,g)/(uObj.z*uObj.z));
  o += (uA*.42 + uB*.16)*l*(.45 + b*.9)*uForca;
  o *= 1. - .45*smoothstep(.35,1.25,length(p*vec2(.9,.6)));
  cor = vec4(o, 1.);
}`;
  const FS_COPIA = COMUM + `
in vec2 vP; out vec4 cor; uniform sampler2D uTex;
void main(){
  vec3 c = texture(uTex, vP).rgb;
  float g = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715)))) - .5;
  cor = vec4(c + g/170., 1.);                          // pontilhado: sem faixas no degradê
}`;
  const VS_ESTRELA = COMUM + `
layout(location=0) in vec4 iE;
uniform vec2 uTela; uniform float uCam, uVel, uTempo, uD, uDpr;
out float vA; out vec3 vC; out vec2 vQ;
void main(){
  vec2 q = vec2(gl_VertexID&1, gl_VertexID>>1)*2.-1.;
  const float Z = 3200.;
  float z = Z - mod(iE.z*Z + uCam, Z) + 30.;
  vec2 w = (iE.xy-.5)*vec2(max(uTela.x,700.)*4.2, max(uTela.y,700.)*3.4);
  vec2 a = w*uD/z, b = w*uD/(z + uVel*z/600.);
  vec2 d = a-b; float L = length(d);
  vec2 t = L > .01 ? d/L : vec2(1.,0.);
  float tam = (.7 + iE.w*iE.w*2.1)*(.65 + 500./(z+400.));
  vec2 p = mix(b, a, q.x*.5+.5) + t*q.x*tam*.5 + vec2(-t.y,t.x)*q.y*tam*.5;
  gl_Position = vec4(p*2./uTela, .999, 1.);
  vA = smoothstep(0.,500.,Z-z)*(.35+.65*iE.w)*(.7+.3*sin(uTempo*(.6+iE.w*1.6)+iE.x*40.));
  vA *= 1./(1.+L*.018);
  vC = mix(vec3(.62,.76,1.), vec3(1.,.95,.88), fract(iE.w*7.3));
  vQ = q;
}`;
  const FS_ESTRELA = COMUM + `
in float vA; in vec3 vC; in vec2 vQ; out vec4 cor;
void main(){ cor = vec4(vC*vA*(1.-.6*abs(vQ.y)), 0.); }`;

  function programa(vs, fs) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, s]) => {
      const o = gl.createShader(t);
      gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o));
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }

  /* =====================================================================
     MONTAGEM
     ===================================================================== */
  let pBloco, pNeb, pCopia, pEst;
  try {
    pBloco = programa(VS_BLOCO, FS_BLOCO);
    pNeb = programa(VS_TELA, FS_NEBULOSA);
    pCopia = programa(VS_TELA, FS_COPIA);
    pEst = programa(VS_ESTRELA, FS_ESTRELA);
  } catch (e) { console.error("cena:", e); desistir(); return; }

  const buf = (dados, alvo = gl.ARRAY_BUFFER) => {
    const b = gl.createBuffer();
    gl.bindBuffer(alvo, b); gl.bufferData(alvo, dados, gl.STATIC_DRAW);
    return b;
  };

  // cubo com 3 faces; o shader espelha as que ficarem de costas
  const geo = [], idx = [];
  [[0, 1, 2], [1, 2, 0], [2, 0, 1]].forEach(([e, a, b], f) => {
    [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].forEach(([s, t]) => {
      const v = [0, 0, 0], n = [0, 0, 0];
      v[e] = 0.5; v[a] = s; v[b] = t; n[e] = 1;
      geo.push(...v, ...n, s, t);
    });
    idx.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3);
  });
  const bGeo = buf(new Float32Array(geo));
  const sorteio = new Float32Array(N * 4).map(rnd);
  const bSorteio = buf(sorteio);

  function empacotar(f) {
    const alt = f.vox.reduce((m, v) => max(m, abs(v[1])), 0.01) * 2;
    // de cima para baixo com um pouco de ruído: a troca de forma varre a escultura
    f.vox.forEach((v) => (v.o = -v[1] + rnd() * alt * 0.3));
    f.vox.sort((a, b) => a.o - b.o);
    const n = min(f.vox.length, N);
    const pos = new Float32Array(N * 4), cor = new Uint8Array(N * 4);
    // os blocos que sobram ficam espalhados na ordem: poucos viram poeira, o resto some
    let sobra = N - n, k = 0, poeira = 0;
    for (let i = 0; i < N; i++) {
      if (sobra > 0 && (k >= n || rnd() < sobra / (N - i))) {
        sobra--;
        if (poeira < 46) {
          poeira++;
          const a = rnd() * 6.283, r = 0.5 + rnd() * 0.35;
          pos.set([cos(a) * r, (rnd() - 0.5) * alt * 1.15, sin(a) * r * 0.8, 0.5 + rnd() * 0.9], i * 4);
          const q = f.vox[floor(rnd() * n)];
          cor.set([q[3], q[4], q[5], 4], i * 4);
        } else {
          const q = f.vox[floor(rnd() * n)];
          pos.set([q[0], q[1], q[2], 0], i * 4);
          cor.set([q[3], q[4], q[5], 0], i * 4);
        }
        continue;
      }
      const v = f.vox[k++];
      pos.set([v[0], v[1], v[2], 1], i * 4);
      cor.set([v[3], v[4], v[5], v[6]], i * 4);
    }
    return { bp: buf(pos), bc: buf(cor), cel: f.cel, fundo: f.fundo };
  }

  const dados = new Array(FORMAS.length).fill(null);
  const vaos = new Map();
  function vaoDe(a, b) {
    const ch = a * 10 + b;
    if (vaos.has(ch)) return vaos.get(ch);
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, bGeo);
    [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 32, o); });
    const inst = (l, b2, tipo, norm) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, b2);
      gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, tipo, norm, 0, 0); gl.vertexAttribDivisor(l, 1);
    };
    inst(3, dados[a].bp, gl.FLOAT, false); inst(4, dados[a].bc, gl.UNSIGNED_BYTE, true);
    inst(5, dados[b].bp, gl.FLOAT, false); inst(6, dados[b].bc, gl.UNSIGNED_BYTE, true);
    inst(7, bSorteio, gl.FLOAT, false);
    buf(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    vaos.set(ch, v);
    return v;
  }
  const vazio = gl.createVertexArray();
  const NE = innerWidth < 700 ? 170 : 340;
  const vEst = gl.createVertexArray();
  gl.bindVertexArray(vEst);
  buf(new Float32Array(NE * 4).map(rnd));
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 1);
  gl.bindVertexArray(null);

  const tex = gl.createTexture(), fbo = gl.createFramebuffer();
  let W = 0, H = 0, D = 1100, dpr = 1, tetoDpr = min(2, window.devicePixelRatio || 1), nw = 0, nh = 0;
  let desenhados = N;
  function medir() {
    W = tela.clientWidth; H = tela.clientHeight;
    verPresas();
    D = max(1000, H * 1.35);
    dpr = tetoDpr;
    tela.width = round(W * dpr); tela.height = round(H * dpr);
    nw = max(48, round(W / 5)); nh = max(48, round(H / 5));
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, nw, nh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((f) => gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR));
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((f) => gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /* =====================================================================
     ESTADO, ROLAGEM E INTERAÇÃO
     ===================================================================== */
  const ancoras = FORMAS.map((f) => document.querySelector(`[data-forma="${f.nome}"]`));
  const hero = document.querySelector(".hero");
  const est = FORMAS.map(() => ({ x: 0, y: 0, s: 0, vx: 0, vy: 0, vs: 0, pronto: false }));
  const ponto = { x: 0, y: 0, ax: 0, ay: 0, f: 0, af: 0, vx: 0, vy: 0, vf: 0 };
  const inclina = { x: 0, y: 0, ax: 0, ay: 0, vx: 0, vy: 0 };
  // duas ondas: um toque novo não corta a onda anterior
  const ondas = [0, 1].map(() => ({ r: 9999, f: 0, t: 9, cor: [0.3, 0.75, 1] }));
  const forcaDe = (o) => o.f * suave(0, 0.18, o.t);
  const giro = { v: 0, a: 0, alvo: 0, mao: false, solto: 9 }; // arrastar para girar
  const tcl = { y: 0, v: 0, alvo: 0 };
  const susp = { y: 0, v: 0, p: 0, pv: 0, r: 0, rv: 0 }; // suspensão hidráulica do lowrider
  const helice = { a: 0, v: 1.2 };
  let P = 0, Ps = 0, vPs = 0, velA = 0, monta = parado ? 1 : 0, tempo = 0, cam = 0, vel = 0, ultimoY = scrollY, girando = 0;
  let rq = 0, antes = 0;

  /* Leitura: a forma fica inteira entre 0,76 e 0,38 da altura da tela (centro dela).
     Passou disso, começa a se dissolver ainda bem visível; a próxima termina de se montar
     logo depois de entrar. O mascote se solta quase no primeiro gesto. */
  const CHEGA = 0.76, SAI = 0.38;
  let presas = [];
  // no PC algumas esculturas são sticky: guarda quais e a folga da seção (só muda com a tela)
  function verPresas() {
    presas = ancoras.map((a) => {
      if (getComputedStyle(a).position !== "sticky") return null;
      const s = getComputedStyle(a.parentElement);
      return { de: parseFloat(s.paddingTop) || 0, ate: parseFloat(s.paddingBottom) || 0 };
    });
  }
  function progresso() {
    const y = scrollY, ret = ancoras.map((a) => a.getBoundingClientRect());
    const fimPag = doc.scrollHeight - innerHeight;
    const tHero = hero.getBoundingClientRect().top + y;
    // centro na página ao entrar e ao sair; numa sticky, o começo e o fim do trilho dela
    const entra = [], sai = [];
    ret.forEach((r, i) => {
      const f = presas[i];
      if (!f) { entra[i] = sai[i] = r.top + r.height / 2 + y; return; }
      const s = ancoras[i].parentElement.getBoundingClientRect();
      entra[i] = s.top + y + f.de + r.height / 2;
      sai[i] = max(entra[i], s.bottom + y - f.ate - r.height / 2);
    });
    /* marcos: [solta 0, pronta 1, solta 1, pronta 2, ...]. Vêm da distância real entre as esculturas;
       se duas ficam perto, o voo e a pausa encolhem até um mínimo, sem se sobrepor nem trocar de ordem. */
    const n = FORMAS.length - 1, m = [];
    for (let k = 0; k < n; k++) {
      let ini = k === 0 ? tHero + H * 0.04 : sai[k] - H * (presas[k] ? 0.5 : SAI);
      let fim = entra[k + 1] - H * CHEGA;
      const falta = H * 0.36 - (fim - ini); // voo curto demais: pega emprestado dos dois lados
      if (falta > 0) { ini -= falta / 2; fim += falta / 2; }
      m.push(ini, fim);
    }
    const ultimo = fimPag - 6;
    // mínimos: 0,26 H de voo e 0,14 H com a forma inteira; numa página curta encolhem juntos
    const aperto = min(1, max(1, ultimo) / (H * (n * 0.26 + (n - 1) * 0.14)));
    const passoMin = (i) => H * (i % 2 ? 0.26 : 0.14) * aperto; // distância do marco i ao anterior
    m[0] = max(0, m[0]);
    for (let i = 1; i < m.length; i++) m[i] = max(m[i], m[i - 1] + passoMin(i));
    m[m.length - 1] = min(m[m.length - 1], ultimo);
    for (let i = m.length - 2; i >= 0; i--) m[i] = min(m[i], m[i + 1] - passoMin(i + 1));
    let p = 0;
    for (let k = 0; k < n; k++) p += lim((y - m[k * 2]) / max(1, m[k * 2 + 1] - m[k * 2]));
    P = p;
    return ret;
  }

  const rotacao = (pitch, yaw, roll) => {
    const a = cos(pitch), b = sin(pitch), c = cos(yaw), d = sin(yaw), e = cos(roll), f = sin(roll);
    // Rx(pitch) * Ry(yaw) * Rz(roll), por colunas
    return [c * e, a * f + b * d * e, b * f - a * d * e, -c * f, a * e - b * d * f, b * e + a * d * f, d, -b * c, a * c];
  };

  function poseDe(i, dt) {
    const F = FORMAS[i], e = est[i];
    const bal = parado ? 0 : 1;
    let yaw = F.yaw + inclina.x * 0.42 + bal * sin(tempo * 0.5 + i) * 0.1;
    let pitch = F.pitch + inclina.y * 0.22 + bal * sin(tempo * 0.37 + i * 2) * 0.03;
    let roll = 0, dy = bal * sin(tempo * 0.9 + i) * e.s * 0.012;
    let m = [0, 0, 0, 0];
    const perto = abs(Ps - i);
    if (i === 0) {
      // a hélice acelera com a rolagem e o mascote decola antes de se desfazer
      const sobe = suave(0, 0.5, Ps);
      dy += sobe * H * 0.07;
      roll = sobe * 0.1 - inclina.x * 0.03;
      m = [helice.a, sobe * 0.012, 0, 0];
      yaw += giro.a;
    } else if (i === 1) { m = [tcl.y, 0, 0, 0]; yaw += giro.a; }
    else if (i === 2) { yaw += girando + giro.a; m = [0.012 + susp.y, susp.p, susp.r, 0]; }
    else yaw += giro.a;
    if (i === 4) yaw = (yaw - giro.a) * 0.6 + giro.a;
    if (i === 3) yaw += suave(0, 1, perto) * 0.8;
    return { R: rotacao(pitch, yaw, roll), y: e.y + dy, m };
  }

  function pulsar(cor, forca = 1) {
    if (parado) return;
    const o = forcaDe(ondas[0]) <= forcaDe(ondas[1]) ? ondas[0] : ondas[1];
    o.r = 0; o.t = 0; o.f = forca;
    o.cor = cor || [0.3, 0.75, 1];
  }
  const HEX = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 1.6);

  // usado pelo app.js
  window.KZCena = {
    apertar() { tcl.alvo = 0.05; setTimeout(() => (tcl.alvo = 0), 150); pulsar([0.25, 0.8, 1], 1.1); helice.v += 16; },
    pulsar,
    get progresso() { return Ps; }, // 0..4: forma em que a escultura está
  };

  function tocar(i) {
    if (i === 0) { helice.v += 26; pulsar([1, 0.6, 0.15]); }
    else if (i === 1) window.KZCena.apertar();
    else if (i === 2) { susp.v += 1.15; susp.pv += (rnd() > 0.5 ? 1 : -1) * 1.5; susp.rv += (rnd() - 0.5) * 1.6; pulsar([1, 0.35, 0.85], 0.5); }
    else pulsar(i === 3 ? [1, 0.15, 0.25] : [0.3, 0.7, 1]);
  }

  ancoras.forEach((a, i) => {
    let x0 = 0, y0 = 0, xa = 0, baixo = false, andou = false;
    const soltar = () => { if (baixo && giro.mao) { giro.mao = false; giro.solto = 0; } baixo = false; };
    a.addEventListener("pointerdown", (e) => { baixo = true; andou = false; giro.alvo = giro.a; x0 = xa = e.clientX; y0 = e.clientY; });
    addEventListener("pointermove", (e) => {
      if (!baixo) return;
      if (abs(e.clientX - x0) > 6) andou = true;
      if (andou) { giro.mao = true; giro.alvo += (e.clientX - xa) * 0.0095; }
      xa = e.clientX;
    }, { passive: true });
    addEventListener("pointerup", (e) => { if (baixo && !andou && hypot(e.clientX - x0, e.clientY - y0) < 8) tocar(i); soltar(); });
    addEventListener("pointercancel", () => soltar());
  });

  if (!parado) {
    const aponta = (e) => {
      ponto.ax = e.clientX - W / 2; ponto.ay = H / 2 - e.clientY;
      ponto.af = e.pointerType === "mouse" ? min(1, ponto.af + 0.12) : 1;
      if (e.pointerType === "mouse") { inclina.ax = (e.clientX / W) * 2 - 1; inclina.ay = (e.clientY / H) * 2 - 1; }
      if (ponto.f < 0.015) { ponto.x = ponto.ax; ponto.y = ponto.ay; ponto.vx = ponto.vy = 0; }
    };
    addEventListener("pointermove", aponta, { passive: true });
    addEventListener("pointerdown", aponta, { passive: true });
    ["pointerup", "pointercancel"].forEach((t) => addEventListener(t, (e) => { if (e.pointerType !== "mouse") ponto.af = 0; }, { passive: true }));
    document.addEventListener("mouseleave", () => { ponto.af = 0; inclina.ax = inclina.ay = 0; });
    // celular: inclinação pelo giroscópio. No iOS ele exige permissão, então fica de fora.
    if (!fino && "DeviceOrientationEvent" in window && typeof DeviceOrientationEvent.requestPermission !== "function") {
      let base = null;
      addEventListener("deviceorientation", (e) => {
        if (e.beta == null || e.gamma == null) return;
        if (!base) base = { b: e.beta, g: e.gamma };
        base.b += (e.beta - base.b) * 0.01; base.g += (e.gamma - base.g) * 0.01;
        inclina.ax = lim((e.gamma - base.g) / 22, -1, 1);
        inclina.ay = lim((e.beta - base.b) / 22, -1, 1);
      }, { passive: true });
    }
    // cada link acende a escultura com a cor da marca
    document.querySelectorAll("[data-cor]").forEach((el) => {
      const c = HEX(el.dataset.cor);
      el.addEventListener("pointerenter", () => { pulsar(c, 0.75); helice.v += 7; });
      el.addEventListener("focus", () => { if (el.matches(":focus-visible")) pulsar(c, 0.75); });
    });
  }

  /* =====================================================================
     QUADRO
     ===================================================================== */
  const mola = (o, x, v, k, c, dt, alvo = 0) => {
    const n = Math.ceil(dt * 120), d = dt / n; // subpassos: igual em 30, 60 ou 120 Hz
    for (let i = 0; i < n; i++) { o[v] += (-(o[x] - alvo) * k - o[v] * c) * d; o[x] += o[v] * d; }
  };
  // perseguição com amortecimento crítico (solução exata): parte e chega sem tranco, não passa do alvo
  const seguir = (o, x, alvo, w, dt) => {
    const v = "v" + x, d = o[x] - alvo, q = (o[v] + w * d) * dt, e = exp(-w * dt);
    o[v] = (o[v] - w * q) * e; o[x] = alvo + (d + q) * e;
  };
  // progresso das formas: mesma mola, com teto de velocidade. Um arrasto forte no celular não
  // atropela a transição; só um salto longo (menu) anda mais rápido.
  function avancar(alvo, dt) {
    const n = Math.ceil(dt * 240), d = dt / n, w = 7.5;
    for (let i = 0; i < n; i++) {
      const falta = alvo - Ps;
      const teto = 1.2 + 1.8 * suave(1.1, 2.4, abs(falta));
      // encurtar a falta limita a velocidade final a "teto" sem cortar a aceleração
      vPs += (w * w * lim(falta, -2 * teto / w, 2 * teto / w) - 2 * w * vPs) * d;
      Ps += vPs * d;
    }
    Ps = lim(Ps, 0, FORMAS.length - 1);
    if (abs(alvo - Ps) < 0.0001 && abs(vPs) < 0.001) { Ps = alvo; vPs = 0; }
  }
  /* giro que leva a pose A à pose B, em eixo e ângulo. Perto de meia-volta o eixo mais curto
     troca de lado: escolhe-se a representação mais próxima da do quadro anterior. */
  const gira = { k: -1, e: [0, 1, 0], g: 0 };
  function giroEntre(A, B, k) {
    const m = (l, c) => B[l] * A[c] + B[3 + l] * A[3 + c] + B[6 + l] * A[6 + c]; // B * transposta(A)
    const xx = m(0, 0), yy = m(1, 1), zz = m(2, 2);
    // quatérnio pelo maior componente (estável em qualquer ângulo)
    const c = [1 + xx + yy + zz, 1 + xx - yy - zz, 1 - xx + yy - zz, 1 - xx - yy + zz];
    const i = c.indexOf(max(...c));
    const a = m(2, 1) - m(1, 2), b = m(0, 2) - m(2, 0), d = m(1, 0) - m(0, 1);
    const s = m(0, 1) + m(1, 0), t = m(0, 2) + m(2, 0), u = m(1, 2) + m(2, 1);
    const q = [[c[0], a, b, d], [a, c[1], s, t], [b, s, c[2], u], [d, t, u, c[3]]][i];
    const sen = hypot(q[1], q[2], q[3]);
    let g = 2 * Math.atan2(sen, q[0]);
    let e = sen > 1e-6 ? [q[1] / sen, q[2] / sen, q[3] / sen] : gira.e;
    if (gira.k !== k) { if (g > PI) g -= 2 * PI; } else {
      if (e[0] * gira.e[0] + e[1] * gira.e[1] + e[2] * gira.e[2] < 0) { e = e.map((v) => -v); g = -g; }
      g += 2 * PI * round((gira.g - g) / (2 * PI));
    }
    gira.k = k; gira.e = e; gira.g = g;
    return [e[0], e[1], e[2], g];
  }
  const cor3 = (a, b, t) => [0, 1, 2].map((i) => mix(a[i], b[i], t));
  const prontoPara = () => {
    let k = 0;
    while (k < FORMAS.length - 1 && dados[k + 1]) k++;
    return k;
  };

  function passo(dt) {
    tempo += dt;
    const ret = progresso();
    const teto = prontoPara();
    const alvo = min(P, teto);
    if (parado) Ps = round(alvo); else avancar(alvo, dt);

    const dy = scrollY - ultimoY; ultimoY = scrollY;
    // dois filtros em série: os degraus da rolagem viram aceleração e freada contínuas
    velA += (lim(dy / max(dt, 0.004), -6000, 6000) - velA) * (1 - exp(-dt * 9));
    vel += (velA - vel) * (1 - exp(-dt * 9));
    cam += dt * (14 + abs(vel) * 0.5);

    ret.forEach((r, i) => {
      const F = FORMAS[i], e = est[i];
      const s = min(r.width / F.larg, r.height / F.alt);
      const x = r.left + r.width / 2 - W / 2;
      // ao sair ou antes de chegar, a forma espera dentro da tela: o rio de blocos vai de uma à
      // outra sem trecho vazio. Na faixa de leitura ela segue o HTML exatamente.
      const y = H / 2 - lim(r.top + r.height / 2, H * 0.24, H * 0.8);
      if (e.pronto && !parado) { seguir(e, "x", x, 26, dt); seguir(e, "y", y, 26, dt); seguir(e, "s", s, 26, dt); }
      else { e.x = x; e.y = y; e.s = s; }
      e.pronto = true;
    });
    if (parado) return;

    monta = min(1, monta + dt / 2.2);
    seguir(ponto, "x", ponto.ax, 16, dt); seguir(ponto, "y", ponto.ay, 16, dt);
    seguir(ponto, "f", ponto.af, 7, dt);
    if (fino) ponto.af *= exp(-dt * 1.8); // mouse parado: a escultura se fecha de novo
    seguir(inclina, "x", inclina.ax, 4.5, dt); seguir(inclina, "y", inclina.ay, 4.5, dt);
    ondas.forEach((o) => { o.t += dt; o.r += dt * 520; o.f *= exp(-dt * 2.2); });
    // na mão, a escultura persegue o dedo; solta, desliza com inércia e volta à pose aos poucos
    if (giro.mao) giro.v += (lim((giro.alvo - giro.a) * 13, -9, 9) - giro.v) * (1 - exp(-dt * 22));
    else {
      giro.solto += dt;
      giro.v *= exp(-dt * 1.9);
      giro.a *= exp(-dt * 1.5 * suave(0.5, 2.6, giro.solto));
    }
    giro.a += giro.v * dt;
    if (abs(giro.a) > PI) { const volta = 2 * PI * Math.sign(giro.a); giro.a -= volta; giro.alvo -= volta; }
    girando = sin(tempo * 0.32) * 0.55;
    mola(tcl, "y", "v", 900, 34, dt, tcl.alvo);
    mola(susp, "y", "v", 190, 5.5, dt); mola(susp, "p", "pv", 150, 4.5, dt); mola(susp, "r", "rv", 150, 5, dt);
    if (susp.y < -0.02) { susp.y = -0.02; susp.v = abs(susp.v) * 0.25; } // fim de curso: quica de leve
    // perde força enquanto as pás se desmancham
    const forca = 1 - 0.8 * suave(0.12, 0.55, Ps);
    helice.v += ((1.6 + 26 * Math.tanh(abs(vel) * 0.012 / 26)) * forca - helice.v) * (1 - exp(-dt * (1.5 + (1 - forca) * 3)));
    helice.a += helice.v * dt;
    // dar a volta no ângulo só quando nenhuma pá está em voo
    if (Ps < 0.0001 || Ps >= 1) helice.a %= 2 * PI;
  }

  function desenhar() {
    const k = min(floor(Ps), FORMAS.length - 2), t = Ps - k;
    const a = min(k, prontoPara()), b = min(k + 1, prontoPara());
    const L = LUZ[k], M = LUZ[k + 1], lt = suave(0.2, 0.8, t);
    const cA = cor3(L[0], M[0], lt), cB = cor3(L[1], M[1], lt), cC = cor3(L[2], M[2], lt);
    const pa = poseDe(a), pb = poseDe(b);
    const ts = suave(0, 1, t), arco = sin(PI * t) ** 2; // arco: 0 nas formas prontas, 1 no meio do voo
    const ox = mix(est[a].x, est[b].x, ts), oy = mix(pa.y, pb.y, ts);

    // nebulosa em baixa resolução
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, nw, nh);
    gl.useProgram(pNeb.p);
    gl.bindVertexArray(vazio);
    let u = pNeb.u;
    gl.uniform2f(u.uTela, W, H);
    gl.uniform1f(u.uTempo, tempo); gl.uniform1f(u.uRola, scrollY / H * 0.22);
    gl.uniform1f(u.uForca, 1 - 0.4 * arco + (forcaDe(ondas[0]) + forcaDe(ondas[1])) * 0.3);
    gl.uniform3fv(u.uA, cA); gl.uniform3fv(u.uB, cB);
    gl.uniform3f(u.uObj, ox, oy, max(240, min(W, H) * 0.5));
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, tela.width, tela.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(pCopia.p);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // estrelas
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(pEst.p);
    u = pEst.u;
    gl.uniform2f(u.uTela, W, H); gl.uniform1f(u.uCam, cam); gl.uniform1f(u.uD, D);
    gl.uniform1f(u.uVel, parado ? 0 : 240 * Math.tanh((abs(vel) * 0.09 + (1 - monta) ** 2 * 160) / 240)); gl.uniform1f(u.uTempo, tempo);
    gl.bindVertexArray(vEst);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, NE);
    gl.disable(gl.BLEND);

    // escultura
    if (!dados[0]) return;
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(pBloco.p);
    u = pBloco.u;
    gl.uniform1f(u.uT, a === b ? 0 : t); gl.uniform1f(u.uN, N); gl.uniform1f(u.uTempo, tempo);
    gl.uniform1f(u.uMonta, monta); gl.uniform1f(u.uD, D);
    // brilho e raio do voo mudam com k, mas só pesam com blocos no ar: na virada de k ninguém voa
    gl.uniform1f(u.uBrilho, W < 900 ? [0.8, 0.36, 0.5, 0.5][k] : 0.8);
    gl.uniform1i(u.uFA, a); gl.uniform1i(u.uFB, b);
    gl.uniformMatrix3fv(u.uRA, false, pa.R); gl.uniformMatrix3fv(u.uRB, false, pb.R);
    gl.uniform4fv(u.uGira, a === b ? [0, 1, 0, 0] : giroEntre(pa.R, pb.R, k));
    gl.uniform1f(u.uVida, parado ? 0 : 1);
    gl.uniform1f(u.uRespiro, a === b ? 0 : arco * 55);
    gl.uniform3f(u.uPA, est[a].x, pa.y, 0); gl.uniform3f(u.uPB, est[b].x, pb.y, 0);
    gl.uniform4f(u.uSA, est[a].s, dados[a].cel, dados[a].fundo, 0);
    gl.uniform4f(u.uSB, est[b].s, dados[b].cel, dados[b].fundo, 0);
    gl.uniform4fv(u.uMA, pa.m); gl.uniform4fv(u.uMB, pb.m);
    gl.uniform3f(u.uVoo, min(W * 0.56, 560), H * 0.8, W < 900 ? (k ? 230 : 60) : 140);
    gl.uniform2f(u.uTela, W, H);
    gl.uniform4f(u.uPont, ponto.x, ponto.y, ponto.f * (fino ? 0.6 : 0.8), fino ? 64 : 52);
    gl.uniform2fv(u["uPulso[0]"], ondas.flatMap((o) => [o.r, forcaDe(o)]));
    gl.uniform3fv(u["uPulsoCor[0]"], ondas.flatMap((o) => o.cor)); gl.uniform3fv(u.uContra, cC); gl.uniform3fv(u.uHub, HUB);
    gl.bindVertexArray(vaoDe(a, b));
    gl.drawElementsInstanced(gl.TRIANGLES, 18, gl.UNSIGNED_SHORT, 0, desenhados);
    gl.bindVertexArray(null);
  }

  // qualidade adaptativa: se os quadros atrasam, baixa a resolução. Se baixar não ajudar (aparelho
  // travado em 30 quadros/s para poupar bateria), devolve a nitidez e não tenta de novo.
  let soma = 0, conta = 0, mediaAntes = 0, dprAntes = 0, fixo = false;
  function vigiar(ms) {
    if (monta < 1 || ms > 200) return;
    soma += ms; conta++;
    if (conta < 50) return;
    const media = soma / conta;
    if (mediaAntes && media > mediaAntes * 0.92) { tetoDpr = dprAntes; fixo = true; medir(); }
    mediaAntes = 0;
    if (!fixo && media > 23 && tetoDpr > 1) {
      mediaAntes = media; dprAntes = tetoDpr;
      tetoDpr = max(1, tetoDpr - 0.5); medir();
    }
    soma = conta = 0;
  }

  function quadro(t) {
    rq = 0;
    const ms = antes ? t - antes : 16;
    antes = t;
    if (tela.clientWidth !== W || tela.clientHeight !== H) medir();
    passo(min(ms, 50) / 1000);
    desenhar();
    if (parado) return;
    vigiar(ms);
    if (!document.hidden) rq = requestAnimationFrame(quadro);
  }
  const pedir = () => { if (!rq) { rq = requestAnimationFrame(quadro); } };

  tela.addEventListener("webglcontextlost", (e) => { e.preventDefault(); cancelAnimationFrame(rq); rq = 1; desistir(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { antes = 0; pedir(); } });
  if (parado) ["scroll", "resize"].forEach((t) => addEventListener(t, pedir, { passive: true }));

  medir();
  const img = new Image();
  img.onload = () => {
    dados[0] = empacotar(mascote(img));
    window.__kzgl = true;
    doc.classList.add("gl");
    pedir();
    // as outras formas são esculpidas depois, uma por vez, sem travar a abertura
    const fontes = document.fonts && document.fonts.load
      ? Promise.race([Promise.all([document.fonts.load('800 40px "Geist"', "KAZIDE"), document.fonts.load('600 40px "Geist"', "F8")]), new Promise((r) => setTimeout(r, 2500))]).catch(() => {})
      : Promise.resolve();
    fontes.then(() => {
      let i = 1;
      const proxima = () => {
        if (i >= FORMAS.length) return;
        dados[i] = empacotar(FORMAS[i].cria());
        i++;
        if (parado) pedir();
        setTimeout(proxima, 60);
      };
      setTimeout(proxima, 200);
    });
  };
  img.onerror = desistir;
  img.src = window.KZ_MASCOTE;
})();
