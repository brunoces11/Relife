## PRIORIDADE: aplicação imediata das alterações na instância em execução (obrigatório)

- Toda tarefa que alterar a aplicação deve terminar nesta ordem: implementar, verificar e revisar o diff; fazer commit e push; aplicar as alterações à instância local já em execução e verificar o resultado. A atualização da aplicação em execução é a última etapa operacional, após o push e antes da resposta final. Salvar arquivos e fazer push, por si só, não atualiza um processo em execução.
- Para novas inicializações locais, a URL padrão é `http://127.0.0.1:18878/`, com escuta somente em `127.0.0.1`. Se a porta 18878 estiver ocupada por outro serviço, use exclusivamente o fallback `http://127.0.0.1:18879/`. Se ambas estiverem ocupadas, informe o conflito; não encerre serviços alheios nem escolha outra porta silenciosamente. Essa convenção é local e não altera portas ou domínios de VPS e containers.
- Antes de iniciar ou atualizar, descubra programaticamente os processos vinculados à pasta absoluta deste checkout: confira caminho do executável, linha de comando e, quando necessário, diretório de trabalho; relacione processos pais e filhos com as portas realmente em escuta. No Windows, use `Get-CimInstance Win32_Process` e `Get-NetTCPConnection`, com as permissões necessárias. Não identifique um serviço apenas pelo nome `python`, pela porta padrão ou pela resposta HTTP.
- Se já existir uma instância deste checkout, derive a URL da escuta real e atualize essa mesma instância, preservando sua porta, ambiente, caminhos de dados e opções de inicialização. Não abra uma segunda instância nem migre a porta apenas para seguir o padrão. A porta pode diferir do padrão em sessões existentes; não dependa de o usuário informar a URL quando ela puder ser descoberta pelo processo. Se houver várias instâncias plausíveis ou vínculo ambíguo com o checkout, investigue e só então consulte o usuário.
- Depois de cada modificação da aplicação e do push, aplique automaticamente a versão à instância local em execução: use hot reload quando suficiente; se for necessário reiniciar ou executar um rebuild, faça isso sem aguardar novo pedido ou confirmação. A autorização inclui parar e iniciar novamente os processos locais desta aplicação e fechar e reabrir sua conexão com o banco embutido, preservando dados, porta, ambiente, diretório e opções de inicialização. Identifique previamente como recriar o processo e confirme que o encerramento não atinge outros serviços; tente primeiro o encerramento gracioso e aguarde a saída antes de iniciar o substituto. Se ele falhar, está autorizado o encerramento forçado apenas dos processos comprovadamente pertencentes a esta instância, após avaliar o risco aos dados e confirmar que nenhum serviço independente será atingido; não o use se houver risco relevante não autorizado. Em seguida, inicie a aplicação e verifique que a nova versão está servida. Não deixe de concluir essas etapas apenas por falta de um novo pedido do usuário.
- Preserve serviços independentes de banco, containers, volumes e demais processos. Essa autorização não inclui apagar, recriar ou restaurar dados, executar seed, alterar configuração crítica nem atualizar VPS automaticamente.
- Verifique `/health`, `/ready`, o HTML e os recursos alterados na URL descoberta, confirmando que correspondem à versão pretendida. Recarregue a página ativa e confira o comportamento modificado na interface, quando houver acesso. Se a verificação revelar uma correção necessária, corrija, valide, faça outro commit e push e reaplique a atualização.
- Na resposta final, confirme o método de atualização ou reinicialização efetivamente executado, a URL verificada e se a versão solicitada está servida; confira também a interface quando houver acesso. Nunca afirme que o usuário pode ver a mudança sem evidência. Se a atualização ou a verificação não for possível, identifique a causa, informe expressamente a pendência e a ação necessária, e declare qualquer limitação de acesso à interface.

# Contexto do projeto

O arquivo `CONCEITO_RELIFE.TXT`, na raiz do projeto, é a referência principal para o conceito e o escopo da aplicação. Consulte-o e respeite especialmente a ontologia e as regras de código, identificação e nomenclatura das pessoas ao analisar ou implementar funcionalidades relacionadas.

## Regra numérica: orientação posterior do usuário

- Após informar que a confiança ficou abaixo de uma regra N, uma ordem posterior clara como “execute agora”, “prossiga” ou “execute mesmo assim” autoriza continuar a tarefa no escopo solicitado, sem exigir que N seja atingido ou que a regra seja dispensada pelo nome.
- Mantenha a avaliação de riscos, as verificações e as autorizações específicas exigidas para impactos destrutivos ou riscos relevantes não autorizados.

## Commit e push automáticos (full push commit obrigatório)

