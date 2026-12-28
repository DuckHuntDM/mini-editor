# Perfil de uma skill de edição

`skills/<id>/perfil.json` diz ao Mini Editor como trabalhar com os vídeos de uma skill. É só dado: nenhum código é executado. Todos os campos são opcionais, menos `nome`. Medidas em pixels do vídeo, tempos em segundos.

Depois de escrever, confira com `node tools/perfil.mjs <id>`. Um campo desconhecido ou fora do limite é recusado com a explicação.

```json
{
  "v": 1,
  "nome": "Reels da Marca",
  "descricao": "Insert em cima, pessoa embaixo, headline vermelha.",
  "clientes": ["MARCA EXEMPLO"],
  "videos": ["REELS"],
  "formato": [1080, 1920],
  "painel": {
    "abas": ["Skill", "Projeto", "Efeitos"],
    "abaEsquerda": "Texto",
    "fechados": ["Masterização do som final"],
    "larguras": { "esquerda": 33, "programa": 26, "timeline": 40 }
  },
  "area": "reels",
  "cores": ["#f22423", "#ffffff"],
  "legenda": { "fam": "Montserrat", "tam": 50, "peso": 600, "cor": "#ffffff", "estilo": "sombra", "y": 1390, "yInsert": 962 },
  "camera": {
    "livre": { "za": 1.0, "zb": 1.1, "ty": 780 },
    "insert": { "z": 1.0, "ty": 1330 },
    "gancho": { "z": 1.0, "ty": 1310, "rel": 330 }
  },
  "insert": { "x": 0, "y": 0, "w": 1080, "h": 960, "borda": 60 },
  "graficos": [
    { "nome": "Headline", "g": "headline_ads", "dados": { "texto": "Primeira frase", "tam": 52, "cor": "#f22423" }, "y": 780, "dur": 5, "gancho": true }
  ],
  "transicoes": { "favoritas": ["zoom-in", "whip-esq"], "aviso": "No máximo uma a cada três cortes." },
  "etapas": [
    { "titulo": "Gancho", "itens": ["Headline cheia desde o primeiro quadro", "Sem legenda durante a headline"] },
    { "titulo": "Legenda", "aba": "Texto", "itens": ["Nomes e termos técnicos conferidos"] }
  ],
  "exigir": true
}
```

| Campo | O que faz |
|---|---|
| `clientes` | Pastas de cliente que usam esta skill. O vídeo dentro delas já abre com o perfil. |
| `videos` | Começo do nome da pasta do vídeo. Serve para separar duas skills do mesmo cliente; ganha o começo mais longo. |
| `formato` | Largura e altura, usadas ao criar projetos com `--skill`. |
| `painel.abas` | Modo Premiere: ordem das abas de cada janela. A primeira da lista já vem aberta. Opções: `Skill`, `Projeto`, `Efeitos`, `Epidemic Sound`. O modo CapCut usa a ordem dele. |
| `painel.abaEsquerda` | Modo Premiere: `Controles de efeito`, `Texto` ou `Original` (aparece como Origem). |
| `painel.fechados` | Grupos que começam recolhidos em Controles de efeito, pelo título. |
| `painel.larguras` | Só `timeline` vale hoje, no modo Premiere: altura em % da janela. O que a pessoa arrastar depois fica guardado por skill e por modo. |
| `area` | Área segura que já abre ligada: `shorts`, `reels`, `tiktok` ou `todas`. |
| `cores` | Cores oferecidas em todo seletor de cor (até 16). |
| `legenda` | `fam` (Montserrat, Poppins, Roboto, Lora), `tam`, `peso`, `cor`, `corFundo`, `estilo` (sombra, contorno, caixa), `anim` (vazio, pop, sobe), `y`, `yInsert` (altura quando há insert), `sombra`, `sombraOp`, `caixaAlta`, `oculta`. |
| `camera` | Zoom automático. `livre`: `za` e `zb` se alternam por frase. `insert` e `gancho`: `z` fixo. `ty` é a altura do rosto na tela. No gancho, `rel` é a distância do rosto até o fim da headline. |
| `insert` | Onde entra um insert novo. `borda` suaviza a borda de baixo. Precisa de `x`, `y`, `w` e `h`. |
| `graficos` | Botões prontos na aba Skill. `g` é o tipo e `dados` são os campos dele (lista `CAMPOS` em `web/graficos.js`). `gancho: true` marca a headline, que manda na câmera do gancho. Nome animado (`lower`): `nome`, `cargo`, `cor`, `corNome`, `fundo` (com cor, vira cartão), `filete`, `fam`. Botão de seguir (`seguir`): `nome`, `arroba`, `foto` (arquivo na pasta da skill), `cor`, `fundo`, `corNome`, `anel`. |
| `transicoes` | `favoritas` aparecem primeiro e entram no rodízio automático (chaves de `TRANSICOES` em `web/fx.js`). `aviso` é a regra da skill. |
| `etapas` | Lista de conferência, na ordem de trabalho. `aba` põe um botão que leva ao painel certo. As marcações ficam salvas no projeto. |
| `exigir` | Com `true`, exportar com itens sem marcar mostra um aviso antes. |

## Como escrever um bom perfil
- Só o que está na skill. Não invente medida nem regra.
- `etapas` é para o que uma pessoa confere olhando o vídeo. Passos que só o Claude faz (transcrever, baixar, renderizar) ficam de fora.
- Frases curtas, que dê para responder "sim" ou "não".
- O perfil não altera um projeto que já existe: legenda e câmera só mudam quando a pessoa clica em Aplicar.

## Criar projetos já com o estilo
```powershell
python tools/criar_projeto.py "C:/caminho/do/VIDEO 01" --modelo livre --skill <id> --fonte "bruto.mp4" --nome "VIDEO 01"
```
