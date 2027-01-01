<p align="center">
  <img src="docs/assets/terminus-logo.svg" alt="terminus Logo" width="200">
</p>

<h1 align="center">terminus</h1>

<p align="center">
  <strong>Ambientes Alpine Linux descartáveis no browser.</strong><br>
  Sem backend. Sem conta. Build local.<br>
  Abres a página → Boot → shell no convidado → Destroy Session.
</p>

<p align="center">
  <a href="https://github.com/had-nu/terminus/actions">
    <img src="https://img.shields.io/badge/build-passing-brightgreen?style=flat-square" alt="Build">
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-AGPL--3.0-blue?style=flat-square" alt="License">
  </a>
  <a href="docs/SPEC.md">
    <img src="https://img.shields.io/badge/SPEC-v0.2-informational?style=flat-square" alt="Spec">
  </a>
  <a href="docs/spec/README.md">
    <img src="https://img.shields.io/badge/docs-friendly-blueviolet?style=flat-square" alt="Friendly Spec">
  </a>
</p>

---

## v0.2.0 — Forge

O terminus é uma máquina virtual Alpine Linux descartável no navegador,
executada num Web Worker através de v86/WebAssembly. O ambiente arranca sob
pedido, sem backend, conta ou relay de rede.

| Funcionalidade | Forge |
|---|---|
| Linux Essentials | BusyBox, edição com vi, hashing, hex, strings e utilitários de shell |
| Digital Forensics | Perfil opcional com file, nano, jq e OpenSSL, instalados de APKs assinados offline |
| Terminal | Modo simples ou interativo com xterm.js, TTY, Ctrl+C e histórico da sessão |
| Ficheiros | Importação/exportação explícita até 1 MiB, SHA-256 e cópias na RAM do convidado |
| Desempenho | 128 ou 256 MiB de memória guest; assets imutáveis com caminhos por hash |

O descarte elimina o estado ativo da VM e os buffers da aplicação, mas não
constitui eliminação forense de caches, swap ou registos do dispositivo.
Não utilizar para executar malware nem tratar evidências sensíveis num
computador que não se controla.

## Quickstart

Requisitos de build: Bash, Python 3, curl, tar e coreutils. Não é necessário
Docker, npm, root ou instalar uma VM no host.

```bash
git clone https://github.com/had-nu/terminus.git
cd terminus
git switch develop
./terminus.sh build
./terminus.sh dev
```

Abre `http://127.0.0.1:5173/apps/web/index.html` e escolhe **Boot**.
O servidor local publica apenas os recursos necessários e escuta apenas
na interface de loopback.

```sh
cat /etc/alpine-release
uname -m
ls -la /proc/self/fd
cat /proc/meminfo
```

Para parar, escolhe **Destroy Session**. É possível cancelar o arranque
ou destruir uma sessão ocupada; o conteúdo do terminal é limpo.
Para reconstruir os artefactos, `./terminus.sh clean && ./terminus.sh build`.

## Transferência de ficheiros

Depois de Boot, abre **Local file transfer**. Seleciona o ficheiro e
**Stage import**; no terminal executa:

```sh
forge import
ls -l /work/inbox
sha256sum /work/inbox/ficheiro.bin
```

A cópia importada fica em modo de leitura no convidado. Para editar, cria
uma cópia de trabalho, ou gera um documento novo com **Interactive terminal**.

```sh
cp /work/inbox/ficheiro.bin /work/outbox/copia.bin
vi /work/outbox/notas.txt
```

Para exportar, escolhe **Arm export** e executa
`forge export /work/outbox/notas.txt`. Confirma a dimensão e SHA-256, e
clica **Download file**. O ficheiro é descarregado no dispositivo local.
Guarda as saídas antes de destruir a sessão.

Ver [Forge](docs/forge.md) para limites, arquitetura, testes e riscos.

---

## Como funciona (30 segundos)