- Está explicitamente autorizado e é obrigatório, ao final de cada tarefa solicitada pelo usuário que alterar arquivos deste projeto, executar automaticamente o commit e o push para o GitHub, sem pedir nova confirmação. Esta autorização inclui alterações de código, configurações e documentação.
- Conclua a implementação, execute as verificações pertinentes e revise o diff antes do commit. Depois do full push commit, aplique e verifique a versão na instância local em execução como última etapa operacional, conforme a regra de prioridade no início deste arquivo.
- O full push inclui automaticamente todas as alterações dos arquivos já versionados, inclusive preexistentes, `images/` e `data/base-compartilhada/graph/relife.rl`. Não escolha nem omita arquivos por avaliação do LLM. Inclua também arquivos novos não ignorados, exceto novos arquivos em `data/` e `.codex-attachments/` (bancos de testes, backups e anexos da conversa); essas exclusões são fixas e não excluem modificações em arquivos já versionados.
- Faça o commit na branch em que a tarefa foi executada e o push para a branch de mesmo nome no remoto `origin` (`https://github.com/brunoces11/Relife.git`); na configuração atual, `main` para `origin/main`. Se necessário, configure o upstream dessa mesma branch, sem trocar de branch apenas para realizar o envio.
- Use uma mensagem de commit personalizada, sucinta e em português, que descreva claramente as modificações efetivamente feitas na tarefa. Evite mensagens genéricas.
- Não crie commits vazios nem faça commit ou push em tarefas sem alterações de arquivos, como perguntas, análises e planejamento.
- Nunca use `--force`, `--no-verify` ou equivalentes sem pedido explícito do usuário. Se alguma verificação, o commit ou o push falhar, informe o erro exato e não contorne a falha nem declare sucesso.
- Uma instrução explícita do usuário para não fazer commit ou push em determinada tarefa prevalece sobre esta autorização.
- Ao concluir uma tarefa com execução, responda de forma extremamente sucinta: comece com "Na última execução eu executei:" e apresente uma lista numerada curta e condensada das principais tarefas realizadas. Se houver full push commit, inclua na lista que ele foi feito e sua mensagem. Informe falhas ou pendências relevantes, quando houver.

### Execução determinística obrigatória

- Execute o comando abaixo na raiz do projeto, substituindo somente a mensagem do commit. Não o substitua por seleção manual de caminhos. A revisão do diff continua obrigatória; se houver conflito, segredo exposto ou impedimento, interrompa e informe, sem excluir arquivos silenciosamente.
- Antes da captura do banco, garanta ausência de gravações concorrentes usando o `MaintenanceLock` existente; se necessário, encerre graciosamente a instância local identificada e retome-a após o push conforme as regras acima. Não copie nem versione um banco em gravação, e não substitua o banco do VPS por consequência deste procedimento.
- Execute somente quando houver alterações para registrar. O comando inclui todas as mudanças rastreadas por `git commit -am`, impede novos arquivos previamente staged nas pastas excluídas, verifica pendências e interrompe diante de qualquer falha.

```powershell
& { $branchAtual = git branch --show-current; if ($LASTEXITCODE -ne 0 -or -not $branchAtual) { throw 'Branch inválida.' }; $novosExcluidos = git diff --cached --name-only --diff-filter=A -- data .codex-attachments; if ($LASTEXITCODE -ne 0 -or $novosExcluidos) { throw 'Há arquivos novos staged nas pastas excluídas; interrompa e informe.' }; git add -A -- . ':(top,exclude)data/**' ':(top,exclude).codex-attachments/**'; if ($LASTEXITCODE -ne 0) { throw 'Falha no git add.' }; git commit -am 'MENSAGEM_PERSONALIZADA_EM_PORTUGUES'; if ($LASTEXITCODE -ne 0) { throw 'Falha no commit.' }; git diff --quiet HEAD --; if ($LASTEXITCODE -ne 0) { throw 'Restam alterações rastreadas fora do commit.' }; $novosPendentes = git ls-files --others --exclude-standard -- . ':(top,exclude)data/**' ':(top,exclude).codex-attachments/**'; if ($LASTEXITCODE -ne 0 -or $novosPendentes) { throw 'Restam arquivos novos elegíveis fora do commit.' }; git push --set-upstream origin $branchAtual; if ($LASTEXITCODE -ne 0) { throw 'Falha no push.' } }
```

**O que este código faz exatamente?**

1. Inclui automaticamente arquivos novos elegíveis e todas as alterações já versionadas, incluindo o banco Relate, sem escolha manual de arquivos.
2. Cria o commit, verifica se algo elegível ficou de fora e envia a mesma branch ao `origin`, parando em caso de erro.

## Idiomas da interface (obrigatório)

- A interface tem português brasileiro (padrão) e inglês (`?lang=en`), com JavaScript nativo, sem bibliotecas de i18n. O mecanismo, adaptado do Internet Radar, fica em `i18n/relife-i18n.js` e o dicionário central em `i18n/relife-dictionary.js`; toda página carrega o dicionário e depois o mecanismo, de forma síncrona, no `<head>`.
- Todo texto novo de interface (rótulos, botões, mensagens, títulos, placeholders, `aria-label`, `title`, `alt`) entra no dicionário como par `[pt-BR, en]` na mesma alteração. Textos com partes variáveis usam `patterns` com `{marcadores}`; só `{label}`, `{status}`, `{type}` e `{state}` têm o valor traduzido.
- Datas e números usam `Intl` com `RelifeI18n.locale` (ou `RelifeI18n.formatDate`/`formatNumber`), nunca um locale fixo. Para texto dinâmico fora do DOM, use `RelifeI18n.t()`.
- Nunca traduza dados: nomes, relatos, locais cadastrados, códigos e valores enviados às APIs. Marque com `data-i18n-skip` elementos que exibem dados e possam coincidir com um texto do dicionário, e não ponha nomes próprios em `pairs` (use `terms` com `t()` explícito).
- O seletor de idioma existe somente no cabeçalho da landing. O idioma se propaga por `?lang=en` ou `?lang=pt` nos links, nas novas abas, no iframe do Match e pela página de origem; `node --test tests/test_i18n.cjs` valida o mecanismo e o dicionário.

## Versionamento do front-end (obrigatório)

Siga esta regra sem perguntar ao usuário. Ela vale para toda sessão nova e para toda modificação no front-end.

Duplique só o arquivo editado, com o sufixo `_vX` no nome (`index_v1.html`, `index_v2.html` e assim por diante). Nunca duplique pastas, o projeto ou arquivos que não foram editados.

