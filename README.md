# Mini Editor

**Um mini editor para você não gastar tokens à toa quando o Claude edita vídeos para você.**

O Claude monta a primeira versão do vídeo. Aí falta trocar uma imagem, acertar uma legenda ou mudar uma transição, e cada pedido desses gasta tokens e tempo. Aqui você faz esses ajustes na mão, em uma timeline, e exporta o MP4.

É um editor local para vídeos curtos: legendas, inserts, câmera com keyframes, estabilização, correção de cor, blur de rosto editável, transições com som, tratamento de áudio e fila de exportação. Roda no seu PC, no navegador, sem enviar os vídeos para lugar nenhum. A interface é toda em português.

## Faça o seu fork
Este projeto nasceu do fluxo de trabalho de um editor. A ideia é cada pessoa criar o próprio fork e adaptar ao seu jeito de editar:

1. Clique em **Fork**, no alto desta página, e clone a sua cópia.
2. Instale e abra o editor (abaixo).
3. Abra a pasta no Claude Code e peça as mudanças: formatos, cores, fontes, gráficos, atalhos, organização das pastas.

Lugares bons para começar: `skills/<id>/perfil.json` (estilo da sua skill), `config.json` (pastas e clientes), `web/graficos.js` (gráficos e textos), `web/fx.js` (transições), `web/estilo.css` (aparência) e `AUTO`/`LEG` em `tools/criar_projeto.py` (câmera e legenda de cada formato).

## Importar a sua skill de edição
Se você já edita com uma skill do Claude, o editor se adapta a ela:

1. Na tela inicial, em **Skills de edição**, importe o arquivo (`.skill`, `.zip`, `.plugin`) ou a pasta da skill.
2. Clique em **Adaptar com o Claude**, copie o pedido e cole no Claude Code. Ele lê a skill uma vez e escreve o perfil.
3. Abra um vídeo. A aba **Skill** traz a conferência na ordem da skill, os gráficos prontos e os botões para aplicar a legenda e a câmera dela. As abas, as cores, o espaço do insert e as transições também seguem a skill.

O perfil é só um arquivo de dados (`skills/<id>/perfil.json`), explicado em `docs/perfil.md`. O editor não executa nenhum script da skill, e a pasta `skills` não vai para o GitHub. Importe só skills de quem você confia, porque o Claude vai ler o texto delas.

## Usar com o Claude
O melhor jeito é a sua skill montar o projeto e exportar pelo próprio editor, em vez de renderizar por código e converter depois. Assim o MP4 e o projeto que você abre são a mesma coisa:

1. `tools/criar_projeto.py` cria a pasta `EDITOR`;
2. `python tools/blur_projeto.py "<pasta EDITOR>"` lista os inserts e, com o nome deles, põe blur editável nos rostos;
3. `node render.mjs "<pasta EDITOR>" INI FIM` testa um trecho, e sem os tempos exporta o vídeo inteiro.

Para começar mais simples, peça ao Claude para, no fim de cada edição, gerar também o projeto editável. Um pedido que funciona como ponto de partida:

> Leia `tools/criar_projeto.py`. Depois de editar o vídeo, escreva um `mapa.json` com os cortes, as legendas, os zooms e as imagens que você usou e gere a pasta `EDITOR` dentro da pasta do vídeo.

Exemplo de `mapa.json`, com tempos em segundos do vídeo final:

```json
{
  "segs": [[0.5, 60, "bruto.mp4"], [4.0, 60, "bruto.mp4"]],
  "legendas": [[0, 2, "Primeira frase"], [2, 4, "Segunda frase"]],
  "zooms": [[2, 4, 1.12]]
}
```

Cada item de `segs` é `[início no bruto em segundos, duração em quadros (30 por segundo), arquivo]`. Com o `mapa.json` e o bruto na pasta do vídeo:

```powershell
python tools/criar_projeto.py "C:/caminho/do/VIDEO 01" --modelo livre --fonte "bruto.mp4" --nome "VIDEO 01"
```

O vídeo passa a aparecer em "Projetos editáveis" na tela inicial. Os outros campos do `mapa.json` estão descritos na função `mapa` do próprio script.