```
┌─────────────────────────────────────────────────────────────┐
│                      O TEU BROWSER                           │
│  ┌──────────────────┐         ┌──────────────────────────┐  │
│  │  Main Thread     │         │  Web Worker (isolado)    │  │
│  │  (UI / JS + xterm opcional) │ ←──→    │  v86 (x86 → WASM JIT)    │  │
│  │                  │ postMsg │  Alpine kernel + initrd  │  │
│  └──────────────────┘         │  serial console (ttyS0)  │  │
│                               └──────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

- **Main thread** = só UI. HTML/CSS/JavaScript, botões, estado de sessão e xterm.js sob pedido.
- **Web Worker** = runtime Linux completo. Kernel 32-bit, userspace Alpine, serial bridge.
- **Comunicação** = `postMessage` / `MessageChannel` (protocolo tipado em `packages/protocol`).
- **Persistência de sessão** = nenhuma na aplicação; não constitui garantia de apagamento seguro no host.

---

## Requisitos

| Requisito | Mínimo |
|-----------|--------|
| Browser | Chromium testado; outros browsers por validar |
| WASM | Sim (todos os browsers modernos) |
| SharedArrayBuffer | **não necessário** (v86 não usa) |
| COOP/COEP headers | **não necessário** |
| Memória RAM | 128 ou 256 MiB de memória guest + overhead do browser |
| Rede | Assets locais no arranque; sem relay de rede do convidado |

> **Nota:** v86 emula **x86 de 32-bit apenas** (Pentium 4-class). O Alpine `x86` (i686) é a porta suportada — não x86_64.

---

## Scripts disponíveis

Para correr os testes, instala Playwright e Chromium num ambiente Python: `python3 -m pip install playwright==1.62.0` e `python3 -m playwright install chromium`. Em sistemas com Python gerido, usa um venv.

| Comando | O que faz |
|---------|-----------|
| `./terminus.sh` | Build se necessário + dev server (default) |
| `./terminus.sh build` | Constrói tudo: rootfs + initramfs + vendor v86 (pins sha256) |
| `./terminus.sh dev` | Servidor estático em `http://localhost:5173` |
| `./terminus.sh test` | Corre testes de prompt (Playwright + Chromium) |
| `./terminus.sh clean` | Remove artefactos de build |
| `npm run build:p0` | Alias para build completo (rootfs + runtime) |
| `npm run build:rootfs` | Só rootfs/initramfs (fetch Alpine + assemble) |
| `npm run build:runtime` | Só vendor v86 + BIOS (arquivo npm com SHA-512 fixo) |
| `npm run dev` | Servidor estático local com allowlist e CSP |
| `npm run test:p0` | Headless test (Playwright + Chromium) — evidência de boot |

Os scripts de build são **reprodutíveis**:
- Pins de versão + SHA-256/SHA-512 no topo de cada script
- Falham se o hash não bater (supply-chain protection)
- Artefactos gerados em `runtime/` (gitignored — reconstrói com `./terminus.sh build`)

---

## Estrutura do projeto

```
terminus/
├── terminus.sh              # Launcher único (build, dev, test, clean)
├── apps/web/                # Forge: interface vanilla e terminal xterm opcional
├── runtime/
│   ├── alpine/              # Kernel, initramfs, rootfs, BIOS (reconstruídos pelos scripts)
│   ├── wasm/                # v86 runtime (vendored, pinned)
│   └── filesystem/          # P2: base imutável + overlay CoW
├── packages/
│   ├── protocol/            # Mensagens tipadas main↔worker
│   ├── session/             # Lifecycle NEW → DESTROYED
│   └── terminal/            # xterm wiring (P1)
├── recipes/                 # 6 environment.yaml declarativos (D-003)
├── docs/
│   ├── spec/README.md       # Spec amigável (este ficheiro em formato legível)
│   ├── SPEC.md              # Spec técnica completa (local, gitignored)
│   ├── architecture.md      # Arquitectura P0
│   ├── benchmarks.md        # Métricas medidas
│   ├── reproducibility.md   # Pins, scripts, como verificar
│   ├── spike-p0.md          # Relatório do spike comparativo (v86 vs c2w)
│   └── evidence/            # JSON + screenshot do boot P0
├── scripts/
│   ├── build-rootfs.sh      # Fetch Alpine + verify + initramfs
│   ├── build-runtime.sh     # Vendor v86 + BIOS
│   └── dev.sh               # Servidor estático (legacy)
├── .github/workflows/       # CI: build + smoke test
├── LICENSE                  # AGPL-3.0
├── package.json             # Workspaces + scripts
└── scripts/test-browser.py  # Testes reais em Chromium
```