1. **Antes de qualquer mudança**, liste os arquivos `index_v*.html` da página e escolha o de maior número, comparando numericamente (`v10` vem depois de `v9`). É sempre nessa versão que se trabalha. Enquanto não houver nenhum, a versão atual é o `index.html` original. Cada página tem sua própria sequência: o painel na raiz e o style guide em `style-guide/`.
2. **Mudança estrutural**: copie só o HTML atual para `index_v{X+1}.html`, na mesma pasta, e aplique a mudança só na cópia. A nova versão vira a atual.
   - Se a mudança exigir editar `app.js` ou `styles.css`, que são compartilhados por todas as versões, duplique também só esse arquivo, com o mesmo sufixo (`app_vX.js`, `styles_vX.css`), e faça só a nova versão do HTML apontar para ele.
   - Arquivos novos que a mudança exigir ficam em pasta própria (por exemplo, `target-mode/`), sem copiar o resto do projeto.
   - Estrutural é: página ou rota nova, removida ou renomeada; seção, componente, modal ou fluxo novo; funcionalidade JS nova; mudança no menu ou na navegação; reorganização ou remoção de blocos; mudança de identidade (nome, logo, slogan).
3. **Mudança cosmética**: edite a própria versão atual, sem criar arquivo.
   - Cosmética é: tamanho, cor, espaçamento, alinhamento, ajuste de texto, ou correção pequena dentro do que a versão já tem.
   - Na dúvida: se a mudança adiciona, remove ou reorganiza elementos, ou muda comportamento, é estrutural. Se só muda a aparência ou o texto de algo que já existe, é cosmética.
4. **Nunca edite versões anteriores.** Elas ficam como histórico. Depois que o `index_v1.html` existir, isso inclui o `index.html` original.
5. **Ao terminar**, diga ao usuário qual arquivo foi editado ou criado e passe o link. Quando houver versão nova, avise assim: "Modificação feita e gerado arquivo novo: versão vX+1", com o link.
6. **Ao criar uma versão nova**, acrescente uma linha ao histórico abaixo, dizendo de qual versão ela deriva e o que mudou.

### Histórico de versões

- `landing/index_v1.html`: derivada de `landing/index.html`; atualiza a chamada da hero, padroniza RELIFE em caixa alta e adiciona uma rede interativa demonstrativa com retratos e detalhes.
- `landing/index_v2.html`: derivada de `landing/index_v1.html`; integra o Target Mode, amplia a marca e os textos do cabeçalho e distribui a rede interativa em uma área maior com conexões animadas.
- `landing/index_v3.html`: derivada de `landing/index_v2.html`; define a largura da área interativa, protege o arraste em ambos os eixos e mantém o nó RELIFE fixo no centro.
- `landing/index_v4.html`: derivada de `landing/index_v3.html`; permite arrastar o nó RELIFE e gira a rede em uma projeção orbital 3D controlada pelo cursor.

- `index.html`: painel original.
- `index_v1.html`: derivada do `index.html`; carrega o Target Mode (JavaScript e CSS puros em `target-mode/`, cópia da referência standalone da skill `target-mode`) uma vez no `<head>`, ativado por Ctrl + Shift + H. Depois, moldura removida (`<style>` no próprio HTML): o app ocupa a tela inteira, sem margem, borda, cantos nem sombra.
- `index_v2.html`: derivada do `index_v1.html`; variação cromática mais neutra e adulta em `styles_v2.css` (cópia do `styles.css`): base branca e cinza neutro, azul `#336d99` como primária, toques de vermelho `#c65d55` (Localidade) e verde `#4f8a70` (Dados de campo), com fundos pastel de cada cor. Depois, acima de 760px, o sidebar fica fixo na altura da tela (`position:sticky`), a `.sidebar-content` rola sozinha quando não cabe, e o perfil (`.profile-wrap`) fica sempre visível no rodapé, fora dessa rolagem.
- `index_v3.html`: derivada do `index_v2.html` (mesmo `styles_v2.css`); usa `app_v3.js` (cópia do `app.js`), sem a faixa superior `.topline` ("ESPAÇO DE TRABALHO", "Visão geral da operação" e "Interface demonstrativa") e sem o rodapé `.footnote` ("Uma informação pode fazer a diferença." e "RELIFE ● INTERFACE CONCEITUAL").
- `index_v4.html`: derivada do `index_v3.html` (mesmo `styles_v2.css`); usa `app_v4.js` (cópia do `app_v3.js`), sem o cabeçalho do painel `.panel-header` ("PAINEL PRINCIPAL", "Juntos, fica mais fácil encontrar.", subtítulo e etiqueta "VISÃO GERAL").
- `index_v5.html`: derivada do `index_v4.html`; usa `app_v5.js`, remove o bloco `.panel-bottom` e reduz em 15% a altura das abas e do botão de exportação. Depois, títulos das abas 2px maiores e em negrito (13px; 12px até 1050px).
- `index_v6.html`: derivada do `index_v5.html`; logo com tipografia mais forte e maior, assinatura mais próxima e cruz vermelha com sombreamento e volume. Depois, `#workspace` sem altura fixa (`flex:none;min-height:0`), com altura definida pelo conteúdo; a `.command-bar` continua no rodapé (`margin-top:auto`, com 17px mínimos abaixo do workspace acima de 760px); e `.steps` com 20px de espaço acima do card de boas-vindas.