## Instalar (Windows)
Precisa de [Node.js](https://nodejs.org) 22 ou mais novo, [FFmpeg](https://ffmpeg.org) no PATH, Python 3 e um navegador Chromium (Chrome ou Edge).

```powershell
npm install
pip install -r requirements.txt
npm start
```

Se aparecer `module 'cv2' has no attribute 'CascadeClassifier'`, o OpenCV instalado é o 5, que não serve. Rode `pip install "opencv-python>=4.6,<5"` e abra o editor de novo.

Na primeira vez o editor cria `config.json` a partir de `config.exemplo.json`. Em `raizes`, coloque a pasta onde ficam os seus clientes. A organização esperada é `raiz/CLIENTE/MÊS/VÍDEO`, e um vídeo aparece na tela inicial quando o arquivo tem "EDITADO" ou "EDIT" no nome.

O Python serve para recuperar vídeos prontos, seguir e borrar rostos, estabilizar, alongar música e tratar o áudio. O painel da Epidemic Sound é opcional e usa a sua própria chave.

## Abrir
Dois cliques em `Abrir Mini Editor.bat`. Ele liga o servidor e abre o editor no navegador (http://localhost:4680). Deixe a janela preta aberta enquanto edita.

O painel do app do Claude não toca som. Para ouvir, use o navegador.

## Atualizar
O botão Atualizar, no alto da janela, procura a versão nova no GitHub e fica azul quando existe uma. Ele mostra o que mudou e só instala depois do clique. O editor salva os projetos abertos, troca os arquivos e reabre sozinho.

Projetos, `config.json`, chave, skills e LUTs não são tocados. Se você mudou o código, o que só você mexeu fica; quando a versão nova muda o mesmo arquivo, a tela avisa e a sua cópia vai para `versoes-anteriores` (ficam as três últimas). Se a versão nova não abrir, ele volta para a anterior.

Fez um fork? Coloque `"atualizaDe": "seu-usuario/seu-repositorio"` no `config.json` para receber as versões do seu. Em pasta clonada com git, o botão avança o `main` e nunca passa por cima de mudanças suas.

## Tela: modo Premiere ou modo CapCut
O seletor no alto da janela troca as janelas, as cores, os nomes e os atalhos. O projeto é o mesmo: dá para trocar no meio da edição sem perder seleção, cursor ou desfazer, e a escolha fica guardada.

- **Premiere:** Origem, Controles de efeito e Texto à esquerda; Cor Lumetri, Áudio essencial, Skill e Epidemic Sound no meio; Projeto e Efeitos embaixo, ao lado das ferramentas, da timeline e do medidor; Programa à direita. Há uma área de trabalho para vídeo em pé (Vertical) e outra para deitado (Edição). Ctrl + K divide, C é a lâmina, V a seleção.
- **CapCut:** Mídia, Áudio, Texto, Adesivos, Transições, Legendas, Filtros e Câmera à esquerda; Player no meio; propriedades com deslizantes à direita; timeline na largura toda. Ctrl + B divide, B é a lâmina, A a seleção.

As divisórias podem ser arrastadas (dois cliques voltam ao padrão) e cada modo guarda as suas. O botão direito na timeline abre o menu do bloco, e dois cliques em uma legenda ou gráfico vão direto ao texto. O botão do teclado mostra todos os atalhos do modo em uso. Não usa o Premiere, o CapCut nem plugins deles.

A velocidade vale só para a prévia. O vídeo exportado sai em 1x.

## Vários projetos abertos
Cada projeto abre em uma aba, no alto da janela. O "+" abre outro, Alt + 1 a 9 troca de aba, e cada uma guarda a posição do cursor e o desfazer.

## Exportar e fila de exportação
Exportar mostra o formato, o limite em Mbps e o tamanho aproximado do arquivo. "Mandar para a fila" junta vários projetos, na ordem que você escolher, e exporta um de cada vez em segundo plano. Os formatos ficam em `web/formatos.js`:
- **H.264 alta, redes sociais e leve** usam qualidade constante: gastam MB só onde a imagem pede. A alta sai menor que a exportação rápida sem diferença visível.
- **H.264 exportação rápida**: termina bem antes, com arquivo maior.
- **H.265**, **ProRes 422**, **MP3** e **WAV**.

A estimativa vai se ajustando aos vídeos que você já exportou.

## Cor
Aba Cor: presets, ajustes finos (exposição, contraste, realces, sombras, brancos, pretos, temperatura, saturação e outros) e LUT `.cube`. Vale para o vídeo ou para cada insert, e dá para salvar os seus presets.

## Estabilizar
Em Efeitos, Câmera. Movimento suave ou câmera parada, com o zoom necessário para esconder a borda. Entra antes do "Seguir o rosto".

## Blur de rosto
Selecione o insert e use "Achar rostos" ou "Adicionar blur" em Controles de efeito. O blur é uma máscara por cima do clipe original:
- arraste o contorno amarelo para mover e puxe o quadradinho para o tamanho;
- "Começar no cursor" e "Terminar no cursor" dizem quando ele aparece;
- desligar ou apagar devolve a imagem original. Trocar o arquivo do insert tira o blur, porque o rosto mudou.

O detector pode perder um rosto de lado ou que entra de repente, marcar algo que não é rosto, e não sabe quem é adulto ou criança. Apague o que sobrar e cubra à mão o que faltar. **Assista ao insert inteiro antes de publicar.**

## Nome e botão de seguir animados
Em Efeitos, Gráficos: nome, cargo, foto, cores, estilo e velocidade são editáveis.

## Aplicativo (protótipo, só Windows)
A pasta `app` transforma o editor em um programa com janela própria, sem a janela preta. É uma casca em Rust (Tauri) em volta do mesmo editor, então Node, FFmpeg e Python continuam necessários. Para gerar o seu, com Rust e as ferramentas C++ do Visual Studio instalados: `cargo build --release` dentro de `app`, e copie `app/target/release/mini-editor-app.exe` para a pasta do editor.

## Feedback por voz
Notou algo para melhorar enquanto edita? "Gravar feedback" (Alt + V), fale, e aperte de novo. O editor guarda o projeto, o momento do vídeo e o item selecionado, transcreve no seu PC e junta tudo em `feedback/feedback.md`. Depois é só pedir ao Claude para ler esse arquivo. "Feedbacks" mostra a lista para corrigir, marcar como resolvido ou apagar. A pasta `feedback` não vai para o GitHub.

Precisa de `faster-whisper` (já está no `requirements.txt`) e do modelo de voz, baixado uma vez (cerca de 480 MB): `python tools/ouvir.py --baixar`. Sem ele, o áudio fica guardado do mesmo jeito.

## Trocar um insert
"Substituir arquivo", ou arraste o arquivo novo para cima do insert com Alt. Posição, tempo, cor, animação e transições continuam.

## Alongar a música
Puxe a borda direita da música além do fim. O editor acha a batida e repete um trecho para completar.

## Zoom da timeline
Ctrl + roda do mouse, teclas + e − (Ctrl + e Ctrl − no modo CapCut), ou a barra acima da timeline. No máximo cada quadro fica separado, com a onda da voz em detalhe. "Ver o vídeo inteiro" (tecla \, ou Shift + Z no modo CapCut) mostra tudo.

## Mover blocos
Todo bloco pode ser arrastado: legendas, transições, sons de transição, câmera, gráficos, inserts, vídeo e áudios. Inserts, gráficos e áudios também mudam de trilha, para cima e para baixo. Um pedaço do vídeo (corte antes com a Lâmina):
- solto em cima de outro pedaço: troca a ordem;
- arrastado um pouco para a direita: abre um vazio (tela preta, sem voz) que pode ser apagado com Delete;
- puxado pela borda: encurta ou recupera quadros cortados.
Vídeo e voz andam sempre juntos. O botão de corrente (Mover junto) faz legendas, inserts e efeitos acompanharem o pedaço; a trilha de fundo fica no lugar.

## Só o que está selecionado
Clique em qualquer elemento e o painel mostra apenas os controles dele: insert, legenda, áudio, transição, câmera ou pedaço do vídeo. Com um pedaço do vídeo selecionado, posição, cor e volume da voz valem só para ele. O botão "Vídeo inteiro" (ou um clique num ponto vazio da timeline) abre os ajustes gerais. Na tela, arrastar uma legenda move só ela; com Alt, move todas.

## Partes de um insert
Selecione um insert de imagem e use "Separar texto, imagens e fundo". Cada parte vira um item na lista e pode ser clicada na tela:
- **Texto**: escreva outro, mude fonte, tamanho, cor e destaque (`*entre asteriscos*`);
- **Imagem**: mova, aumente, dê zoom ou troque o arquivo, com o fundo parado;
- **Fundo**: troque ou dê zoom sem mexer no resto.
O arquivo original não muda, e "Voltar ao insert original" desfaz tudo. A leitura do texto usa o leitor do Windows, sem internet: confira os acentos. Texto que faz parte de um print continua sendo imagem. Fica guardado em `pecas`, no item.

## Original
A aba Original toca os arquivos brutos da pasta do vídeo. "Achar a fala do cursor" compara o som e abre o bruto no mesmo ponto. Marque Entrada (I) e Saída (O), escolha o trecho da montagem e use "Substituir trecho" ou "Inserir no cursor". O trecho entra em qualidade total, com a cor do projeto e o volume da voz. As legendas não são refeitas: confira as do trecho.

## Posição do vídeo base
Clique no vídeo na timeline (Ctrl + clique soma pedaços, Shift + clique pega o intervalo) e arraste na tela para reposicionar; a roda do mouse muda o zoom. O painel tem X, Y, Zoom, "Preencher a tela" e "Voltar ao normal". "Separar nos cortes" transforma cada corte da edição em um pedaço. Fica guardado em `base.partes`: `[início, fim, null, { z, x, y, cor, vol }]`.

## Seguir o rosto
Em Efeitos, Câmera. Vale no vídeo inteiro ou, se houver pedaços do vídeo selecionados, só neles, com zoom, suavidade, força e altura do rosto. Na primeira vez o editor procura o rosto (cerca de 5 s por minuto de vídeo) e guarda o resultado. Funciona junto com os outros movimentos. "Posição do rosto" (esquerda, centro ou direita) deixa espaço para um painel ao lado. No vídeo deitado, os efeitos de câmera só param em imagens que tampam a tela toda.

## Área segura
Ao lado dos botões de tocar: YouTube Shorts, Instagram Reels, TikTok ou todas juntas, com os botões e textos de cada app por cima. Só aparece na prévia. As margens são aproximadas, porque os apps mudam; os números estão em `web/areas.js`.

## Transições
O "Volume geral das transições" fica no painel do vídeo e no começo da trilha A2. Ele multiplica o volume de todas.

No painel Efeitos, passe o mouse para ver e ouvir antes de aplicar. Cada transição já vem com som próprio (`web/sons`, gerados por `tools/sons.mjs`), na trilha "Som transições". Dá para mudar o volume e o tom (em semitons, sem mudar a duração), desligar ou trocar por outro efeito nos Controles de efeito. Ao trocar o efeito, o som novo toca na hora e é nivelado para não sair baixo; mudar o tipo da transição volta para o som padrão dela. Todo áudio da timeline tem "Fade no início" e "Fade no fim" separados.

## Cortar
Lâmina (C) divide qualquer item, inclusive o vídeo e a voz, que são cortados juntos. Para tirar um pedaço do vídeo: Seleção (V), clique nele e Delete. O espaço fecha e legendas, inserts, câmera e trilha acompanham. Ctrl+K divide no cursor; Shift+Ctrl+K (ou Shift + lâmina) divide todas as trilhas. Os cortes ficam em `base.partes`, em quadros; o arquivo não é alterado.

## Várias legendas
Ctrl + clique soma, Shift + clique pega um intervalo, Ctrl+A pega todas, e arrastar a partir de um ponto vazio da timeline laça. Mover, apagar e mudar o estilo valem para o grupo.

## Vários elementos na tela
Shift + clique (ou Ctrl + clique) no preview soma ou tira um elemento, e Shift + arrastar laça. Depois, arraste um deles para mover todos, ou use X, Y e Centralizar em Controles de efeito. Também vale para blocos selecionados na timeline. Legendas, trilhas travadas e inserts presos à headline não saem do lugar. Para não levar o fundo junto, o laço no preview não pega inserts. Inserts selecionados na timeline também mudam de posição, zoom e enquadramento juntos, e "Todos no mesmo lugar" alinha todos.

## Tratamento de áudio
Tirar ruído e Tirar reverberação ficam na voz (clique num ponto vazio da timeline) e em cada áudio. Rodam neste PC, sem internet (`tools/tratar_audio.py`). A masterização vale para o som final (voz, trilha e efeitos), entra só na exportação e pode ser ouvida antes no mesmo painel.

## Gráficos de aula
Em Efeitos há Selo de capítulo, Etiqueta de imagem e Cartão de lista, todos com texto editável. Um item no espaço de insert pode usar o fundo Céu de estrelas ou Galáxia (`web/galaxia-padrao.jpg`; um `web/galaxia.jpg` seu tem preferência) e o movimento "Cresce com a moldura".

## Animações cinéticas
Em Efeitos há nove peças animadas, todas editáveis em Controles de efeito: Frase cinética, Rolo de palavras, Contador, Barra de progresso, Fundo com luz, Recorte animado (com uma foto sua), Faixa que se desenha, Círculo (troca de cena ou toque) e Grade e detalhes. Na Frase cinética, `*palavra*` põe na caixa e `_palavra_` usa a cor de destaque. A fonte Inter Tight vem junto (licença em `web/fontes/OFL-InterTight.txt`).

## Epidemic Sound
"Minha biblioteca" lê `Documentos\Epidemic Sound`. "Buscar online" usa a conexão oficial (MCP): crie a chave em epidemicsound.com, Conta → API keys, e cole no painel. Ela fica criptografada pelo Windows em `epidemic.chave` e só abre neste usuário. O que você usa é copiado para `EDITOR\midia`.

## Projeto
Fica em `<pasta do vídeo>\EDITOR\projeto.json`. `projeto.original.json` guarda a versão de antes do primeiro ajuste. O vídeo exportado sai na pasta do vídeo como `<nome> - EDITOR.mp4` e nunca sobrescreve outro.

- `tools/criar_projeto.py` gera a pasta `EDITOR` a partir da pasta de trabalho de uma automação. Formato fora dos modelos usa `mapa.json` com `--modelo livre`; os campos estão no próprio script.
- `base.segs` aceita vários brutos: `[início_s, quadros, "../bruto.MOV"]`. A base é remontada no cache na primeira abertura; os brutos precisam continuar na pasta do vídeo.
- `base.partes` são `[quadro_inicial, quadro_final]` na ordem da montagem; `[0, n, "v"]` é um vazio. `base.extras` são trechos trazidos dos brutos (`src`, `a` em segundos, `n` quadros, `q` quadro onde entram no fim da base): só acrescente, nunca apague nem reordene.
- Vídeos antigos: botão na tela inicial (`tools/recuperar.py`).
- Exportar sem abrir a tela: `node render.mjs "<pasta EDITOR>" [inicio_s fim_s]`

Pastas de clientes: `raizes` em `config.json`. A tela inicial separa os projetos por cliente, pela primeira pasta dentro de `CLIENTES`; o nome mostrado e a ordem ficam em `clientes`. Pasta nova fora da lista aparece com o próprio nome. A pasta `cache` pode ser apagada com o editor fechado; ela é refeita quando precisar.

Em cada cliente, `modelo` (`rls`, `ads` ou `organico`) é opcional e diz ao recuperador qual formato de vídeo procurar. A cor (`tools/assets/grade.cube`) e a assinatura (`tools/assets/nome.png`) da sua marca também são opcionais e não vêm no repositório; sem `grade.cube`, o vídeo pronto abre como base única.

## Segurança
O servidor só atende neste computador (127.0.0.1). `config.json`, a chave da Epidemic Sound, as skills importadas, os projetos e os vídeos estão no `.gitignore`.

## Licença
Código sob licença MIT (`LICENSE`). Itens de terceiros:
- `web/fontes/Poppins-SemiBold.ttf`: fonte Poppins, SIL Open Font License 1.1 (`web/fontes/OFL.txt`).
- `tools/assets/yunet.onnx`: detector de rosto YuNet, do OpenCV Zoo, licença MIT (`tools/assets/yunet-LICENSE.txt`).
- `tools/assets/haar.xml`: detector de rosto do OpenCV, Intel License (texto no próprio arquivo).
- `mediabunny`: instalado pelo npm, com licença própria.

As transições e os sons foram recriados do zero (`web/fx.js`, `tools/sons.mjs`). Projeto independente, sem vínculo com Adobe, Mister Horse ou Epidemic Sound.