---

## Roadmap (milestones)

| Fase | Entregável | Estado |
|------|------------|--------|
| **P0** | Runtime feasibility — v86 → Alpine → shell em worker | Done |
| **P1** | Terminal — plain + xterm.js + stdin/stdout bridge | Forge |
| **P2** | Filesystem — base imutável + overlay CoW + reset | Planeado |
| **P3** | Package management — pacote offline limitado | Forge |
| **P4** | File transfer — cópias locais, SHA-256, 1 MiB | Forge |
| **P5** | Resource controls — RAM, buffers e timeout; quotas guest futuras | Parcial em Forge |
| **P6** | Security review + threat model | Planeado |
| **P7** | Public beta — site, docs, exemplos | Planeado |

---

## Documentação

| Ficheiro | Para quê |
|----------|----------|
| [`docs/spec/README.md`](docs/spec/README.md) | **Começa aqui** — visão geral legível (o que é, como funciona, receitas, decisões, métricas, roadmap) |
| [`docs/SPEC.md`](docs/SPEC.md) | Spec técnica completa — decisions log, open questions, Appendix A–C (local, gitignored) |
| [`docs/architecture.md`](docs/architecture.md) | Arquitectura P0 (diagramas, data flow, decisões locked) |
| [`docs/benchmarks.md`](docs/benchmarks.md) | Métricas medidas (payload 13.7 MiB, boot ~31s, 256 MB RAM) |
| [`docs/reproducibility.md`](docs/reproducibility.md) | Pins sha256, scripts, como verificar |
| [`docs/spike-p0.md`](docs/spike-p0.md) | Spike comparativo v86 vs container2wasm (evidência D-006) |
| [`docs/evidence/`](docs/evidence/) | `p0-v86-evidence.json` + `p0-v86-terminal.png` (boot real) |

---

## Distribuição estática

`./terminus.sh package` gera `dist/terminus-static.zip`, com assets, hashes e políticas HTTP para alojamento numa origem independente. Ver [deployment](docs/deployment.md). A publicação é manual e não executa código no servidor.

## Segurança e desempenho

Ver [revisão técnica](docs/security-performance.md), [benchmarks](docs/benchmarks.md) e [reprodutibilidade](docs/reproducibility.md).

## Contribuir

1. Lê a [`docs/spec/README.md`](docs/spec/README.md) — visão geral.
2. A spec técnica (`docs/SPEC.md`) é a **fonte de verdade** — decisões, open questions, apêndices.
3. Branches: `develop` = integração; `main` = releases; `feat/*` por feature (git-flow).
4. Commits: **Conventional Commits** (`feat:`, `fix:`, `docs:`, `chore:`).
5. CI: `.github/workflows/build.yml` reconstrói artefactos e corre testes de browser.
6. PRs contra `develop`; merge `--no-ff`.

---

## Licença

**AGPL-3.0** — ver [`LICENSE`](LICENSE) e decisão [D-007](docs/SPEC.md#d-007).

Binários vendored mantêm as suas licenças:
- **v86** © copy.sh — BSD-2-Clause (`runtime/wasm/LICENSE.v86`)
- **Alpine Linux** © Alpine contributors — GPL-2.0 (kernel) / MIT-ish (userland)