- `index_v7.html`: derivada do `index_v6.html`; usa `app_v7.js` para abrir Field data em /import em nova aba.
- `import-page/index_v1.html`: derivada de `import-page/index.html`; usa `import-page/app_v1.js` para integrar operador, envio, anexos e confirmação à API.
- `index_v8.html`: derivada de `index_v7.html`; usa `app_v8.js` e recursos em `tabular/` para consultar e editar dados reais em Tabular data, preservando as demais áreas.
- `index_v9.html`: derivada de `index_v8.html`; usa `app_v9.js` e recursos em `graph/` para visualizar pessoas, registros, locais e relações consultados no Relate.

- `index_v10.html`: derivada de `index_v9.html`; usa `app_v10.js` e recursos em `maps/` para consultar relatos georreferenciados na aba Local map.
- `import-page/index_v2.html`: derivada de `import-page/index_v1.html`; usa recursos em `maps/` para seleção opcional de coordenadas no mapa ou por ação explícita no dispositivo.

- `index_v11.html`: derivada de `index_v10.html`; usa `maps/maps_v2.js` para repetir a consulta da configuração quando houver falha antes da inserção do script do Google.
- `import-page/index_v3.html`: derivada de `import-page/index_v2.html`; usa o mesmo carregador para nova tentativa segura antes da inserção do script do Google.

- `import-page/index_v4.html`: derivada de `import-page/index_v3.html`; usa `maps/picker_v2.js` para descartar respostas de geolocalização superadas por reset, nova solicitação ou escolha de coordenadas e evitar recriar o mapa já aberto.

- `index_v12.html`: derivada de `index_v11.html`; usa `maps/maps_v3.js` para permitir nova tentativa após falha definitiva no carregamento do script do Google.
- `import-page/index_v5.html`: derivada de `import-page/index_v4.html`; usa o mesmo carregador para nova tentativa após falha definitiva no carregamento do script do Google.

- `import-page/index_v6.html`: derivada de `import-page/index_v5.html`; usa `import-page/app_v6.js` para diferenciar a falha definitiva de um envio do resultado ainda desconhecido, preservando o formulário e a chave de idempotência.

- `index_v13.html`: derivada de `index_v12.html`; usa AntV G6 5.1.1 e `graph/graph_v13.js` para visualizar o grafo, preservando as versões anteriores.

- `index_v14.html`: derivada de `index_v13.html`; usa `graph/graph_v14.js` e `graph/graph_v14.css` para apresentar um nó de pessoa como donut interativo.

- `index_v15.html`: derivada de `index_v14.html`; usa `graph/graph_v15.js` para remover o título, os avisos, o botão e a contagem selecionados da aba Graph.

- `index_v16.html`: derivada de `index_v15.html`; usa `graph/graph_v16.js` para ocultar o controle da lista e remover o painel de detalhes do grafo.

- `index_v17.html`: derivada de `index_v16.html`; usa `graph/graph_v17.js` para aplicar forças configuráveis e destacar o donut no grafo com operadores.

- `index_v18.html`: derivada de `index_v17.html`; apresenta na aba Local map uma imagem fictícia de satélite com arraste e zoom simulados, preservando a implementação anterior do mapa.

- `index_v19.html`: derivada de `index_v18.html`; usa `graph/graph_v19.js` para arraste com simulação de forças em tempo real.

- `index_v20.html`: derivada de `index_v19.html`; ajusta as margens e os cantos do mapa simulado e usa uma vista de satélite fictícia mais ampla.

- `index_v21.html`: derivada de `index_v20.html`; restaura a aba ativa e as posições de rolagem após atualizar a página.

- `index_v24.html`: derivada do `index_v23.html`; usa `maps/demo_v24.js` para remover o aviso selecionado do mapa.

- `index_v25.html`: derivada do `index_v24.html`; adiciona carregamento simulado de imagens de inundação e controles para suas camadas no mapa.

- `index_v26.html`: derivada do `index_v25.html`; remove os dois elementos selecionados do painel de detalhes do mapa.

- `index_v27.html`: derivada do `index_v26.html`; usa `maps/demo_v27.js` para carregar duas imagens simuladas de degradação em sequência.

- `index_v28.html`: derivada do `index_v27.html`; adiciona painel direito de chat simulado, recolhível e redimensionável, com recursos em `chat-sidebar/`.

- `index_v29.html`: derivada do `index_v28.html`; usa `app_v29.js` e recursos em `operators/` para cadastrar e consultar operadores.

- `index_v30.html`: derivada do `index_v29.html`; remove a barra de mensagem principal e reduz em 40% a largura compactada do chat direito.

- `index_v31.html`: derivada do `index_v30.html`; apresenta exemplos fictícios e uma tela preenchida para adicionar operadores, usando recursos versionados em `operators/`.

- `index_v32.html`: derivada do `index_v31.html`; amplia o botão de fechar do modal de operadores e permite fechá-lo ao clicar fora.

- `index_v33.html`: derivada do `index_v32.html`; apresenta operadores em linhas compactas, com avatares quadrados, duas linhas de texto e atualização imediata após cadastro.

- `index_v34.html`: derivada do `index_v33.html`; amplia os avatares e simula a inclusão de operadores na sessão do navegador, sem aviso quando o serviço está indisponível.

- `index_v35.html`: derivada do `index_v34.html`; usa `app_v35.js` para adicionar um botão que expande o chat na barra lateral esquerda.

- `index_v36.html`: derivada do `index_v35.html`; destaca o botão de chat quando o painel está aberto e ajusta o ícone e o título do cabeçalho.

- `index_v37.html`: derivada do `index_v36.html`; usa `app_v37.js` para destacar Chat, How it works e Supply com azul mais suave enquanto estiverem ativos.

- `index_v38.html`: derivada do `index_v37.html`; remove o destaque de Supply e destaca How it works somente após sua seleção.


- `index_v39.html`: derivada do `index_v38.html`; usa `app_v39.js` e recursos em `people-dashboard/` para apresentar o painel de monitoramento de pessoas.

- `index_v40.html`: derivada do `index_v39.html`; simplifica o painel de pessoas e apresenta avatares de 56 px em uma grade com 60% da largura útil.

- `index_v41.html`: derivada do `index_v40.html`; simplifica o cabeçalho da grade e exibe células de 50 px, com prévia ilustrativa quando não há cadastros disponíveis.

- `index_v42.html`: derivada do `index_v41.html`; amplia avatares, renomeia o painel e apresenta mais exemplos e indicadores simulados.

- `index_v43.html`: derivada do `index_v42.html`; apresenta oito colunas responsivas e aproxima a grade da coluna de dados sem rolagem horizontal.

- `index_v44.html`: derivada do `index_v43.html`; usa `people-dashboard/people_v44.js` e 33 retratos locais distintos na prévia, substituindo todas as fotos de operadores na grade de pessoas assistidas.

- `index_v45.html`: derivada do `index_v44.html`; carrega o Dashboard pela API com os 22 últimos exemplos persistidos no Relate, sem prévia estática antes da resposta e sem misturar exemplos aos cadastros da operação.

- `index_v46.html`: derivada do `index_v45.html`; usa `chat-sidebar/chat-sidebar_v46.js` para criar, alternar e restaurar sessões locais na prévia estática do chat, com respostas simuladas.

- `index_v47.html`: derivada do `index_v46.html`; usa `chat-sidebar/chat-sidebar_v47.js` para apresentar Novo chat (+), seletor de sessões locais, estado vazio e restauração do histórico na prévia estática, com validação dos registros salvos.

- `index_v48.html`: derivada do `index_v47.html`; integra o chat à API da OpenAI pelo backend, preserva sessões locais e envia contexto atualizado da interface, incluindo dados estruturados do grafo e do mapa.

- `index_v49.html`: derivada do `index_v48.html`; preserva a interface acumulada, conecta o Dashboard aos cadastros da operação, identifica os indicadores demonstrativos e cadastra operadores pela API, com contexto do chat ajustado às fontes.

- `index_v50.html`: derivada do `index_v49.html`; integra ações estruturadas, decisões revisáveis, situações derivadas e filtros nas telas operacionais, com recursos versionados em `people-dashboard/`, `tabular/`, `graph/` e `maps/`.

- `import-page/index_v7.html`: derivada do `import-page/index_v6.html`; usa `app_v7.js` para registrar ações operacionais estruturadas no envio inicial.

- `index_v51.html`: derivada do `index_v50.html`; usa scripts versionados para selecionar apenas locais reutilizáveis cadastrados em ações e relatos de Tabular data.

- `import-page/index_v8.html`: derivada do `import-page/index_v7.html`; usa `app_v8.js` para reutilizar locais cadastrados na captura de campo, preservando a opção de informar um local avulso.

- `index_v52.html`: derivada do `index_v51.html`; usa `maps/demo_v51.js` para atualizar os locais ao retornar à aba e remover corretamente o listener de foco ao desmontar o mapa.

- `index_v53.html`: derivada do `index_v52.html`; usa `tabular/tabular_v52.js` e omite filtros vazios da consulta, permitindo carregar Tabular data sem erro de validação.

- `index_v54.html`: derivada do `index_v53.html`; substitui a grade de avatares por uma lista pesquisável e paginada, e usa `app_v41.js` com navegação compacta e abas responsivas para telas móveis.
- `index_v55.html`: derivada do `index_v54.html`; adiciona dez consultas Cypher somente leitura e executadas localmente na aba Graph, com evidências limitadas; o chat bloqueia a aba Graph e envia somente metadados básicos da tela, nunca registros ou conteúdo operacional.
- `index_v56.html`: derivada do `index_v55.html`; restaura o contexto completo da tela para o chat nas abas fora do Graph, mantendo o bloqueio local do Graph e as dez consultas Cypher.
- `index_v57.html`: derivada do `index_v56.html`; renderiza respostas do chat como Markdown seguro, remove a rolagem horizontal com layout responsivo, renomeia a aba Conform para Match e desenha no Graph somente o subgrafo da consulta selecionada.
- `index_v58.html`: derivada do `index_v57.html`; reorganiza Match com perfil do caso, grade de registros candidatos e filtros por status, evidência e compatibilidade etária, preservando a revisão de evidências e decisões.
- `index_v59.html`: derivada do `index_v58.html`; adiciona Maria Julia como caso sintético padrão, retrato local e atributos da referência, além de STATS calculadas no Relate com drill-down para os registros de apoio.
- `index_v61.html`: derivada do `index_v60.html`; usa `app_v61.js` e recursos versionados do Match para remover a nota lateral e o rótulo sobre o retrato e compactar os dados de Find People.
- `index_v62.html`: derivada do `index_v61.html`; usa `target-mode/target-mode_v62.js` para inspecionar elementos dentro de iframes da mesma origem.
- `index_v63.html`: derivada do `index_v62.html`; oculta os rótulos visuais dos filtros, a dica de características e o título Search Profile no Match, preservando a identificação acessível dos filtros.
- `index_v64.html`: derivada do `index_v63.html`; exibe as sete situações no filtro do Match como indisponíveis enquanto os registros candidatos não estiverem vinculados a situações de pessoas.

- `index_v65.html`: derivada do `index_v64.html`; move o STATS sintético da Match para a primeira coluna do Dashboard, preservando consultas e detalhes.
- `index_v66.html`: derivada do `index_v65.html`; compacta STATS, remove os rótulos repetidos e redistribui as colunas do Dashboard.
- `index_v67.html`: derivada do `index_v66.html`; adiciona a prévia do controle Auto Mode e renomeia os resultados no Match, sem alegar filtragem automática implementada.
- `index_v68.html`: derivada do `index_v67.html`; amplia o card STATS em 7%, troca COUNT por # e remove o texto inferior.
- `index_v69.html`: derivada do `index_v68.html`; remove a instrução textual do cabeçalho STATS.

- `index_v70.html`: derivada do `index_v69.html`; oculta os controles de cadastro de local no Dashboard, preservando sua lógica.
- `index_v71.html`: derivada do `index_v70.html`; adiciona Ask AI ao Match com contexto explícito da busca e filtros sem truncamento.
- `index_v72.html`: derivada do `index_v71.html`; adiciona controle para expandir e recolher a barra lateral esquerda, alinhado ao controle do chat.
- `index_v73.html`: derivada do `index_v72.html`; altera o slogan da marca para RELATE TO LIFE.
- `index_v74.html`: derivada do `index_v73.html`; remove o título STATS do card, preserva a posição da tabela e aumenta em 3 pt a fonte da primeira célula STATS.
- `index_v75.html`: derivada do `index_v74.html`; remove o parágrafo descritivo abaixo de Pessoas Assistidas.
- `index_v76.html`: derivada do `index_v75.html`; renomeia as abas Tabular data para Map e Local map para Data, preservando suas telas.
- `index_v77.html`: derivada do `index_v76.html`; integra a prévia de exportação, a ontologia e o guia How it works da branch Ricardo, preservando as versões anteriores.
- `index_v78.html`: derivada do `index_v77.html`; integra as consultas de Graph na barra lateral, filtros de Data e cenário escolar da branch Alessandra ao Match, preservando as funções existentes.
- `import-page/index_v9.html`: derivada do `import-page/index_v8.html`; acrescenta os pacotes do cenário escolar sintético, disponíveis somente na base de demonstração dedicada.

- `index_v79.html`: derivada do `index_v78.html`; corrige os títulos Map e Data e usa `maps/demo_v79.js` para empilhar D0 e imagens simuladas em ordem crescente, com controles mais recentes acima.

- `index_v65.html` (branch `feature/alessandra`): derivada da v64, apresenta Match operacional, critérios de busca, decisões e contexto removível. `import-page/index_v10.html` captura características com os relatos. Esta versão prevaleceu no merge sobre a v65 homônima da main.

- `index_v80.html`: deriva da v79 da main e integra o Match operacional com o layout da v72. A v73 do Match consome as APIs no mesmo painel; a v72 continua disponível pela demonstração.
- `index_v81.html`: deriva da v80 e usa a v74 do Match operacional. A v74 preserva a estrutura da v72 e conecta Find People, filtros e Record decision às buscas operacionais.
- `index_v82.html`: deriva da v81 e remove da barra lateral o botão Assistance location em todas as abas.
- `index_v83.html`: deriva da v82 e apresenta retratos do diretório images no perfil e no Match operacional, usando iniciais quando indisponíveis; o Match usa `conform/public/index_v75.html` e `match/operational_v83.js`.

- `index_v84.html`: deriva da v83 e usa a v76 para o Match demonstrativo, com Dashboard e STATS consultando a mesma conexão Relate. O Match operacional usa a v75.

- `index_v85.html`: deriva da v84 e apresenta Dashboard demonstrativo, com Stats, sete séries temporais, fichas e quatro pontos de atendimento. A visão operacional anterior continua disponível abaixo da demonstração.

- `index_v86.html`: deriva da v85 e mantém a cruz e os ícones acionáveis da barra lateral visíveis quando compactada.

- `index_v87.html`: deriva da v86 e compacta a barra esquerda ao abrir o chat em Map, Graph, Data ou Match, respeitando a escolha manual de cada aba na sessão.

- `index_v88.html`: deriva da v87; permite a quebra dos controles do Match operacional sem rolagem e altera o título para Missing People.

- `index_v89.html`: deriva da v88; amplia a tipografia do chat, destaca negritos Markdown e remove o subtítulo do cabeçalho usando `chat-sidebar/chat-sidebar_v89.js`.

- `index_v90.html`: deriva da v89, com Dashboard em inglês, dados contextuais por situação e ajustes de tipografia, espaços e cores.

- `index_v91.html`: deriva da v90; move os pontos de atendimento para o início do Dashboard, acrescenta ícones de localização e usa cinza chumbo nos cabeçalhos selecionados.

- `index_v92.html`: deriva da v91; destaca as legendas do gráfico, amplia as séries simuladas para 30 dias e permite zoom horizontal por arraste ou teclado.

- `index_v93.html`: derivada da v92; usa `graph/graph_v93.js` para adaptar o canvas do Graph ao redimensionamento da área disponível.

- `index_v94.html`: derivada da v93; usa `ontology/ontology_v94.js` e `ontology/ontology_v94.css` para alinhar Project Ontology ao modelo persistido: quatro nós primários (Person, Operator, Action, Location), nós de suporte (Record, Submission, ActionDecision, Attachment, PersonRevision, PersonMatch), Supply como recurso operacional sem relações e Situation como projeção derivada; desenha as 31 relações persistidas com direção e rótulo do backend, mantém o painel dinâmico à direita com campos, enums, opcionais e divergências, e acrescenta um catálogo recolhível.

- `index_v95.html`: derivada da v94; usa `maps/demo_v95.js` para mostrar um card compacto junto ao ponto selecionado no mapa, com totais dos relatos e ações disponíveis.

- `index_v96.html`: derivada da v95; usa recursos versionados em `maps/` para comparar duas camadas com divisor arrastável e opacidade temporária integral.

- `index_v97.html`: derivada da v96; usa `tabular/tabular_v97.js` para remover o aviso de demonstração da tabela.

- `index_v98.html`: derivada da v97; usa `app_v98.js` e `conform/public/index_v77.html` (derivada da v75) para exibir etiquetas de situação maiores no Match, com as sete cores do Dashboard.

- `index_v99.html`: derivada da v98; usa `app_v99.js` e `conform/public/index_v78.html` (derivada da v77) para apresentar a pontuação de comparação no Match em uma etiqueta cinza.

- `index_v100.html`: derivada da v99; usa `app_v100.js` e `conform/public/index_v79.html` (derivada da v78) para reunir o total ao título e mover a paginação do Match ao cabeçalho, com 20 candidatos por página.

- `index_v101.html`: derivada da v100; usa `app_v101.js` e `conform/public/index_v80.html` (derivada da v79) para ampliar o título e permitir selecionar 10, 20 ou 50 resultados por página no Match.

- `index_v102.html`: derivada da v101; usa `app_v102.js` e `conform/public/index_v81.html` (derivada da v80) para mostrar no título do Match o total retornado pela busca e o total considerado.

- `index_v103.html`: derivada da v102; usa `ontology/ontology_v103.js` para descrever a exclusividade de CARE e INTA na projeção das situações atuais.

- `landing/index_v5.html`: derivada de `landing/index_v4.html`; acrescenta o link Créditos no menu e no rodapé, apontando para a página `/credits` (`credits/`, com retratos em `credits/`).
- `landing/index_v6.html`: derivada de `landing/index_v5.html`; remove a faixa sobre o grafo, reduz o espaço superior da hero e atualiza a apresentação e os botões de acesso ao RELIFE.
- `landing/index_v7.html`: derivada de `landing/index_v6.html`; remove o link Créditos do menu superior, mantendo a página e o link no rodapé.
- `landing/index_v8.html`: derivada de `landing/index_v7.html`; acrescenta após O desafio uma seção responsiva com os principais recursos do RELIFE.
- `landing/index_v9.html`: derivada da v8; preserva links antigos de abas do painel após a landing assumir a rota inicial.
- `landing/index_v10.html`: derivada da v9; apresenta na landing uma prévia visual do seletor de idiomas com as bandeiras do Internet Radar, sem tradução.
- `landing/index_v11.html`: derivada da v10; amplia as bandeiras do seletor em 10% e adiciona um separador vertical discreto.
- `import-page/index_v12.html`: derivada da v11; mantém os retornos e atalhos de campo direcionados ao painel após a troca da rota inicial.
- `style-guide/index_v1.html`: derivada do `index.html` do guia; mantém o retorno ao painel após a troca da rota inicial.
- `credits/index_v1.html`: derivada de `credits/index.html`; acrescenta o link para ricardotatagiba.com.br no card do Ricardo.
- `credits/index_v2.html`: derivada de `credits/index_v1.html`; acrescenta o card da Alessandra (Data & AI Engineer / Neo4j Certified) com retrato em `credits/alessandra.jpg`.
- `credits/index_v3.html`: derivada de `credits/index_v2.html`; reordena os cards para Bruno, Alessandra e Ricardo.
- `credits/index_v4.html`: derivada de `credits/index_v3.html`; carrega o Target Mode compartilhado para habilitar inspeção nessa rota.

- `index_v104.html`: deriva da v103 e integra Notifications, pedidos de Supply, tour, filtros visuais do Graph e Field Data v11; usa `ontology/ontology_v104.js` para representar o vínculo opcional de Supply com Location.

- `index_v105.html`: deriva da v104 e usa `app_v105.js`, `conform/public/index_v83.html` e `match/operational_v105.js` para exibir pontuação percentual sobre os retratos e destacar resultados acima do limiar com Review.

- `index_v106.html`: derivada da v105; acrescenta dicas aos ícones da barra lateral compactada e restaura os títulos originais ao expandi-la.

- `index_v107.html`: derivada da v106; oculta o STATS da barra lateral sem remover sua lógica.

- `index_v108.html`: derivada da v107; usa `app_v108.js` e o retrato existente de Aline para apresentar uma socorrista fictícia no perfil.

- `index_v109.html`: derivada da v108; usa `app_v109.js` para identificar a logo como acesso à página inicial, agora servida pela landing.

- `index_v110.html`: derivada da v109; integra detalhes e notificações do mapa, roteiro de resgate, navegação do Graph e Match operacional das branches de integração.
- `import-page/index_v13.html`: derivada da v12; integra pistas, local e prévia de candidatos ao cadastro rápido.
- `index_v111.html`: derivada da v110 da main; integra a seleção de idiomas da branch Ricardo com mapa, notificações e Match da main. Usa `app_v111.js`, `interaction_v111.js`, componentes localizados da branch e Match operacional v86 ou demonstrativo v85.
- `conform/public/index_v86.html` (e cópia em `conform/dist/`): derivada da v84 da main, adiciona idiomas e usa `match/operational_v111.js`. `conform/public/index_v85.html` usa `app-v85.js` na demonstração.
- `landing/index_v12.html`: derivada da v11; substitui a prévia visual pelo seletor funcional de idiomas (mesmas bandeiras, tamanhos e separador), com o idioma ativo indicado por `aria-pressed`/`aria-current`.
- landing2/index_v1.html: derivada de landing/index_v12.html; cria a rota direta /landing2 com a hero e a rede interativa copiadas integralmente da landing atual, seguidas pelas seções de problemas, fluxo operacional e funcionalidades.
- `landing3/index_v1.html`: derivada de `landing2/index_v1.html`; acrescenta prévias ilustrativas de Match, mapa, grafo e Dashboard, acessíveis pela rota direta `/landing3`.
- `landing3/index_v2.html`: derivada de `landing3/index_v1.html`; remove a seção de callout “Tecnologia que apoia. Pessoas que decidem.” da landing3.
- `landing3/index_v3.html`: derivada de `landing3/index_v2.html`; remove as linhas SVG do desafio e amplia o slogan centralizado.
- `landing3/index_v4.html`: derivada de `landing3/index_v3.html`; move descrições e listas de funcionalidades para as quatro prévias correspondentes.
- `landing3/index_v5.html`: derivada de `landing3/index_v4.html`; substitui as quatro prévias por imagens e remove a seção de funcionalidades anterior.
- `landing3/index_v6.html`: derivada de `landing3/index_v5.html`; remove a marca abaixo dos cards de desafio e reduz o espaço inferior da seção.
- `landing3/index_v7.html`: derivada de `landing3/index_v6.html`; acrescenta uma chamada final em destaque após Contribua.
- `landing3/index_v8.html`: derivada de `landing3/index_v7.html`; remove as duas notas indicadas da hero.
- `credits/index_v5.html` e `style-guide/index_v2.html`: derivadas das v4 e v1, carregam o i18n.
- `import-page/index_v14.html`: derivada da v13 da main; adiciona idiomas e corrige o rótulo de suprimentos mantendo o cadastro rápido integrado.

- `index_v112.html`: derivada da v111; usa `maps/demo_v112.js` para exibir cabeçalho translúcido e três controles estáticos no mapa.
- `index_v113.html`: derivada da v112; mantém abertas por padrão apenas as seções Care / Beds nos cards Care Facilities, deixando Departures, Alerts e Operators recolhidas.

- `index_v114.html`: derivada da v113; remove Field Operator da barra lateral e disponibiliza o gerenciamento como “Manage Operators” no menu do perfil.
- `index_v115.html`: derivada da v114; usa `maps/demo_v115.js` para arrastar pontos de atendimento e salvar coordenadas normalizadas no quadro de imagem compartilhado das camadas BZR/B1/B2, em registros operacionais próprios do Relate.
- `index_v116.html`: derivada da v115; usa `maps/demo_v116.js` para animar os pontos em edição e confirmar todos os ajustes em uma transação no Relate.
- `index_v117.html`: derivada da v116; acrescenta ao card do mapa a tag de contexto no chat e a navegação ao grafo das conexões diretas do local.

- `landing/index_v13.html`: derivada da v12; usa `i18n/relife-i18n_v13.js` para restaurar imediatamente as coordenadas horizontal e vertical do scroll após a troca de idioma, sem rolagem suave.
- `landing/index_v14.html`: derivada da v13; remove as notas abaixo da rede interativa e da chamada principal na hero.

- `landing3/index_v9.html`: derivada da v8; duplica a rede interativa entre Como funciona e RELIFE em ação, com interações independentes.

- `landing3/index_v10.html`: derivada da v9; altera o card de apoio para convidar ao voto e direcionar ao repositório do GitHub.

- `landing3/index_v11.html`: derivada da v10; oculta temporariamente a rede e o card da hero, preserva o código para restauração e aplica imagem panorâmica de desastre como fundo integral da seção.

- `landing3/index_v12.html`: derivada da v11; comenta o markup do card da rede da hero, preservando-o para restauração, e aumenta em 2 pt os títulos das prévias da landing3.

- `landing3/index_v13.html`: derivada da v12; substitui a rede central pela cópia SVG independente com quatro etapas conectadas, mantendo arraste e parallax próprios.

- `landing3/index_v14.html`: derivada da v13; renomeia o CTA do GitHub, acrescenta ao lado o botão vermelho DevPost e abre o link externo em nova aba; corrige a pilha visual para manter a decoração de fundo atrás da rede SVG.

- `landing3/index_v15.html`: derivada da v14; remove apenas o bloco visual `l2-steps` da seção Como funciona e mantém o título, a descrição e a rede SVG independente. Depois, elimina as margens e o padding verticais da seção da rede e ajusta os quatro cards em arco em `landing3/middle-network-v15.svg`.

- `index_v118.html`: derivada da v117; usa `app_v118.js` para abrir o Match demonstrativo v87 com a travessia Relate integrada da Alessandra.
- `conform/public/index_v87.html`: derivada da v85; usa `conform/src/app_v87.js` e `scenario_v87.js` para exibir a consulta e os resultados atualizados.

- `index_v119.html`: derivada da v118; usa `app_v119.js` e `interaction_v119.js` para integrar a tradução do guia e o Match operacional v88 com fotos anexadas.
- `conform/public/index_v88.html`: derivada da v86; usa `match/operational_v119.js` para apresentar fotos anexadas no Match.
- `landing/index_v15.html`: derivada da v14; usa `i18n/relife-i18n_v15.js` para integrar a seleção de idiomas da branch de submissão.

- `landing/index_v16.html`: derivada da v15; usa `i18n/relife-i18n_v16.js` para iniciar em inglês e guardar a escolha de português na sessão.
- `index_v120.html`: derivada da v119; usa o mecanismo compartilhado atualizado para inglês padrão e português escolhido na sessão.

- `landing3/index_v16.html`: derivada da v15; passa a ser a página principal servida em `/` e `/landing`, mantendo também a rota `/landing3`.
